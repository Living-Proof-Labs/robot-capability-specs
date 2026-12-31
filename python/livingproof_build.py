# SPDX-License-Identifier: Apache-2.0
"""Build backend for the release-tag version and bundled scenario catalog and robot schemas."""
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
    created_dirs = []
    created_files = []
    primary_exc = None
    try:
        if checkout:
            # One canonical catalog. Staged copies exist only during a build hook.
            source = PROJECT.parent / "specs" / "scenarios"
            paths = sorted(p for p in source.rglob("*.json") if p.is_file())
            if not paths:
                raise ValueError("The Git checkout is missing specs/scenarios JSON files")
            robot_source = PROJECT.parent / "specs" / "robots"
            robot_paths = sorted(p for p in robot_source.glob("*.schema.json") if p.is_file())
            if not robot_paths:
                raise ValueError("The Git checkout is missing specs/robots schema JSON files")
            CATALOG.mkdir()
            created_dirs.append(CATALOG)
            for path in paths:
                destination = CATALOG / path.relative_to(source)
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(path, destination)
            ROBOT_SCHEMAS.mkdir()
            created_dirs.append(ROBOT_SCHEMAS)
            for path in robot_paths:
                shutil.copyfile(path, ROBOT_SCHEMAS / path.name)
            if not LICENSE.exists():
                created_files.append(LICENSE)
            shutil.copyfile(PROJECT.parent / "LICENSE", LICENSE)
        else:
            if not LICENSE.is_file():
                raise ValueError("The source distribution is missing its Apache license")
            if not any(p.is_file() for p in CATALOG.rglob("*.json")):
                raise ValueError("The source distribution is missing its scenario catalog")
            if not any(p.is_file() for p in ROBOT_SCHEMAS.glob("*.schema.json")):
                raise ValueError("The source distribution is missing its robot schemas")
        if checkout and not versioning.STAMP.exists():
            created_files.append(versioning.STAMP)
        versioning.STAMP.write_text(
            "# SPDX-License-Identifier: Apache-2.0\n"
            "# Generated when the package is built. Do not edit.\n"
            f'__version__ = "{version}"\n',
            encoding="utf-8",
        )
        yield
    except BaseException as exc:
        primary_exc = exc
        raise
    finally:
        if checkout:
            cleanup_exc = None
            for directory in created_dirs:
                try:
                    shutil.rmtree(directory)
                except OSError as exc:
                    if cleanup_exc is None:
                        cleanup_exc = exc
            for file_path in created_files:
                try:
                    file_path.unlink(missing_ok=True)
                except OSError as exc:
                    if cleanup_exc is None:
                        cleanup_exc = exc
            if cleanup_exc is not None and primary_exc is None:
                raise cleanup_exc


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
