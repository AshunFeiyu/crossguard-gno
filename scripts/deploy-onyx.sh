#!/usr/bin/env bash
set -euo pipefail

# Deploy CrossGuard (4 packages) to Gno.land Onyx testnet (onyx-1)
# Security: NEVER hardcodes or stores mnemonics/passwords. Uses your local gnokey keychain interactively.
#
# Usage:
#   ./scripts/deploy-onyx.sh <gnokey_name> [namespace]
#
# If [namespace] is omitted, defaults to your key's g1... address (zero username registration required!).

if [ $# -lt 1 ]; then
  echo "Usage: $0 <gnokey_name> [namespace]"
  exit 1
fi

KEY_NAME="$1"
CHAIN_ID="onyx-1"
REMOTE="https://rpc.onyx.testnets.gno.land:443"
GAS_FEE="1000000ugnot"
GAS_WANTED="8000000"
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

# Verify funded balance before spending gas
echo ""
echo "Checking testnet ugnot balance..."
gnokey query --remote "$REMOTE" "bank/balances/$KEY_ADDR" || true
echo ""

"$ROOT_DIR/scripts/set-namespace.sh" "$NS"

deploy_pkg() {
  local dir="$1"
  local pkgpath="$2"
  echo "=== Deploying $pkgpath from $dir ==="
  gnokey maketx addpkg \
    -pkgpath "$pkgpath" \
    -pkgdir "$ROOT_DIR/$dir" \
    -gas-fee "$GAS_FEE" \
    -gas-wanted "$GAS_WANTED" \
    -chainid "$CHAIN_ID" \
    -remote "$REMOTE" \
    -broadcast \
    "$KEY_NAME"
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
gnokey maketx call \
  -pkgpath "gno.land/r/$NS/crossguard_vault" \
  -func "AllowRealm" \
  -args "gno.land/r/$NS/crossguard_agent" \
  -gas-fee "$GAS_FEE" \
  -gas-wanted "5000000" \
  -chainid "$CHAIN_ID" \
  -remote "$REMOTE" \
  -broadcast \
  "$KEY_NAME"

# Deposit 1.5 GNOT into Demo Vault
gnokey maketx call \
  -pkgpath "gno.land/r/$NS/crossguard_vault" \
  -func "Deposit" \
  -send "1500000ugnot" \
  -gas-fee "$GAS_FEE" \
  -gas-wanted "5000000" \
  -chainid "$CHAIN_ID" \
  -remote "$REMOTE" \
  -broadcast \
  "$KEY_NAME"

# Live Demo Tx 1: Safe AgentBot cross-realm payout (0.10 GNOT -> ALLOWED)
gnokey maketx call \
  -pkgpath "gno.land/r/$NS/crossguard_agent" \
  -func "ExecutePayout" \
  -args "$KEY_ADDR" \
  -args "100000" \
  -args "live_onyx_safe_agent_payout" \
  -gas-fee "$GAS_FEE" \
  -gas-wanted "5000000" \
  -chainid "$CHAIN_ID" \
  -remote "$REMOTE" \
  -broadcast \
  "$KEY_NAME"

# Live Demo Tx 2: Prompt-injection redirect to unlisted address (-> BLOCKED, 0 ugnot moved)
gnokey maketx call \
  -pkgpath "gno.land/r/$NS/crossguard_agent" \
  -func "ExecutePayout" \
  -args "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5" \
  -args "150000" \
  -args "live_onyx_prompt_injection_blocked" \
  -gas-fee "$GAS_FEE" \
  -gas-wanted "5000000" \
  -chainid "$CHAIN_ID" \
  -remote "$REMOTE" \
  -broadcast \
  "$KEY_NAME"

echo ""
echo "Deployment & live verification complete!"
echo "  Package : https://onyx.testnets.gno.land/p/$NS/crossguard"
echo "  Hub     : https://onyx.testnets.gno.land/r/$NS/crossguard_hub"
echo "  Vault   : https://onyx.testnets.gno.land/r/$NS/crossguard_vault"
echo "  AgentBot: https://onyx.testnets.gno.land/r/$NS/crossguard_agent"
