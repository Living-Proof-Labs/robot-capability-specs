#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Usage: tools/in-image.sh COMMAND [ARGUMENT...]
# Run a command in the released shared browser-development image (compose service
# "browser-development"), as the checkout owner. One rule for what the command sees:
# the checkout is mounted at /workspace/specs (the working directory) and also at its
# own host path, and the runner's temporary directory is mounted at its own host path,
# so archives in either place can be named by the absolute path the runner uses (for
# example "$GITHUB_WORKSPACE/pypi-dist" in the PyPI receiver, or a build output under
# "$RUNNER_TEMP").
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
export LOCAL_UID=${LOCAL_UID:-$(id -u)} LOCAL_GID=${LOCAL_GID:-$(id -g)}
root=$(pwd -P)
tmp=$(realpath "${RUNNER_TEMP:-${TMPDIR:-/tmp}}")
mounts=(-v "$root:$root")
[[ "$tmp" == "$root" ]] || mounts+=(-v "$tmp:$tmp")
exec docker compose run --rm --no-TTY "${mounts[@]}" browser-development "$@"
