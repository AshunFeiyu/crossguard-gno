#!/usr/bin/env bash
set -euo pipefail

# Deploy CrossGuard (4 production packages, *_test.gno stripped to minimize storage deposit & gas)
# to Gno.land Mainnet (gnoland-1).
#
# Security:
#   - NEVER hardcodes or writes mnemonics/passwords to disk. Prompts once silently in memory.
#   - Refuses to deploy from the exposed testnet-only key g15qt4lka99m98p367f93876glkzzp7ggwyy35fz.
#
# Usage:
#   1. Create a fresh private mainnet key locally: gnokey add gnoland_mainnet
#   2. Fund it with real mainnet GNOT on gnoland-1
#   3. Run: ./scripts/deploy-mainnet.sh gnoland_mainnet

if [ $# -lt 1 ]; then
  echo "Usage: $0 <gnokey_name> [namespace]"
  exit 1
fi

KEY_NAME="$1"
CHAIN_ID="gnoland-1"
REMOTE="https://rpc.gno.land:443"
ADDPKG_GAS_FEE="2000000ugnot"
ADDPKG_GAS_WANTED="100000000"
ADDPKG_MAX_DEPOSIT="30000000ugnot"
CALL_GAS_FEE="1000000ugnot"
CALL_GAS_WANTED="35000000"
CALL_MAX_DEPOSIT="10000000ugnot"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

export PATH="$HOME/.local/bin:/opt/homebrew/bin:$PATH"

KEY_ADDR="$(gnokey list | awk -v k="$KEY_NAME" '$2 == k {for(i=1;i<=NF;i++) if($i ~ /^g1[a-z0-9]+$/) {print $i; exit}}')"
if [ -z "$KEY_ADDR" ]; then
  echo "Error: key '$KEY_NAME' not found in gnokey. Run: gnokey add $KEY_NAME"
  exit 1
fi

if [ "$KEY_ADDR" = "g15qt4lka99m98p367f93876glkzzp7ggwyy35fz" ]; then
  echo "SAFETY BLOCK: Refusing to deploy to MAINNET with the exposed testnet-only key ($KEY_ADDR)."
  echo "Create a brand-new private key locally via 'gnokey add gnoland_mainnet' first."
  exit 1
fi

NS="${2:-$KEY_ADDR}"
echo "Deployer key : $KEY_NAME ($KEY_ADDR)"
echo "Target chain : $CHAIN_ID ($REMOTE)"
echo "Namespace    : $NS"

echo ""
echo "Checking mainnet ugnot balance..."
BAL_OUT="$(gnokey query -remote "$REMOTE" "bank/balances/$KEY_ADDR" 2>&1 || true)"
echo "$BAL_OUT"
if ! echo "$BAL_OUT" | grep -q '[1-9][0-9]*ugnot'; then
  echo "Error: $KEY_ADDR has 0 ugnot on mainnet ($CHAIN_ID)."
  echo "Fund $KEY_ADDR with mainnet GNOT first, then re-run."
  exit 1
fi

STAGE="$(mktemp -d)"
GNO_PASS=""
cleanup() {
  unset GNO_PASS
  rm -rf "$STAGE"
}
trap cleanup EXIT

PKG_PATH="gno.land/p/$NS/crossguard"
HUB_PATH="gno.land/r/$NS/crossguard_hub"
VAULT_PATH="gno.land/r/$NS/crossguard_vault"
AGENT_PATH="gno.land/r/$NS/crossguard_agent"

# Stage clean production files (excluding *_test.gno to cut gas & storage deposit ~30%)
mkdir -p "$STAGE/p" "$STAGE/hub" "$STAGE/vault" "$STAGE/agent"

cp "$ROOT_DIR/contracts/p/crossguard/policy.gno" "$ROOT_DIR/contracts/p/crossguard/engine.gno" "$ROOT_DIR/contracts/p/crossguard/render.gno" "$STAGE/p/"
printf 'module = "%s"\ngno = "0.9"\n' "$PKG_PATH" > "$STAGE/p/gnomod.toml"

cp "$ROOT_DIR/contracts/r/hub/hub.gno" "$STAGE/hub/"
printf 'module = "%s"\ngno = "0.9"\n' "$HUB_PATH" > "$STAGE/hub/gnomod.toml"

cp "$ROOT_DIR/contracts/r/vault/vault.gno" "$STAGE/vault/"
printf 'module = "%s"\ngno = "0.9"\n' "$VAULT_PATH" > "$STAGE/vault/gnomod.toml"
sed -i '' \
  -e "s|\"gno.land/p/[^/]*/crossguard\"|\"$PKG_PATH\"|" \
  -e "s|hub \"gno.land/r/[^/]*/crossguard_hub\"|hub \"$HUB_PATH\"|" \
  "$STAGE/vault/vault.gno"

cp "$ROOT_DIR/contracts/r/agentbot/agentbot.gno" "$STAGE/agent/"
printf 'module = "%s"\ngno = "0.9"\n' "$AGENT_PATH" > "$STAGE/agent/gnomod.toml"
sed -i '' \
  -e "s|vault \"gno.land/r/[^/]*/crossguard_vault\"|vault \"$VAULT_PATH\"|" \
  "$STAGE/agent/agentbot.gno"

read -r -s -p "Enter gnokey passphrase for '$KEY_NAME' (input hidden, held in memory only): " GNO_PASS < /dev/tty
echo ""

deploy_pkg() {
  local dir="$1"
  local pkgpath="$2"
  local qout
  qout="$(gnokey query -remote "$REMOTE" "vm/qfile" -data "$pkgpath" 2>&1 || true)"
  if echo "$qout" | grep -q "gnomod.toml"; then
    echo "=== Skipping $pkgpath (already enabled on $CHAIN_ID) ==="
    return 0
  fi
  echo ""
  echo "=== Deploying $pkgpath to MAINNET ($CHAIN_ID) ==="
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

deploy_pkg "$STAGE/p" "$PKG_PATH"
deploy_pkg "$STAGE/hub" "$HUB_PATH"
deploy_pkg "$STAGE/vault" "$VAULT_PATH"
deploy_pkg "$STAGE/agent" "$AGENT_PATH"

echo ""
echo "Mainnet packages broadcast! Track automatic enablement (~1 hr) at https://gpas.gno.land/"
echo "Add these two lines to the very top of DoraHacks Build 54956 Details:"
echo "Mainnet deployment link: https://gno.land/r/$NS/crossguard_hub"
echo "Mainnet realm or package path: $HUB_PATH"
