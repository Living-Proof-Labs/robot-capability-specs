#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Usage: tooling/check-pypi-archives.sh DISTRIBUTION_DIR [VERSION]
# Install the original wheel and source archive separately, each in a fresh environment from the
# public index, then check dependencies, that the imported package is the installed archive, and
# the installed resolver. Runs in the released shared Living Proof image (tools/in-image.sh).
# VERSION defaults to the wheel's own version.
set -euo pipefail
shopt -s nullglob
dist=$(realpath "$1")
repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
wheels=("$dist"/livingproof_scenario_parameters-*-py3-none-any.whl)
sdists=("$dist"/livingproof_scenario_parameters-*.tar.gz)
[[ ${#wheels[@]} == 1 && ${#sdists[@]} == 1 ]]
version=${2:-}
if [[ -z "$version" ]]; then
  version=${wheels[0]##*/livingproof_scenario_parameters-}
  version=${version%-py3-none-any.whl}
fi
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
for archive in "${wheels[0]}" "${sdists[0]}"; do
  venv=$(mktemp -d -p "$scratch")
  uv --no-config venv --python 3.12 --no-python-downloads "$venv"
  uv --no-config --no-cache pip install --index-url https://pypi.org/simple/ --python "$venv/bin/python" "$archive"
  uv --no-config pip check --python "$venv/bin/python"
  (cd "$scratch"
   "$venv/bin/python" -I "$repo/tooling/installed_archive.py"
   "$venv/bin/python" -I - "$version" <<'PYTHON'
import sys
from importlib.metadata import distribution
import livingproof_scenario_parameters as package

expected = sys.argv[1]
dist = distribution("livingproof-scenario-parameters")
assert dist.version == package.__version__ == expected and not dist.requires
assert package.resolve_input("mode", {"kind": "category"}, "sim") == "sim"
PYTHON
  )
done
