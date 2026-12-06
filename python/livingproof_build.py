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


@contextmanager
def _prepared():
    versioning = _versioning()
    version = versioning.resolve_version()
    checkout = versioning.in_git_checkout()
    if checkout:
        # One canonical catalog. The staged copy exists only during a build hook.
        source = PROJECT.parent / "specs" / "scenarios"
        paths = sorted(source.rglob("*.json"))
        if not paths:
            raise ValueError("The Git checkout is missing specs/scenarios JSON files")
        CATALOG.mkdir()
    try:
        if checkout:
            shutil.copyfile(PROJECT.parent / "LICENSE", LICENSE)
            for path in paths:
                destination = CATALOG / path.relative_to(source)
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(path, destination)
        else:
            if not LICENSE.is_file():
                raise ValueError("The source distribution is missing its Apache license")
            if not any(CATALOG.rglob("*.json")):
                raise ValueError("The source distribution is missing its scenario catalog")
        versioning.STAMP.write_text(
            "# SPDX-License-Identifier: Apache-2.0\n"
            "# Generated when the package is built. Do not edit.\n"
            f'__version__ = "{version}"\n',
            encoding="utf-8",
        )
        yield
    finally:
        if checkout:
            shutil.rmtree(CATALOG)
            versioning.STAMP.unlink(missing_ok=True)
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
