#!/usr/bin/env bash
set -euo pipefail

repo=$(cd -- "$(dirname -- "$0")/.." && pwd)
cd "$repo"
node_release=v24.22.3
release=$(node --print "require('./package.json').version")
output=${ALMOSTSOCIAL_PORTABLE_OUTPUT:-"$repo/portable-output"}
cache=${ALMOSTSOCIAL_PORTABLE_CACHE:-"${TMPDIR:-/tmp}/almostsocial-node-${node_release}"}
mkdir -p "$output" "$cache"
output=$(cd "$output" && pwd)
cache=$(cd "$cache" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

if [ "$#" -eq 0 ]; then
  set -- windows-x64 windows-arm64 macos-arm64 macos-x64 linux-x64 linux-arm64
fi

if [ "${ALMOSTSOCIAL_PORTABLE_USE_BUILD:-0}" != 1 ]; then
  npm run build
fi
test -f .next/BUILD_ID
test -f dist-server/server/web.js
curl --fail --silent --show-error --location --retry 2 \
  "https://nodejs.org/dist/$node_release/SHASUMS256.txt" -o "$work/SHASUMS256.txt"

for target in "$@"; do
  arch=${target##*-}
  case "$arch" in
    x64|arm64) ;;
    *) printf 'Unknown architecture: %s\n' "$arch" >&2; exit 1 ;;
  esac
  npm_os=''
  libc_args=()
  case "${target%-*}" in
    windows) node_os=win; npm_os=win32; suffix=zip; launcher=Start-AlmostSocial.cmd ;;
    macos) node_os=darwin; npm_os=darwin; suffix=tar.xz; launcher=Start-AlmostSocial.command ;;
    linux) node_os=linux; npm_os=linux; suffix=tar.xz; launcher=Start-AlmostSocial.sh; libc_args=(--libc=glibc) ;;
    *) printf 'Unknown target: %s\n' "$target" >&2; exit 1 ;;
  esac
  printf 'Packaging AlmostSocial %s for %s\n' "$release" "$target"
  distribution="node-$node_release-$node_os-$arch"
  binary_archive="$distribution.$suffix"
  expected=$(awk -v name="$binary_archive" '$2==name {print $1}' "$work/SHASUMS256.txt")
  if [[ ! "$expected" =~ ^[0-9a-f]{64}$ ]]; then
    printf 'Missing official checksum for %s\n' "$binary_archive" >&2
    exit 1
  fi
  if [ ! -f "$cache/$binary_archive" ] || ! (cd "$cache" && printf '%s  %s\n' "$expected" "$binary_archive" | sha256sum -c --status); then
    curl --fail --silent --show-error --location --retry 2 \
      "https://nodejs.org/dist/$node_release/$binary_archive" -o "$cache/$binary_archive.download"
    mv "$cache/$binary_archive.download" "$cache/$binary_archive"
  fi
  (cd "$cache" && printf '%s  %s\n' "$expected" "$binary_archive" | sha256sum -c -)

  stage="$work/$target"
  bundle="$stage/AlmostSocial"
  app="$bundle/app"
  mkdir -p "$app/.next" "$app/scripts" "$app/demo-assets" "$bundle/runtime" "$bundle/docs" "$bundle/licenses"
  tar -C .next --exclude=./cache --exclude=./dev -cf - . | tar -C "$app/.next" -xf -
  cp -R dist-server migrations public next.config.mjs "$app/"
  cp scripts/start-portable.mjs scripts/seed-portable.mjs "$app/scripts/"
  cp docs/screenshots/discovery.png "$app/demo-assets/"
  cp package.json package-lock.json "$app/"
  cp AGENTS.md CLAUDE.md LICENSE-PROPOSAL.md SECURITY.md "$bundle/"
  cp docs/providers.md docs/architecture.md "$bundle/docs/"
  cp packaging/portable/START-HERE.txt "$bundle/"
  if [ "$npm_os" = win32 ]; then
    sed 's/$/\r/' "packaging/portable/$launcher" > "$bundle/$launcher"
  else
    cp "packaging/portable/$launcher" "$bundle/"
  fi
  cp packaging/portable/settings.env.example "$bundle/.env.example"

  if [ "$suffix" = zip ]; then
    unzip -p "$cache/$binary_archive" "$distribution/node.exe" > "$bundle/runtime/node.exe"
    unzip -p "$cache/$binary_archive" "$distribution/LICENSE" > "$bundle/runtime/LICENSE"
  else
    tar -xJOf "$cache/$binary_archive" "$distribution/bin/node" > "$bundle/runtime/node"
    tar -xJOf "$cache/$binary_archive" "$distribution/LICENSE" > "$bundle/runtime/LICENSE"
    chmod +x "$bundle/runtime/node"
  fi
  (cd "$app" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --os="$npm_os" --cpu="$arch" "${libc_args[@]}")
  # The compiled app already contains the icon code and needs no Next compiler or test runner.
  cp "$app/node_modules/lucide-react/LICENSE" "$bundle/licenses/lucide-react.txt"
  rm -rf "$app/node_modules/.bin" "$app/node_modules/@next"/swc-* \
    "$app/node_modules/lucide-react" "$app/node_modules/@playwright/test" \
    "$app/node_modules/playwright" "$app/node_modules/playwright-core"
  native="$app/node_modules/@img/sharp-$npm_os-$arch"
  if ! compgen -G "$native/lib/*.node" >/dev/null; then
    printf 'Missing the Sharp image runtime for %s\n' "$target" >&2
    exit 1
  fi

  artifact="AlmostSocial-$release-$target.zip"
  (cd "$stage" && zip -qr "$stage/$artifact" AlmostSocial)
  unzip -tq "$stage/$artifact"
  mv "$stage/$artifact" "$output/$artifact"
  (cd "$output" && sha256sum "$artifact" > "$artifact.sha256")
  rm -rf "$stage"
done
