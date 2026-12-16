#!/usr/bin/env bash
set -euo pipefail

# Deploy CrossGuard (4 packages) to Gno.land Mainnet (gnoland-1)
# Added for Dec 11 Gnome Tavern Hackathon rule update ("Update: Mainnet Deployment Required").
# Security: NEVER hardcodes or stores mnemonics/passwords. Uses your local gnokey keychain interactively.
#
# Usage:
#   ./scripts/deploy-mainnet.sh <gnokey_name> [namespace]

if [ $# -lt 1 ]; then
  echo "Usage: $0 <gnokey_name> [namespace]"
  exit 1
fi

KEY_NAME="$1"
CHAIN_ID="gnoland-1"
REMOTE="https://rpc.gno.land:443"
GAS_FEE="1000000ugnot"
GAS_WANTED="8000000"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

export PATH="$HOME/.local/bin:/opt/homebrew/bin:$PATH"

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
echo "Checking mainnet ugnot balance..."
gnokey query --remote "$REMOTE" "bank/balances/$KEY_ADDR" || true
echo ""

"$ROOT_DIR/scripts/set-namespace.sh" "$NS"

deploy_pkg() {
  local dir="$1"
  local pkgpath="$2"
  echo "=== Deploying $pkgpath to MAINNET ($CHAIN_ID) ==="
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

deploy_pkg "contracts/p/crossguard" "gno.land/p/$NS/crossguard"
deploy_pkg "contracts/r/hub" "gno.land/r/$NS/crossguard_hub"
deploy_pkg "contracts/r/vault" "gno.land/r/$NS/crossguard_vault"
deploy_pkg "contracts/r/agentbot" "gno.land/r/$NS/crossguard_agent"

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

echo ""
echo "Mainnet deployment complete! Add these two lines at the top of your DoraHacks BUIDL Details:"
echo "Mainnet deployment link: https://gno.land/r/$NS/crossguard_hub"
echo "Mainnet realm or package path: gno.land/r/$NS/crossguard_hub"
