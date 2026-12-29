#!/usr/bin/env bash
# Fails unless every native file under the given folders is arm64 only and carries a valid code
# signature. An Apple Silicon Mac kills an unsigned arm64 binary, ad-hoc signed ones are fine.
# It reads the files without running them, so it also works on the Intel Mac that builds them.
#
#   bash scripts/check-mac-arm64.sh "XMage Nexus.app" [more folders]
set -euo pipefail

count=0
bad=0
while IFS= read -r -d '' f; do
  case "$(file -b "$f")" in *Mach-O*) ;; *) continue ;; esac
  count=$((count + 1))
  archs=$(lipo -archs "$f" | xargs)
  if [ "$archs" != arm64 ]; then
    echo "not arm64 only ($archs): $f" >&2
    bad=$((bad + 1))
  elif ! codesign --verify "$f"; then
    echo "no valid signature: $f" >&2
    bad=$((bad + 1))
  fi
done < <(find "$@" -type f -print0)

if [ "$count" -eq 0 ]; then
  echo "no native files under: $*" >&2
  exit 1
fi
[ "$bad" -eq 0 ] || exit 1
echo "$count native files, all arm64 and signed: $*"
