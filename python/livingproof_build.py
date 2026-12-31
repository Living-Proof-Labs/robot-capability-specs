# SPDX-License-Identifier: Apache-2.0
"""Build backend for the release-tag version and bundled scenario catalog."""
import importlib.util
import shutil
from contextlib import contextmanager
from pathlib import Path

from setuptools.build_meta import (
    build_sdist as _build_sdist,
    build_wheel as _build_wheel,
    get_requires_for_build_sdist as _requires_sdist,
    get_requires_for_build_wheel as _requires_wheel,
    prepare_metadata_for_build_wheel as _prepare_metadata,
)


def _versioning():
    path = Path(__file__).resolve().parent / "livingproof_scenario_parameters" / "versioning.py"
    spec = importlib.util.spec_from_file_location("livingproof_versioning", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


PROJECT = Path(__file__).resolve().parent
LICENSE = PROJECT / "LICENSE"
CATALOG = PROJECT / "livingproof_scenario_parameters" / "scenarios"
ROBOT_SCHEMAS = PROJECT / "livingproof_scenario_parameters" / "robots"


@contextmanager
def _prepared():
    versioning = _versioning()
    version = versioning.resolve_version()
    checkout = versioning.in_git_checkout()
    created = []
    copied_license = False
    wrote_stamp = False
    try:
        if checkout:
            # One canonical catalog. Staged copies exist only during a build hook.
            source = PROJECT.parent / "specs" / "scenarios"
            paths = sorted(source.rglob("*.json"))
            if not paths:
                raise ValueError("The Git checkout is missing specs/scenarios JSON files")
            robot_source = PROJECT.parent / "specs" / "robots"
            robot_paths = sorted(robot_source.glob("*.schema.json"))
            if not robot_paths:
                raise ValueError("The Git checkout is missing specs/robots schema JSON files")
            CATALOG.mkdir()
            created.append(CATALOG)
            for path in paths:
                destination = CATALOG / path.relative_to(source)
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(path, destination)
            ROBOT_SCHEMAS.mkdir()
            created.append(ROBOT_SCHEMAS)
            for path in robot_paths:
                shutil.copyfile(path, ROBOT_SCHEMAS / path.name)
            shutil.copyfile(PROJECT.parent / "LICENSE", LICENSE)
            copied_license = True
        else:
            if not LICENSE.is_file():
                raise ValueError("The source distribution is missing its Apache license")
            if not any(CATALOG.rglob("*.json")):
                raise ValueError("The source distribution is missing its scenario catalog")
            if not any(ROBOT_SCHEMAS.glob("*.schema.json")):
                raise ValueError("The source distribution is missing its robot schemas")
        versioning.STAMP.write_text(
            "# SPDX-License-Identifier: Apache-2.0\n"
            "# Generated when the package is built. Do not edit.\n"
            f'__version__ = "{version}"\n',
            encoding="utf-8",
        )
        wrote_stamp = True
        yield
    finally:
        if checkout:
            for directory in created:
                shutil.rmtree(directory)
            if wrote_stamp:
                versioning.STAMP.unlink(missing_ok=True)
            if copied_license:
                LICENSE.unlink(missing_ok=True)


def get_requires_for_build_wheel(config_settings=None):
    with _prepared():
        return _requires_wheel(config_settings)


def get_requires_for_build_sdist(config_settings=None):
    with _prepared():
        return _requires_sdist(config_settings)


def prepare_metadata_for_build_wheel(metadata_directory, config_settings=None):
    with _prepared():
        return _prepare_metadata(metadata_directory, config_settings)


def build_wheel(wheel_directory, config_settings=None, metadata_directory=None):
    with _prepared():
        return _build_wheel(wheel_directory, config_settings, metadata_directory)


def build_sdist(sdist_directory, config_settings=None):
    with _prepared():
        return _build_sdist(sdist_directory, config_settings)
