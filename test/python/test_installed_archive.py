# SPDX-License-Identifier: Apache-2.0
"""The release-archive check refuses a package that is not the installed archive (#139).

The archive checks run in the shared development image, which may bundle its own copy of Living
Proof packages. A check that only compared versions could pass on such a copy or on the source
tree, so the check also requires the imported module to live inside the environment that the
archive was installed into.
"""
import hashlib
import importlib.util
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PACKAGE = "livingproof_scenario_parameters"


def load_checker():
    spec = importlib.util.spec_from_file_location("installed_archive", ROOT / "tooling/installed_archive.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class InstalledArchiveTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.checker = load_checker()

    def refused(self, module, prefix):
        with self.assertRaisesRegex(SystemExit, "is not inside the environment"):
            self.checker.require_inside(str(module), str(prefix))

    def test_a_module_inside_the_fresh_environment_is_the_installed_archive(self):
        module = self.root / f"env/lib/python3.12/site-packages/{PACKAGE}/__init__.py"
        module.parent.mkdir(parents=True)
        module.touch()
        self.assertEqual(self.checker.require_inside(str(module), str(self.root / "env")), module.resolve())

    def test_the_source_checkout_cannot_stand_in_for_the_installed_archive(self):
        self.refused(ROOT / f"python/{PACKAGE}/__init__.py", self.root / "fresh")

    def test_a_copy_bundled_in_the_image_cannot_stand_in_for_the_archive(self):
        bundled = self.root / f"opt/venv/lib/python3.12/site-packages/{PACKAGE}"
        bundled.mkdir(parents=True)
        (bundled / "__init__.py").touch()
        self.refused(bundled / "__init__.py", self.root / "fresh")

    def test_a_link_out_of_the_environment_does_not_count_as_inside(self):
        outside = self.root / f"bundled/{PACKAGE}"
        outside.mkdir(parents=True)
        (outside / "__init__.py").touch()
        site = self.root / "env/lib/python3.12/site-packages"
        site.mkdir(parents=True)
        (site / PACKAGE).symlink_to(outside)
        self.refused(site / PACKAGE / "__init__.py", self.root / "env")

    def test_checks_installed_scenario_bytes_and_refuses_mismatches(self):
        catalog = self.root / "scenarios"
        path = catalog / "walk-hallway" / "description.json"
        path.parent.mkdir(parents=True)
        expected = {"walk-hallway/description.json": hashlib.sha256(b"{}").hexdigest()}
        with self.assertRaisesRegex(SystemExit, "missing=.*walk-hallway/description.json"):
            self.checker.require_catalog(catalog, expected)
        path.write_bytes(b"{}")
        self.checker.require_catalog(catalog, expected)
        path.write_bytes(b'{"changed":true}')
        with self.assertRaisesRegex(SystemExit, "changed=.*walk-hallway/description.json"):
            self.checker.require_catalog(catalog, expected)

    def test_checks_robot_schemas_and_rejects_nested_examples(self):
        robots = self.root / "robots"
        schema = robots / "robot-manifest.schema.json"
        schema.parent.mkdir(parents=True)
        payload = b"{}"
        schema.write_bytes(payload)
        expected = {"robot-manifest.schema.json": hashlib.sha256(payload).hexdigest()}
        self.checker.require_catalog(robots, expected, label="robot schemas")
        example = robots / "examples" / "sample.json"
        example.parent.mkdir()
        example.write_bytes(b"{}")
        with self.assertRaisesRegex(SystemExit, r"Installed robot schemas differs:.*unexpected=\['examples/sample\.json'\]"):
            self.checker.require_catalog(robots, expected, label="robot schemas")
        with self.assertRaisesRegex(SystemExit, "must be a JSON object"):
            self.checker.require_catalog(robots, ["robot-manifest.schema.json"], label="robot schemas")

    def test_rejects_extra_cli_arguments(self):
        import subprocess
        import sys

        script = (
            "import runpy, sys\n"
            f"sys.path.insert(0, {str(ROOT / 'python')!r})\n"
            f"sys.argv = [{str(ROOT / 'tooling/installed_archive.py')!r}, '{{}}', '{{}}', '{{}}']\n"
            "runpy.run_path(sys.argv[0], run_name='__main__')\n"
        )
        result = subprocess.run(
            [sys.executable, "-I", "-c", script],
            capture_output=True,
            text=True,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Usage:", result.stderr)


if __name__ == "__main__":
    unittest.main()
