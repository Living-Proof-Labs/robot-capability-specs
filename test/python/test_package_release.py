# SPDX-License-Identifier: Apache-2.0
"""The built package version follows the release tag, not a committed literal."""
import importlib.util
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
CHECK = ROOT / "tooling/check-package-release.py"
PROJECT = ROOT / "python"
STABLE = re.compile(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}")
LOCAL = re.compile(r"0\.0\.0\.dev0\+(?:local|g[0-9a-f]{12,})")


def load_checker():
    spec = importlib.util.spec_from_file_location("check_package_release", CHECK)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class PackageReleaseTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        ignore = shutil.ignore_patterns("__pycache__", "*.egg-info", "build", "dist", "_version.py", "VERSION")
        shutil.copytree(PROJECT, self.root / "python", ignore=ignore)
        shutil.copytree(ROOT / "specs/scenarios", self.root / "specs/scenarios")
        shutil.copytree(ROOT / "specs/robots", self.root / "specs/robots")
        shutil.copy(ROOT / ".gitignore", self.root / ".gitignore")
        shutil.copy(ROOT / "LICENSE", self.root / "LICENSE")
        self.git("init", "-q")
        self.git("config", "user.name", "Fixture")
        self.git("config", "user.email", "fixture@example.invalid")
        self.git("add", "python", "specs/scenarios", "specs/robots", ".gitignore", "LICENSE")
        self.git("commit", "-qm", "fixture")
        self.commit = self.git("rev-parse", "HEAD")
        self.checker = load_checker()

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root, text=True).strip()

    def check(self, commit, version, tag, *, event_commit=None, package_version=None):
        env = os.environ.copy()
        env.pop("LIVINGPROOF_PACKAGE_VERSION", None)
        if package_version is not None:
            env["LIVINGPROOF_PACKAGE_VERSION"] = package_version
        return subprocess.run(
            [sys.executable, str(CHECK), event_commit or self.commit, commit, version, tag],
            cwd=self.root, capture_output=True, text=True, env=env,
        )

    def versions(self, package_version=None):
        env = os.environ.copy()
        env.pop("LIVINGPROOF_PACKAGE_VERSION", None)
        env.pop("GIT_DIR", None)
        env.pop("GIT_WORK_TREE", None)
        if package_version is not None:
            env["LIVINGPROOF_PACKAGE_VERSION"] = package_version
        return self.checker.built_versions(self.root, env)

    def tag(self, name):
        self.git("tag", "-a", name, "-m", "Fixture release")

    def test_project_metadata_has_no_committed_version(self):
        text = (PROJECT / "pyproject.toml").read_text()
        self.assertIn('dynamic = ["version"]', text)
        self.assertNotRegex(text, r'(?m)^version\s*=\s*["\']')
        self.assertFalse((PROJECT / "livingproof_scenario_parameters/_version.py").exists())

    def test_exact_tag_build_matches_the_candidate_and_ignores_worktree_edits(self):
        self.tag("v1.2.3")
        before = self.git("status", "--porcelain", "--untracked-files=all")
        result = self.check(self.commit, "1.2.3", "v1.2.3")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.git("status", "--porcelain", "--untracked-files=all"), before)
        (self.root / "python/pyproject.toml").write_text('name = "tampered"\n')
        dirty = self.check(self.commit, "1.2.3", "v1.2.3")
        self.assertEqual(dirty.returncode, 0, dirty.stderr)
        refused = self.check(self.commit, "1.2.4", "v1.2.4")
        self.assertNotEqual(refused.returncode, 0)
        self.assertIn("must match release candidate", refused.stderr)
        built = self.versions()
        self.assertEqual(set(built.values()), {"1.2.3"})

    def test_resolver_version_matches_without_a_tag(self):
        result = self.check(self.commit, "1.2.3", "v1.2.3", package_version="1.2.3")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(set(self.versions(package_version="1.2.3").values()), {"1.2.3"})

    def test_mismatched_build_is_refused(self):
        self.tag("v1.2.3")
        wrong_candidate = self.check(self.commit, "9.9.9", "v9.9.9")
        self.assertNotEqual(wrong_candidate.returncode, 0)
        self.assertIn("must match release candidate", wrong_candidate.stderr)
        wrong_resolver = self.check(self.commit, "1.2.3", "v1.2.3", package_version="9.9.9")
        self.assertNotEqual(wrong_resolver.returncode, 0)
        self.assertIn("does not match the release tag", wrong_resolver.stderr)
        self.git("tag", "-d", "v1.2.3")
        untagged = self.check(self.commit, "1.2.3", "v1.2.3", package_version="9.9.9")
        self.assertNotEqual(untagged.returncode, 0)
        self.assertIn("must match release candidate", untagged.stderr)

    def test_non_release_build_is_not_a_stable_version(self):
        built = self.versions()
        self.assertEqual(len(set(built.values())), 1, built)
        version = next(iter(built.values()))
        self.assertRegex(version, LOCAL)
        self.assertIsNone(STABLE.fullmatch(version))
        short = self.git("rev-parse", "--short=12", "HEAD")
        self.assertEqual(version, f"0.0.0.dev0+g{short}")
        result = self.check(self.commit, "", "")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("No stable release planned", result.stdout)

    def development(self, event_commit=None, package_version=None):
        env = os.environ.copy()
        env.pop("LIVINGPROOF_PACKAGE_VERSION", None)
        if package_version is not None:
            env["LIVINGPROOF_PACKAGE_VERSION"] = package_version
        return subprocess.run(
            [sys.executable, str(CHECK), "--development", event_commit or self.commit],
            cwd=self.root, capture_output=True, text=True, env=env,
        )

    def test_release_first_main_push_builds_an_unversioned_package(self):
        # #125: before `release`, a main push builds the package with no forecast
        # (releases.md L174-180). Every artifact is the same development version.
        short = self.git("rev-parse", "--short=12", "HEAD")
        result = self.development(package_version="9.9.9")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn(f"0.0.0.dev0+g{short}", result.stdout)
        moved = self.development(event_commit="f" * 40)
        self.assertNotEqual(moved.returncode, 0)
        self.assertIn("checked-out commit", moved.stderr)

    def test_release_first_unversioned_build_refuses_a_stable_version(self):
        self.tag("v1.2.3")
        result = self.development()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("must be a development version", result.stderr)

    def test_dirty_tagged_checkout_stays_a_development_version(self):
        self.tag("v1.2.3")
        (self.root / "python/MARKER").write_text("local edit\n")
        env = os.environ.copy()
        env.pop("LIVINGPROOF_PACKAGE_VERSION", None)
        version = subprocess.check_output(
            [sys.executable, "-c",
             "from livingproof_scenario_parameters.versioning import resolve_version; print(resolve_version())"],
            cwd=self.root / "python", env=env, text=True,
        ).strip()
        self.assertRegex(version, LOCAL)
        self.assertIsNone(STABLE.fullmatch(version))
        env["LIVINGPROOF_PACKAGE_VERSION"] = "1.2.3"
        refused = subprocess.run(
            [sys.executable, "-c",
             "from livingproof_scenario_parameters.versioning import resolve_version; resolve_version()"],
            cwd=self.root / "python", env=env, text=True, capture_output=True,
        )
        self.assertNotEqual(refused.returncode, 0)
        self.assertIn("uncommitted changes", refused.stderr)

    def test_release_tag_on_another_commit_is_refused(self):
        self.tag("v1.2.3")
        (self.root / "python/MARKER").write_text("later\n")
        self.git("add", "python/MARKER")
        self.git("commit", "-qm", "later")
        head = self.git("rev-parse", "HEAD")
        failure = self.check(head, "1.2.3", "v1.2.3", event_commit=head)
        self.assertNotEqual(failure.returncode, 0)
        self.assertIn("points at", failure.stderr)

    def test_rejects_missing_or_wrong_candidate_identity(self):
        cases = [
            ("", "1.2.3", "v1.2.3", None, "Missing or malformed release candidate commit"),
            ("f" * 40, "", "", "f" * 40, "checked-out commit"),
            (self.commit, "1.2.3", "v1.2.3", "f" * 40, "checked-out commit"),
            (self.commit, "", "v1.2.3", None, "stable release candidate version"),
            (self.commit, "01.2.3", "v01.2.3", None, "stable release candidate version"),
            (self.commit, "1.2.3", "", None, "tag and version disagree"),
            (self.commit, "1.2.3", "v1.2.4", None, "tag and version disagree"),
        ]
        for commit, version, tag, event, message in cases:
            with self.subTest(commit=commit, version=version, tag=tag, event=event):
                failure = self.check(commit, version, tag, event_commit=event)
                self.assertNotEqual(failure.returncode, 0)
                self.assertIn(message, failure.stderr)

    def test_in_place_tag_install_leaves_a_clean_worktree(self):
        self.tag("v1.2.3")
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        venv = Path(temporary.name) / "venv"
        subprocess.check_call(["uv", "--no-config", "venv", "--python", sys.executable, "--no-python-downloads", str(venv)])
        env = os.environ.copy()
        env.pop("LIVINGPROOF_PACKAGE_VERSION", None)
        python = venv / "bin" / "python"
        subprocess.check_call([
            "uv", "--no-config", "--no-cache", "pip", "install", "--python", str(python),
            str(self.root / "python"),
        ], env=env)
        installed = subprocess.check_output(
            [str(python), "-c", "import livingproof_scenario_parameters as package; print(package.__version__)"],
            text=True,
        ).strip()
        self.assertEqual(installed, "1.2.3")
        self.assertEqual(self.git("status", "--porcelain", "--untracked-files=all"), "")

    def test_ambiguous_release_tags_are_refused(self):
        self.tag("v1.2.3")
        self.tag("v1.2.4")
        failure = self.check(self.commit, "1.2.4", "v1.2.4")
        self.assertNotEqual(failure.returncode, 0)
        self.assertIn("more than one stable release tag", failure.stderr)


    def test_release_assets_refuse_missing_tag_then_stage_exact_originals(self):
        tags_before = self.git("tag", "--list")
        output = self.root / "artifacts" / "release-assets"
        output.parent.mkdir()
        cmd = [sys.executable, str(CHECK), "--release-assets", self.commit, self.commit,
               "1.2.3", "v1.2.3", str(output)]
        result = subprocess.run(cmd, cwd=self.root, capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("require the actual tag", result.stderr)
        self.assertFalse(output.exists())
        self.assertEqual(self.git("tag", "--list"), tags_before)
        self.tag("v1.2.3")
        result = subprocess.run(cmd, cwd=self.root, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        names = {
            "livingproof_scenario_parameters-1.2.3-py3-none-any.whl",
            "livingproof_scenario_parameters-1.2.3.tar.gz",
            "SHA256SUMS",
        }
        self.assertEqual({entry.name for entry in output.iterdir()}, names)
        sums = subprocess.run(["sha256sum", "--check", "--strict", "SHA256SUMS"],
                              cwd=output, capture_output=True, text=True)
        self.assertEqual(sums.returncode, 0, sums.stderr)
        self.assertEqual(self.git("status", "--porcelain", "--untracked-files=all"), "")

    def test_built_archives_bundle_robot_schemas_without_examples(self):
        import tarfile
        import zipfile

        self.tag("v1.2.3")
        output = self.root / "artifacts" / "release-assets"
        output.parent.mkdir()
        result = subprocess.run(
            [sys.executable, str(CHECK), "--release-assets", self.commit, self.commit,
             "1.2.3", "v1.2.3", str(output)],
            cwd=self.root, capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        expected = {
            path.name: path.read_bytes()
            for path in sorted((ROOT / "specs/robots").glob("*.schema.json"))
        }
        self.assertTrue(expected)
        wheel = output / "livingproof_scenario_parameters-1.2.3-py3-none-any.whl"
        with zipfile.ZipFile(wheel) as archive:
            names = [n for n in archive.namelist() if n.startswith("livingproof_scenario_parameters/robots/")]
            self.assertEqual(
                sorted(names),
                sorted(f"livingproof_scenario_parameters/robots/{name}" for name in expected),
            )
            for name, content in expected.items():
                self.assertEqual(archive.read(f"livingproof_scenario_parameters/robots/{name}"), content)
        sdist = output / "livingproof_scenario_parameters-1.2.3.tar.gz"
        with tarfile.open(sdist) as archive:
            prefix = "livingproof_scenario_parameters-1.2.3/livingproof_scenario_parameters/robots/"
            names = [n for n in archive.getnames() if n.startswith(prefix)]
            self.assertEqual(
                sorted(names),
                sorted(f"{prefix}{name}" for name in expected),
            )
            for name, content in expected.items():
                self.assertEqual(archive.extractfile(f"{prefix}{name}").read(), content)
        # Verify every relative $ref between bundled robot schemas resolves inside robots/.
        import json

        parsed = {name: json.loads(content) for name, content in expected.items()}

        def check_refs(node, source_name):
            if isinstance(node, dict):
                ref = node.get("$ref")
                if isinstance(ref, str) and not ref.startswith(("http://", "https://", "#")):
                    target_file, _, fragment = ref.partition("#")
                    self.assertIn(target_file, parsed, f"{source_name} references missing {target_file}")
                    if fragment.startswith("/$defs/"):
                        def_name = fragment.removeprefix("/$defs/")
                        self.assertIn(def_name, parsed[target_file].get("$defs", {}), f"{source_name} missing {ref}")
                for value in node.values():
                    check_refs(value, source_name)
            elif isinstance(node, list):
                for item in node:
                    check_refs(item, source_name)

        for name, doc in parsed.items():
            check_refs(doc, name)
        self.assertEqual(self.git("status", "--porcelain", "--untracked-files=all"), "")

    def test_missing_robot_schemas_fails(self):
        for path in (self.root / "specs/robots").glob("*.schema.json"):
            path.unlink()
        self.git("add", "-u")
        self.git("commit", "-qm", "drop robot schemas")
        head = self.git("rev-parse", "HEAD")
        self.tag("v1.2.3")
        result = self.check(head, "1.2.3", "v1.2.3", event_commit=head)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("missing specs/robots schema JSON files", result.stderr)
        self.assertEqual(self.git("status", "--porcelain", "--untracked-files=all"), "")

    def test_prepared_cleans_up_only_created_paths_on_partial_failure(self):
        import types
        from unittest import mock

        build_path = self.root / "python" / "livingproof_build.py"
        fake_setuptools = types.ModuleType("setuptools")
        fake_meta = types.ModuleType("setuptools.build_meta")
        for fn in (
            "build_sdist",
            "build_wheel",
            "get_requires_for_build_sdist",
            "get_requires_for_build_wheel",
            "prepare_metadata_for_build_wheel",
        ):
            setattr(fake_meta, fn, lambda *args, **kwargs: None)
        fake_setuptools.build_meta = fake_meta
        with mock.patch.dict(
            sys.modules,
            {"setuptools": fake_setuptools, "setuptools.build_meta": fake_meta},
        ):
            spec = importlib.util.spec_from_file_location("test_livingproof_build", build_path)
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
        pkg = self.root / "python" / "livingproof_scenario_parameters"
        scenarios = pkg / "scenarios"
        robots = pkg / "robots"
        license_path = self.root / "python" / "LICENSE"
        real_copyfile = shutil.copyfile

        # Existing scenarios directory is not deleted when creation fails.
        scenarios.mkdir()
        sentinel = scenarios / "keep.txt"
        sentinel.write_text("keep", encoding="utf-8")
        with self.assertRaises(FileExistsError):
            with module._prepared():
                pass
        self.assertTrue(sentinel.is_file())
        shutil.rmtree(scenarios)

        # Existing robots directory is preserved while newly staged scenarios are removed.
        robots.mkdir()
        robot_sentinel = robots / "keep.txt"
        robot_sentinel.write_text("keep", encoding="utf-8")
        with self.assertRaises(FileExistsError):
            with module._prepared():
                pass
        self.assertFalse(scenarios.exists())
        self.assertTrue(robot_sentinel.is_file())
        shutil.rmtree(robots)

        # Failure while copying robot schemas removes both staged directories.
        def fail_on_robot(src, dst):
            if Path(dst).parent == robots:
                raise OSError("disk full")
            return real_copyfile(src, dst)

        with mock.patch.object(module.shutil, "copyfile", side_effect=fail_on_robot):
            with self.assertRaisesRegex(OSError, "disk full"):
                with module._prepared():
                    pass
        self.assertFalse(scenarios.exists())
        self.assertFalse(robots.exists())
        self.assertFalse(license_path.exists())
        self.assertFalse((pkg / "_version.py").exists())

        # Partial write to LICENSE still removes the truncated file on failure.
        def partial_license(src, dst):
            if Path(dst) == license_path:
                Path(dst).write_text("partial", encoding="utf-8")
                raise OSError("license write failed")
            return real_copyfile(src, dst)

        with mock.patch.object(module.shutil, "copyfile", side_effect=partial_license):
            with self.assertRaisesRegex(OSError, "license write failed"):
                with module._prepared():
                    pass
        self.assertFalse(scenarios.exists())
        self.assertFalse(robots.exists())
        self.assertFalse(license_path.exists())
        self.assertFalse((pkg / "_version.py").exists())

        # Non-file *.schema.json directory cannot satisfy sdist check.
        scenarios.mkdir()
        (scenarios / "dummy.json").write_text("{}", encoding="utf-8")
        robots.mkdir()
        (robots / "fake.schema.json").mkdir()
        license_path.write_text("Apache-2.0", encoding="utf-8")
        versioning = module._versioning()
        with mock.patch.object(versioning, "in_git_checkout", return_value=False), mock.patch.object(module, "_versioning", return_value=versioning):
            with self.assertRaisesRegex(ValueError, "missing its robot schemas"):
                with module._prepared():
                    pass
        shutil.rmtree(scenarios)
        shutil.rmtree(robots)
        license_path.unlink()
        self.assertEqual(self.git("status", "--porcelain", "--untracked-files=all"), "")
