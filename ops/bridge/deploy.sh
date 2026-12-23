#!/bin/sh
set -eu

HOST="${1:-adam@192.168.1.225}"
DIR="$(cd "$(dirname "$0")" && pwd)"
MANABREW="${MANABREW_DIR:-$DIR/../../../manabrew-bridge}"
NODE="node-v24.24.0-linux-x64"
NODE_SHA256="e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17"

if [ ! -f "$MANABREW/packages/xmage-bridge/src/main.ts" ] || [ ! -f "$MANABREW/src/protocol/version.ts" ]; then
  echo "No bridge sources in $MANABREW: set MANABREW_DIR, then run yarn install and yarn gen:types there" >&2
  exit 1
fi

OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
COMMIT="$(git -C "$MANABREW" describe --always --dirty --abbrev=12)"
"$MANABREW/node_modules/.bin/esbuild" "$MANABREW/packages/xmage-bridge/src/main.ts" \
  --bundle --platform=node --format=esm --target=node24 \
  --banner:js="// manabrew $COMMIT" --outfile="$OUT/bridge.mjs"

if [ -n "${BUILD_ONLY:-}" ]; then
  cp "$OUT/bridge.mjs" "$BUILD_ONLY"
  exit 0
fi

ssh "$HOST" "set -eu
  mkdir -p ~/xmage-bridge ~/apps
  if [ ! -x ~/apps/$NODE/bin/node ]; then
    cd ~/apps
    curl -fsSLO https://nodejs.org/dist/v24.24.0/$NODE.tar.xz
    echo '$NODE_SHA256  $NODE.tar.xz' | sha256sum -c -
    tar -xJf $NODE.tar.xz
    rm $NODE.tar.xz
  fi"
scp -q "$OUT/bridge.mjs" "$DIR/bridge.env.example" "$DIR/xmage-bridge.service" "$HOST:xmage-bridge/"
ssh "$HOST" 'cd ~/xmage-bridge && { [ -f bridge.env ] || install -m 600 bridge.env.example bridge.env; }'
ssh -t "$HOST" 'sudo install -m 644 ~/xmage-bridge/xmage-bridge.service /etc/systemd/system/xmage-bridge.service \
  && sudo systemctl daemon-reload \
  && if systemctl -q is-enabled xmage-bridge; then
       sudo systemctl restart xmage-bridge && systemctl --no-pager --lines=5 status xmage-bridge
     else
       echo "Installed, not started. Fill in ~/xmage-bridge/bridge.env, then: sudo systemctl enable --now xmage-bridge"
     fi'
