#!/bin/sh
set -eu
case "$0" in
  */*) launcher_dir=${0%/*} ;;
  *) launcher_dir=. ;;
esac
bundle=$(CDPATH= cd -- "$launcher_dir" && pwd)
exec "$bundle/runtime/node" "$bundle/app/scripts/start-portable.mjs" "$@"
