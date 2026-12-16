#!/usr/bin/env bash
set -euo pipefail

# Clean single-pass Onyx-1 v2 deployment (test files stripped for lean gas + fast GPAS)
# wired directly into the already-LIVE crossguard_hub, followed by live on-chain telemetry seeding.
#
# Security: NEVER stores mnemonics or passphrases on disk. Prompts once silently in memory.
# Usage:
#   ./scripts/deploy-onyx-v2-seed.sh <gnokey_name> [namespace]

if [ $# -lt 1 ]; then
  echo "Usage: $0 <gnokey_name> [namespace]"
  exit 1
fi

KEY_NAME="$1"
CHAIN_ID="onyx-1"
REMOTE="https://rpc.onyx.testnets.gno.land:443"
ADDPKG_GAS_FEE="5000000ugnot"
ADDPKG_GAS_WANTED="120000000"
ADDPKG_MAX_DEPOSIT="50000000ugnot"
CALL_GAS_FEE="2000000ugnot"
CALL_GAS_WANTED="40000000"
CALL_MAX_DEPOSIT="20000000ugnot"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

export PATH="$HOME/.local/bin:/opt/homebrew/bin:$PATH"

KEY_ADDR="$(gnokey list | awk -v k="$KEY_NAME" '$2 == k {for(i=1;i<=NF;i++) if($i ~ /^g1[a-z0-9]+$/) {print $i; exit}}')"
if [ -z "$KEY_ADDR" ]; then
  echo "Error: key '$KEY_NAME' not found in gnokey."
  exit 1
fi

NS="${2:-$KEY_ADDR}"
HUB_PATH="gno.land/r/$NS/crossguard_hub"
PKG_PATH="gno.land/p/$NS/crossguard_v2"
VAULT_PATH="gno.land/r/$NS/crossguard_vault_v2"
AGENT_PATH="gno.land/r/$NS/crossguard_agent_v2"

echo "Deployer key : $KEY_NAME ($KEY_ADDR)"
echo "Target chain : $CHAIN_ID ($REMOTE)"
echo "Live Hub     : $HUB_PATH"
echo "Staging v2   : $PKG_PATH, $VAULT_PATH, $AGENT_PATH"

BAL_OUT="$(gnokey query -remote "$REMOTE" "bank/balances/$KEY_ADDR" 2>&1 || true)"
echo "Balance      : $(echo "$BAL_OUT" | tr '\n' ' ')"
if ! echo "$BAL_OUT" | grep -q '[1-9][0-9]*ugnot'; then
  echo "Error: $KEY_ADDR has 0 ugnot on $CHAIN_ID."
  exit 1
fi

STAGE="$(mktemp -d)"
GNO_PASS=""
cleanup() {
  unset GNO_PASS
  rm -rf "$STAGE"
}
trap cleanup EXIT

# Stage clean production files (excluding *_test.gno)
mkdir -p "$STAGE/p" "$STAGE/vault" "$STAGE/agent"

cp "$ROOT_DIR/contracts/p/crossguard/policy.gno" "$ROOT_DIR/contracts/p/crossguard/engine.gno" "$ROOT_DIR/contracts/p/crossguard/render.gno" "$STAGE/p/"
cat > "$STAGE/p/gnomod.toml" <<EOF
module = "$PKG_PATH"
gno = "0.9"
EOF
for f in "$STAGE/p"/*.gno; do
  sed -i '' 's/^package crossguard$/package crossguard_v2/' "$f"
done

cp "$ROOT_DIR/contracts/r/vault/vault.gno" "$STAGE/vault/"
cat > "$STAGE/vault/gnomod.toml" <<EOF
module = "$VAULT_PATH"
gno = "0.9"
EOF
sed -i '' \
  -e 's/^package crossguard_vault$/package crossguard_vault_v2/' \
  -e "s|\"gno.land/p/[^/]*/crossguard\"|crossguard \"$PKG_PATH\"|" \
  -e "s|hub \"gno.land/r/[^/]*/crossguard_hub\"|hub \"$HUB_PATH\"|" \
  "$STAGE/vault/vault.gno"

cp "$ROOT_DIR/contracts/r/agentbot/agentbot.gno" "$STAGE/agent/"
cat > "$STAGE/agent/gnomod.toml" <<EOF
module = "$AGENT_PATH"
gno = "0.9"
EOF
sed -i '' \
  -e 's/^package crossguard_agent$/package crossguard_agent_v2/' \
  -e "s|vault \"gno.land/r/[^/]*/crossguard_vault\"|vault \"$VAULT_PATH\"|" \
  "$STAGE/agent/agentbot.gno"

read -r -s -p "Enter gnokey passphrase for '$KEY_NAME' (input hidden, held in memory only): " GNO_PASS < /dev/tty
echo ""

wait_gpas() {
  local pkg="$1"
  echo "Waiting up to 150s for GPAS to enable $pkg ..."
  for i in $(seq 1 30); do
    local qout
    qout="$(gnokey query -remote "$REMOTE" "vm/qfile" -data "$pkg" 2>&1 || true)"
    if echo "$qout" | grep -q "gnomod.toml"; then
      echo "  [ENABLED] $pkg is live on-chain!"
      return 0
    fi
    local gpas_stat
    gpas_stat="$(curl -sG "https://gpas.onyx.testnets.gno.land/" --data-urlencode "path=$pkg" | grep -oE '<td>(passed|in review queue|does not compile|refused[^<]*)</td>' | head -n 1 | sed 's/<[^>]*>//g' || true)"
    echo "  [${i}/30] GPAS status: ${gpas_stat:-pending} ..."
    if echo "$gpas_stat" | grep -qE "does not compile|refused"; then
      echo "  [STOP] GPAS verdict for $pkg: $gpas_stat"
      return 1
    fi
    sleep 5
  done
  echo "  [TIMEOUT] $pkg is still in GPAS review queue after 150s."
  return 1
}

deploy_if_needed() {
  local dir="$1"
  local pkgpath="$2"
  local qout
  qout="$(gnokey query -remote "$REMOTE" "vm/qfile" -data "$pkgpath" 2>&1 || true)"
  if echo "$qout" | grep -q "gnomod.toml"; then
    echo "=== Already enabled: $pkgpath ==="
    return 0
  fi
  echo ""
  echo "=== Deploying $pkgpath ==="
  printf '%s\n' "$GNO_PASS" | gnokey maketx addpkg \
    -pkgpath "$pkgpath" \
    -pkgdir "$dir" \
    -gas-fee "$ADDPKG_GAS_FEE" \
    -gas-wanted "$ADDPKG_GAS_WANTED" \
    -max-deposit "$ADDPKG_MAX_DEPOSIT" \
    -chainid "$CHAIN_ID" \
    -remote "$REMOTE" \
    -broadcast \
    -insecure-password-stdin \
    "$KEY_NAME"
}

# Deploy sequentially, waiting for GPAS on each dependency before deploying dependents
deploy_if_needed "$STAGE/p" "$PKG_PATH"
wait_gpas "$PKG_PATH"

deploy_if_needed "$STAGE/vault" "$VAULT_PATH"
wait_gpas "$VAULT_PATH"

deploy_if_needed "$STAGE/agent" "$AGENT_PATH"
wait_gpas "$AGENT_PATH"

echo ""
echo "=== All 3 v2 packages ENABLED! Seeding live on-chain telemetry into $HUB_PATH ==="

echo "--- [1/5] AllowRealm($AGENT_PATH) ---"
printf '%s\n' "$GNO_PASS" | gnokey maketx call \
  -pkgpath "$VAULT_PATH" -func "AllowRealm" -args "$AGENT_PATH" \
  -gas-fee "$CALL_GAS_FEE" -gas-wanted "$CALL_GAS_WANTED" -max-deposit "$CALL_MAX_DEPOSIT" \
  -chainid "$CHAIN_ID" -remote "$REMOTE" -broadcast -insecure-password-stdin "$KEY_NAME"

echo "--- [2/5] Deposit 2,000,000 ugnot (2 GNOT) into Vault ---"
printf '%s\n' "$GNO_PASS" | gnokey maketx call \
  -pkgpath "$VAULT_PATH" -func "Deposit" -send "2000000ugnot" \
  -gas-fee "$CALL_GAS_FEE" -gas-wanted "$CALL_GAS_WANTED" -max-deposit "$CALL_MAX_DEPOSIT" \
  -chainid "$CHAIN_ID" -remote "$REMOTE" -broadcast -insecure-password-stdin "$KEY_NAME"

echo "--- [3/5] AgentBot Safe Cross-Realm Payout (0.10 GNOT -> ALLOWED) ---"
printf '%s\n' "$GNO_PASS" | gnokey maketx call \
  -pkgpath "$AGENT_PATH" -func "ExecutePayout" -args "$KEY_ADDR" -args "100000" -args "live_onyx_safe_agent_payout" \
  -gas-fee "$CALL_GAS_FEE" -gas-wanted "$CALL_GAS_WANTED" -max-deposit "$CALL_MAX_DEPOSIT" \
  -chainid "$CHAIN_ID" -remote "$REMOTE" -broadcast -insecure-password-stdin "$KEY_NAME"

echo "--- [4/5] AgentBot Prompt-Injection Redirect (0.15 GNOT -> BLOCKED on-chain) ---"
printf '%s\n' "$GNO_PASS" | gnokey maketx call \
  -pkgpath "$AGENT_PATH" -func "ExecutePayout" -args "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5" -args "150000" -args "live_onyx_prompt_injection_blocked" \
  -gas-fee "$CALL_GAS_FEE" -gas-wanted "$CALL_GAS_WANTED" -max-deposit "$CALL_MAX_DEPOSIT" \
  -chainid "$CHAIN_ID" -remote "$REMOTE" -broadcast -insecure-password-stdin "$KEY_NAME"

echo "--- [5/5] AgentBot Runaway AI Burst (6 x 0.20 GNOT -> 4 ALLOWED, 2 BLOCKED) ---"
printf '%s\n' "$GNO_PASS" | gnokey maketx call \
  -pkgpath "$AGENT_PATH" -func "SimulateRunawayBurst" -args "$KEY_ADDR" -args "200000" -args "6" \
  -gas-fee "$CALL_GAS_FEE" -gas-wanted "$CALL_GAS_WANTED" -max-deposit "$CALL_MAX_DEPOSIT" \
  -chainid "$CHAIN_ID" -remote "$REMOTE" -broadcast -insecure-password-stdin "$KEY_NAME"

echo ""
echo "=========================================================="
echo "LIVE ONYX-1 TELEMETRY SEEDED!"
echo "  Hub   : https://onyx.testnets.gno.land/r/$NS/crossguard_hub"
echo "  Vault : https://onyx.testnets.gno.land/r/$NS/crossguard_vault_v2"
echo "  Agent : https://onyx.testnets.gno.land/r/$NS/crossguard_agent_v2"
echo "=========================================================="
