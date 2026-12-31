# SPDX-License-Identifier: Apache-2.0
"""Prove the Scenario Parameters package an environment imports is the installed archive.

Run with ``python -I`` from the environment under test. The module must sit inside that
environment, so a copy bundled in the shared image, the source tree or a link out of the
environment cannot satisfy the check.
"""
import hashlib
import json
import sys
from importlib.resources import files
from pathlib import Path


def require_inside(module_file, prefix):
    """Return the module path, or refuse one that is not inside the environment prefix."""
    module = Path(module_file).resolve()
    environment = Path(prefix).resolve()
    if not module.is_relative_to(environment):
        raise SystemExit(f"{module} is not inside the environment {environment}")
    return module


def require_catalog(root, expected, label="scenario catalog"):
    """Require every canonical JSON file and no extra JSON at any catalog depth."""
    if not isinstance(expected, dict):
        raise SystemExit(f"Expected {label} mapping must be a JSON object")
    actual = {}

    def walk(directory, prefix=""):
        for entry in directory.iterdir():
            name = prefix + entry.name
            if entry.is_dir():
                walk(entry, name + "/")
            elif entry.name.endswith(".json"):
                actual[name] = hashlib.sha256(entry.read_bytes()).hexdigest()

    if root.is_dir():
        walk(root)
    missing = sorted(set(expected) - set(actual))
    unexpected = sorted(set(actual) - set(expected))
    changed = sorted(name for name in set(expected) & set(actual) if expected[name] != actual[name])
    if not expected or missing or unexpected or changed:
        raise SystemExit(
            f"Installed {label} differs: missing={missing}, "
            f"unexpected={unexpected}, changed={changed}"
        )


if __name__ == "__main__":
    import livingproof_scenario_parameters

    if len(sys.argv) > 3:
        raise SystemExit(
            "Usage: installed_archive.py [SCENARIO_HASHES_JSON [ROBOT_SCHEMA_HASHES_JSON]]"
        )
    module = require_inside(livingproof_scenario_parameters.__file__, sys.prefix)
    print(f"installed livingproof_scenario_parameters from {module}", flush=True)
    if len(sys.argv) >= 2:
        catalog = files(livingproof_scenario_parameters).joinpath("scenarios")
        require_catalog(catalog, json.loads(sys.argv[1]))
    if len(sys.argv) >= 3:
        robot_schemas = files(livingproof_scenario_parameters).joinpath("robots")
        require_catalog(robot_schemas, json.loads(sys.argv[2]), label="robot schemas")
