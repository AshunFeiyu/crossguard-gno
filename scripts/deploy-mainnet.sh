#!/usr/bin/env bash
set -euo pipefail

# Deploy CrossGuard (4 packages) to Gno.land Mainnet (gnoland-1)
# Security: NEVER hardcodes or writes mnemonics/passwords to disk. Prompts once silently in memory.
# IMPORTANT: Use a private mainnet wallet whose mnemonic was NEVER shared anywhere.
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
  echo "Error: key '$KEY_NAME' not found in gnokey. Run: gnokey add $KEY_NAME"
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
  exit 1
fi

"$ROOT_DIR/scripts/set-namespace.sh" "$NS"

GNO_PASS=""
trap 'unset GNO_PASS' EXIT
read -r -s -p "Enter gnokey passphrase for '$KEY_NAME' (input hidden, held in memory only): " GNO_PASS
echo ""

deploy_pkg() {
  local dir="$1"
  local pkgpath="$2"
  echo ""
  echo "=== Deploying $pkgpath to MAINNET ($CHAIN_ID) ==="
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
    "$KEY_NAME"
}

deploy_pkg "contracts/p/crossguard" "gno.land/p/$NS/crossguard"
deploy_pkg "contracts/r/hub" "gno.land/r/$NS/crossguard_hub"
deploy_pkg "contracts/r/vault" "gno.land/r/$NS/crossguard_vault"
deploy_pkg "contracts/r/agentbot" "gno.land/r/$NS/crossguard_agent"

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
  "$KEY_NAME"

echo ""
echo "Mainnet deployment complete! Add these two lines at the top of your DoraHacks BUIDL Details:"
echo "Mainnet deployment link: https://gno.land/r/$NS/crossguard_hub"
echo "Mainnet realm or package path: gno.land/r/$NS/crossguard_hub"
