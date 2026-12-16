#!/usr/bin/env bash
set -euo pipefail

# Seeds live demo transactions on Onyx-1 once GPAS enables crossguard_vault & crossguard_agent.
# Usage: ./scripts/seed-onyx-demo.sh <gnokey_name> [namespace]

if [ $# -lt 1 ]; then
  echo "Usage: $0 <gnokey_name> [namespace]"
  exit 1
fi

KEY_NAME="$1"
CHAIN_ID="onyx-1"
REMOTE="https://rpc.onyx.testnets.gno.land:443"
CALL_GAS_FEE="2000000ugnot"
CALL_GAS_WANTED="40000000"
CALL_MAX_DEPOSIT="20000000ugnot"

export PATH="$HOME/.local/bin:/opt/homebrew/bin:$PATH"
KEY_ADDR="$(gnokey list | awk -v k="$KEY_NAME" '$2 == k {for(i=1;i<=NF;i++) if($i ~ /^g1[a-z0-9]+$/) {print $i; exit}}')"
NS="${2:-$KEY_ADDR}"

GNO_PASS=""
trap 'unset GNO_PASS' EXIT
read -r -s -p "Enter gnokey passphrase for '$KEY_NAME': " GNO_PASS < /dev/tty
echo ""

printf '%s\n' "$GNO_PASS" | gnokey maketx call -pkgpath "gno.land/r/$NS/crossguard_vault" -func "AllowRealm" -args "gno.land/r/$NS/crossguard_agent" -gas-fee "$CALL_GAS_FEE" -gas-wanted "$CALL_GAS_WANTED" -max-deposit "$CALL_MAX_DEPOSIT" -chainid "$CHAIN_ID" -remote "$REMOTE" -broadcast -insecure-password-stdin "$KEY_NAME"
printf '%s\n' "$GNO_PASS" | gnokey maketx call -pkgpath "gno.land/r/$NS/crossguard_vault" -func "Deposit" -send "1500000ugnot" -gas-fee "$CALL_GAS_FEE" -gas-wanted "$CALL_GAS_WANTED" -max-deposit "$CALL_MAX_DEPOSIT" -chainid "$CHAIN_ID" -remote "$REMOTE" -broadcast -insecure-password-stdin "$KEY_NAME"
printf '%s\n' "$GNO_PASS" | gnokey maketx call -pkgpath "gno.land/r/$NS/crossguard_agent" -func "ExecutePayout" -args "$KEY_ADDR" -args "100000" -args "live_onyx_safe_agent_payout" -gas-fee "$CALL_GAS_FEE" -gas-wanted "$CALL_GAS_WANTED" -max-deposit "$CALL_MAX_DEPOSIT" -chainid "$CHAIN_ID" -remote "$REMOTE" -broadcast -insecure-password-stdin "$KEY_NAME"
printf '%s\n' "$GNO_PASS" | gnokey maketx call -pkgpath "gno.land/r/$NS/crossguard_agent" -func "ExecutePayout" -args "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5" -args "150000" -args "live_onyx_prompt_injection_blocked" -gas-fee "$CALL_GAS_FEE" -gas-wanted "$CALL_GAS_WANTED" -max-deposit "$CALL_MAX_DEPOSIT" -chainid "$CHAIN_ID" -remote "$REMOTE" -broadcast -insecure-password-stdin "$KEY_NAME"
