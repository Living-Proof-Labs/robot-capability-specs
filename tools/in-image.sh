#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Usage: tools/in-image.sh COMMAND [ARGUMENT...]
# Run a command in the released shared Living Proof image (compose service "packaging"), as the
# checkout owner, with the checkout mounted at /workspace/specs and the runner's temporary
# directory mounted at its own path, so archives staged there can be named by absolute path.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
export LOCAL_UID=${LOCAL_UID:-$(id -u)} LOCAL_GID=${LOCAL_GID:-$(id -g)}
tmp=$(realpath "${RUNNER_TEMP:-${TMPDIR:-/tmp}}")
exec docker compose run --rm --no-TTY -v "$tmp:$tmp" packaging "$@"
