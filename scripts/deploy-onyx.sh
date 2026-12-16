#!/usr/bin/env bash
set -euo pipefail

# Deploy CrossGuard (4 packages) to Gno.land Onyx testnet (onyx-1)
# Security: NEVER hardcodes or writes mnemonics/passwords to disk. Prompts once silently in memory.
#
# Usage:
#   ./scripts/deploy-onyx.sh <gnokey_name> [namespace]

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

if ! command -v gnokey >/dev/null 2>&1; then
  echo "Error: gnokey not found on PATH"
  exit 1
fi

KEY_ADDR="$(gnokey list | awk -v k="$KEY_NAME" '$2 == k {for(i=1;i<=NF;i++) if($i ~ /^g1[a-z0-9]+$/) {print $i; exit}}')"
if [ -z "$KEY_ADDR" ]; then
  echo "Error: key '$KEY_NAME' not found in gnokey. Run: gnokey add $KEY_NAME"
  exit 1
fi

NS="${2:-$KEY_ADDR}"
echo "Deployer key : $KEY_NAME ($KEY_ADDR)"
echo "Target chain : $CHAIN_ID ($REMOTE)"
echo "Namespace    : $NS"

echo ""
echo "Checking Onyx testnet ugnot balance..."
BAL_OUT="$(gnokey query -remote "$REMOTE" "bank/balances/$KEY_ADDR" 2>&1 || true)"
echo "$BAL_OUT"
if ! echo "$BAL_OUT" | grep -q '[1-9][0-9]*ugnot'; then
  echo ""
  echo "Error: $KEY_ADDR currently has 0 ugnot on $CHAIN_ID."
  echo "Claim free testnet GNOT at https://faucet.gno.land (Onyx Faucet) first, then re-run."
  exit 1
fi

"$ROOT_DIR/scripts/set-namespace.sh" "$NS"

GNO_PASS=""
trap 'unset GNO_PASS' EXIT
read -r -s -p "Enter gnokey passphrase for '$KEY_NAME' (input hidden, held in memory only): " GNO_PASS < /dev/tty
echo ""

RECEIPT_LOG="$ROOT_DIR/.onyx-deploy.log"
: > "$RECEIPT_LOG"

deploy_pkg() {
  local dir="$1"
  local pkgpath="$2"
  local qout
  qout="$(gnokey query -remote "$REMOTE" "vm/qfile" -data "$pkgpath" 2>&1 || true)"
  if echo "$qout" | grep -q "gnomod.toml"; then
    echo "=== Skipping $pkgpath (already deployed on $CHAIN_ID) ===" | tee -a "$RECEIPT_LOG"
    return 0
  fi
  echo "" | tee -a "$RECEIPT_LOG"
  echo "=== Deploying $pkgpath from $dir ===" | tee -a "$RECEIPT_LOG"
  printf '%s\n' "$GNO_PASS" | gnokey maketx addpkg \
    -pkgpath "$pkgpath" \
    -pkgdir "$ROOT_DIR/$dir" \
    -gas-fee "$ADDPKG_GAS_FEE" \
    -gas-wanted "$ADDPKG_GAS_WANTED" \
    -max-deposit "$ADDPKG_MAX_DEPOSIT" \
    -chainid "$CHAIN_ID" \
    -remote "$REMOTE" \
    -broadcast \
    -insecure-password-stdin \
    "$KEY_NAME" 2>&1 | tee -a "$RECEIPT_LOG"
}

# 1. Pure composable policy engine package
deploy_pkg "contracts/p/crossguard" "gno.land/p/$NS/crossguard"

# 2. Shared CrossGuard Hub & Telemetry Registry Realm
deploy_pkg "contracts/r/hub" "gno.land/r/$NS/crossguard_hub"

# 3. Protected Treasury Vault Realm
deploy_pkg "contracts/r/vault" "gno.land/r/$NS/crossguard_vault"

# 4. Autonomous AI Agent Caller Realm
deploy_pkg "contracts/r/agentbot" "gno.land/r/$NS/crossguard_agent"

echo ""
echo "=== Wiring Cross-Realm Policy & Seeding Live Demo State ==="

# Allow AgentBot CodeRealm on Vault
echo "--- [Tx 1/4] AllowRealm(crossguard_agent) ---" | tee -a "$RECEIPT_LOG"
printf '%s\n' "$GNO_PASS" | gnokey maketx call \
  -pkgpath "gno.land/r/$NS/crossguard_vault" \
  -func "AllowRealm" \
  -args "gno.land/r/$NS/crossguard_agent" \
  -gas-fee "$CALL_GAS_FEE" \
  -gas-wanted "$CALL_GAS_WANTED" \
  -max-deposit "$CALL_MAX_DEPOSIT" \
  -chainid "$CHAIN_ID" \
  -remote "$REMOTE" \
  -broadcast \
  -insecure-password-stdin \
  "$KEY_NAME" 2>&1 | tee -a "$RECEIPT_LOG"

# Deposit 1.5 GNOT into Demo Vault
echo "--- [Tx 2/4] Deposit 1,500,000 ugnot into Vault ---" | tee -a "$RECEIPT_LOG"
printf '%s\n' "$GNO_PASS" | gnokey maketx call \
  -pkgpath "gno.land/r/$NS/crossguard_vault" \
  -func "Deposit" \
  -send "1500000ugnot" \
  -gas-fee "$CALL_GAS_FEE" \
  -gas-wanted "$CALL_GAS_WANTED" \
  -max-deposit "$CALL_MAX_DEPOSIT" \
  -chainid "$CHAIN_ID" \
  -remote "$REMOTE" \
  -broadcast \
  -insecure-password-stdin \
  "$KEY_NAME" 2>&1 | tee -a "$RECEIPT_LOG"

# Live Demo Tx 3: Safe AgentBot cross-realm payout (0.10 GNOT -> ALLOWED)
echo "--- [Tx 3/4] AgentBot Safe Cross-Realm Payout (ALLOWED) ---" | tee -a "$RECEIPT_LOG"
printf '%s\n' "$GNO_PASS" | gnokey maketx call \
  -pkgpath "gno.land/r/$NS/crossguard_agent" \
  -func "ExecutePayout" \
  -args "$KEY_ADDR" \
  -args "100000" \
  -args "live_onyx_safe_agent_payout" \
  -gas-fee "$CALL_GAS_FEE" \
  -gas-wanted "$CALL_GAS_WANTED" \
  -max-deposit "$CALL_MAX_DEPOSIT" \
  -chainid "$CHAIN_ID" \
  -remote "$REMOTE" \
  -broadcast \
  -insecure-password-stdin \
  "$KEY_NAME" 2>&1 | tee -a "$RECEIPT_LOG"

# Live Demo Tx 4: Prompt-injection redirect to unlisted address (-> BLOCKED, 0 ugnot moved)
echo "--- [Tx 4/4] AgentBot Prompt-Injection Redirect (BLOCKED on-chain) ---" | tee -a "$RECEIPT_LOG"
printf '%s\n' "$GNO_PASS" | gnokey maketx call \
  -pkgpath "gno.land/r/$NS/crossguard_agent" \
  -func "ExecutePayout" \
  -args "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5" \
  -args "150000" \
  -args "live_onyx_prompt_injection_blocked" \
  -gas-fee "$CALL_GAS_FEE" \
  -gas-wanted "$CALL_GAS_WANTED" \
  -max-deposit "$CALL_MAX_DEPOSIT" \
  -chainid "$CHAIN_ID" \
  -remote "$REMOTE" \
  -broadcast \
  -insecure-password-stdin \
  "$KEY_NAME" 2>&1 | tee -a "$RECEIPT_LOG"

echo ""
echo "=========================================================="
echo "Deployment & live verification complete on $CHAIN_ID!"
echo "  Package : https://onyx.testnets.gno.land/p/$NS/crossguard"
echo "  Hub     : https://onyx.testnets.gno.land/r/$NS/crossguard_hub"
echo "  Vault   : https://onyx.testnets.gno.land/r/$NS/crossguard_vault"
echo "  AgentBot: https://onyx.testnets.gno.land/r/$NS/crossguard_agent"
echo "  Console : https://ashunfeiyu.github.io/crossguard-gno/?ns=$NS"
echo "=========================================================="
