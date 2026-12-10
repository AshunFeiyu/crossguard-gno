#!/usr/bin/env bash
set -euo pipefail

# Safely rewrites the CrossGuard Gno module namespace across contracts/ and web/
# Usage: ./scripts/set-namespace.sh <new_namespace>
# Example: ./scripts/set-namespace.sh g1youraddress...  OR  ./scripts/set-namespace.sh ashunfeiyu

if [ $# -ne 1 ] || [ -z "$1" ]; then
  echo "Usage: $0 <namespace>"
  exit 1
fi

NEW_NS="$1"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

CURRENT_NS="$(sed -n 's/^module = "gno.land\/p\/\([^/]*\)\/crossguard"$/\1/p' "$ROOT_DIR/contracts/p/crossguard/gnomod.toml")"
if [ -z "$CURRENT_NS" ]; then
  echo "Error: could not detect current namespace from contracts/p/crossguard/gnomod.toml"
  exit 1
fi

if [ "$CURRENT_NS" = "$NEW_NS" ]; then
  echo "Namespace is already set to '$NEW_NS'."
  exit 0
fi

echo "Updating namespace: $CURRENT_NS -> $NEW_NS"

python3 - "$ROOT_DIR" "$CURRENT_NS" "$NEW_NS" <<'EOF'
import os, sys

root, old_ns, new_ns = sys.argv[1], sys.argv[2], sys.argv[3]
targets = []
for sub in ("contracts", "web/src"):
    base = os.path.join(root, sub)
    for dirpath, _, filenames in os.walk(base):
        for fn in filenames:
            if fn.endswith((".gno", ".toml", ".ts", ".tsx")):
                targets.append(os.path.join(dirpath, fn))

for path in targets:
    with open(path, "r", encoding="utf-8") as f:
        text = f.read()
    updated = (
        text.replace(f"gno.land/p/{old_ns}/crossguard", f"gno.land/p/{new_ns}/crossguard")
            .replace(f"gno.land/r/{old_ns}/crossguard_", f"gno.land/r/{new_ns}/crossguard_")
            .replace(f"DEFAULT_NAMESPACE = '{old_ns}'", f"DEFAULT_NAMESPACE = '{new_ns}'")
    )
    if updated != text:
        with open(path, "w", encoding="utf-8") as f:
            f.write(updated)
        print("Updated:", os.path.relpath(path, root))
EOF

echo "Done. Re-run 'gno test ./...' inside contracts/ and 'npm run build' inside web/ to verify."
