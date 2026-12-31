# SPDX-License-Identifier: Apache-2.0
"""Verify a built Python package matches the release candidate before tagging.

``--development <commit>`` instead builds the committed tree with no version, as a
main push does before `release`, and requires one development version throughout.

The candidate tag does not exist until semantic-release publishes it. The build
reads that future version from LIVINGPROOF_PACKAGE_VERSION (the shared
resolver's PEP 440 version) or from an exact ``vX.Y.Z`` tag already on HEAD.
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import zipfile
from email.parser import Parser
from pathlib import Path


BUILD_FRONTEND = "build==1.6.1"
PACKAGE_CHECKER = "twine==6.2.0"
STABLE = re.compile(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}")


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def _run(cmd, **kwargs):
    result = subprocess.run(cmd, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, **kwargs)
    if result.returncode != 0:
        detail = (result.stderr or result.stdout or "").strip()
        raise ValueError(detail or f"command failed: {cmd[0]}")
    return result.stdout


def _build_env(env):
    cleaned = dict(env)
    cleaned.pop("GIT_DIR", None)
    cleaned.pop("GIT_WORK_TREE", None)
    cleaned.pop("FORCE_COLOR", None)
    cleaned["NO_COLOR"] = "1"
    return cleaned


def _metadata_version(text):
    message = Parser().parsestr(text)
    version = message.get("Version")
    if not version:
        raise ValueError("Distribution metadata has no Version")
    return version


def _wheel_version(path):
    with zipfile.ZipFile(path) as archive:
        name = next(item for item in archive.namelist() if item.endswith(".dist-info/METADATA"))
        return _metadata_version(archive.read(name).decode())


def _sdist_version(path):
    with tarfile.open(path) as archive:
        member = next(
            item for item in archive.getmembers()
            if item.name.endswith("/PKG-INFO") and item.name.count("/") == 1
        )
        return _metadata_version(archive.extractfile(member).read().decode())


def _install_version(artifact, env, catalog, robot_schemas=None):
    with tempfile.TemporaryDirectory(prefix="package-install-") as temporary:
        venv = Path(temporary) / "venv"
        _run(["uv", "--no-config", "venv", "--python", sys.executable, "--no-python-downloads", str(venv)], env=env)
        python = venv / "bin" / "python"
        _run([
            "uv", "--no-config", "--no-cache", "pip", "install", "--python", str(python), "--no-deps", str(artifact),
        ], env=env)
        probe = (
            "import importlib.metadata as metadata\n"
            "import livingproof_scenario_parameters as package\n"
            "found = metadata.version('livingproof-scenario-parameters')\n"
            "if package.__version__ != found:\n"
            "    raise SystemExit(f'installed metadata {found!r} does not match __version__ {package.__version__!r}')\n"
            "if package.resolve_input('mode', {'kind': 'category'}, 'sim') != 'sim':\n"
            "    raise SystemExit('installed Scenario Parameters resolver failed')\n"
            "print(found)\n"
        )
        # The imported package must be the installed archive, not a copy bundled in the image.
        cmd = [
            str(python), "-I", str(Path(__file__).with_name("installed_archive.py")),
            json.dumps(catalog),
        ]
        if robot_schemas is not None:
            cmd.append(json.dumps(robot_schemas))
        _run(cmd, cwd=temporary, env=env)
        return _run([str(python), "-c", probe], env=env).strip()


def built_versions(root, env, *, output=None, expected_version=None):
    """Build the committed tree, test installed versions, and optionally retain exact assets."""
    root = Path(root)
    with tempfile.TemporaryDirectory(prefix="package-release-") as temporary:
        tmp = Path(temporary)
        clone = tmp / "src"
        _run(["git", "-c", "safe.directory=*", "clone", "--quiet", str(root), str(clone)])
        venv = tmp / "venv"
        dist = tmp / "dist"
        dist.mkdir()
        build_env = _build_env(env)
        _run([
            "uv", "--no-config", "build", "--sdist", "--wheel", "--out-dir", str(dist), str(clone / "python"),
        ], env=build_env)
        wheels = sorted(dist.glob("*.whl"))
        sdists = sorted(dist.glob("*.tar.gz"))
        if len(wheels) != 1 or len(sdists) != 1:
            raise ValueError(f"Expected one wheel and one sdist, found {wheels} and {sdists}")
        wheel, sdist = wheels[0], sdists[0]
        scenarios = clone / "specs" / "scenarios"
        catalog = {
            path.relative_to(scenarios).as_posix(): hashlib.sha256(path.read_bytes()).hexdigest()
            for path in scenarios.rglob("*.json")
        }
        robots = clone / "specs" / "robots"
        robot_schemas = {
            path.name: hashlib.sha256(path.read_bytes()).hexdigest()
            for path in robots.glob("*.schema.json")
            if path.is_file()
        }
        installed_env = _build_env(env)
        installed_env.pop("LIVINGPROOF_PACKAGE_VERSION", None)
        versions = {
            "wheel": _wheel_version(wheel),
            "sdist": _sdist_version(sdist),
            "installed": _install_version(wheel, installed_env, catalog, robot_schemas),
            "sdist_installed": _install_version(sdist, installed_env, catalog, robot_schemas),
        }
        if output is not None:
            if set(versions.values()) != {expected_version}:
                raise ValueError(f"Refusing to stage inconsistent release versions: {versions}")
            license_bytes = (clone / "LICENSE").read_bytes()
            with zipfile.ZipFile(wheel) as archive:
                name, = (item for item in archive.namelist() if item.endswith(".dist-info/licenses/LICENSE"))
                if archive.read(name) != license_bytes:
                    raise ValueError("Wheel Apache license differs from source")
            with tarfile.open(sdist) as archive:
                name, = (item for item in archive.getnames() if item.count("/") == 1 and item.endswith("/LICENSE"))
                if archive.extractfile(name).read() != license_bytes:
                    raise ValueError("Source distribution Apache license differs from source")
            _run(["uv", "--no-config", "venv", "--python", sys.executable, "--no-python-downloads", str(venv)], env=build_env)
            python = venv / "bin" / "python"
            _run(["uv", "--no-config", "--no-cache", "pip", "install", "--python", str(python), PACKAGE_CHECKER], env=build_env)
            _run([str(python), "-m", "twine", "check", "--strict", str(wheel), str(sdist)], env=build_env)
            output = Path(output)
            output.mkdir()
            sums = []
            for artifact in (wheel, sdist):
                shutil.copyfile(artifact, output / artifact.name)
                sums.append(f"{hashlib.sha256(artifact.read_bytes()).hexdigest()}  {artifact.name}")
            (output / "SHA256SUMS").write_text("\n".join(sums) + "\n", encoding="utf-8")
        return versions


def _tag_commit(tag):
    try:
        return subprocess.check_output(
            ["git", "rev-parse", "--verify", f"refs/tags/{tag}^{{commit}}"],
            text=True, stderr=subprocess.DEVNULL,
        ).strip()
    except subprocess.CalledProcessError:
        return ""


def check(event_commit, candidate_commit, version, tag, *, output=None):
    if not re.fullmatch(r"[0-9a-f]{40}", candidate_commit):
        raise ValueError("Missing or malformed release candidate commit")
    if candidate_commit != event_commit or git("rev-parse", "HEAD") != candidate_commit:
        raise ValueError("Release candidate must match the event and checked-out commit")
    if not version and not tag and output is None:
        print("No stable release planned; no package version needs to be checked")
        return
    if not re.fullmatch(STABLE, version):
        raise ValueError("Missing or malformed stable release candidate version")
    if tag != f"v{version}":
        raise ValueError("Release candidate tag and version disagree")
    existing = _tag_commit(tag)
    if existing and existing != candidate_commit:
        raise ValueError(f"Release tag {tag} points at {existing}, not the release commit {candidate_commit}")
    if output is not None and existing != candidate_commit:
        raise ValueError("Release assets require the actual tag at the verified commit")
    env = os.environ.copy()
    if output is not None:
        env.pop("LIVINGPROOF_PACKAGE_VERSION", None)
    built = built_versions(Path.cwd(), env, output=output, expected_version=version)
    for label, found in built.items():
        if found != version:
            raise ValueError(
                f"Built {label} version {found!r} must match release candidate {version!r}. "
                "The build reads LIVINGPROOF_PACKAGE_VERSION or the exact release tag."
            )


def check_development(event_commit):
    """Release-first (#125): build the package on a main push before `release`.

    No forecast exists (collaboration-guidelines releases.md L174-180), so the build
    gets no version: every artifact must be the same development version.
    """
    if not re.fullmatch(r"[0-9a-f]{40}", event_commit) or git("rev-parse", "HEAD") != event_commit:
        raise ValueError("The unversioned build must be of the event and checked-out commit")
    env = os.environ.copy()
    env.pop("LIVINGPROOF_PACKAGE_VERSION", None)
    built = built_versions(Path.cwd(), env)
    found = set(built.values())
    if len(found) != 1:
        raise ValueError(f"Built package versions disagree: {built}")
    version = found.pop()
    if not re.fullmatch(r"0\.0\.0\.dev0\+(?:local|g[0-9a-f]{12,})", version):
        raise ValueError(f"The unversioned build {version!r} must be a development version")
    print(f"Unversioned package build {version} for {event_commit}")


if __name__ == "__main__":
    try:
        if sys.argv[1:2] == ["--development"]:
            check_development(*sys.argv[2:])
        elif sys.argv[1:2] == ["--release-assets"]:
            check(*sys.argv[2:-1], output=sys.argv[-1])
        else:
            check(*sys.argv[1:])
    except (TypeError, ValueError, OSError, KeyError, subprocess.CalledProcessError) as exc:
        sys.exit(str(exc))
