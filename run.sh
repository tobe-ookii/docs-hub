#!/usr/bin/env bash
#
# Build and serve the documentation hub.
#
#   ./run.sh                     # base /            port 4173
#   ./run.sh /docs/cmp/          # base /docs/cmp/   port 4173
#   ./run.sh /docs/cmp/ 8080     # base /docs/cmp/   port 8080
#   ./run.sh / 8080 --root=../other-docs        # extra args go to serve.mjs
#
# $1 BASE_PATH — path prefix the site is served under. Slashes are normalised,
#                so "docs/cmp", "/docs/cmp" and "/docs/cmp/" all work.
# $2 PORT      — defaults to 4173.
#
# BASE_PATH given here overrides `base` in the config file for this run.

set -euo pipefail
cd "$(dirname "$0")"

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  sed -n '3,14p' "$0" | sed 's/^# \{0,1\}//'
  exit 0
fi

# Building as root leaves a root-owned dist/ that later unprivileged builds
# cannot delete. Only the deploy step (rsync into a web root) needs privileges.
if [[ "${EUID}" -eq 0 && "${DOCS_HUB_ALLOW_ROOT:-}" != "1" ]]; then
  echo "Refusing to run as root: it would leave dist/ owned by root." >&2
  echo "Run as your normal user; use sudo only for the rsync into the web root." >&2
  echo "Override with DOCS_HUB_ALLOW_ROOT=1 if you really mean it." >&2
  exit 1
fi

base="${1:-/}"
port="${2:-4173}"
shift $(( $# > 2 ? 2 : $# ))

# Normalise to a leading and trailing slash: "docs/cmp" -> "/docs/cmp/"
[[ "${base}" == /* ]] || base="/${base}"
[[ "${base}" == */ ]] || base="${base}/"

if ! [[ "${port}" =~ ^[0-9]+$ ]]; then
  echo "Port must be a number, got: ${port}" >&2
  exit 1
fi

echo "base ${base}  port ${port}"
BASE_PATH="${base}" PORT="${port}" exec node serve.mjs --no-watch "$@"
