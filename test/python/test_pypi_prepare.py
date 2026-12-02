# SPDX-License-Identifier: Apache-2.0
"""Exercise the receiver CLI with a real local Git tag and benign fake GitHub responses."""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[2] / "tooling" / "prepare-pypi.py"
REPO = "Living-Proof-Labs/robot-capability-specs"
TAG = "v3.2.1"
WORKFLOW = ".github/workflows/release.yml"


class PyPIPrepareTest(unittest.TestCase):
    def setUp(self):
        workspace = tempfile.TemporaryDirectory(prefix="specs-pypi-test-")
        self.addCleanup(workspace.cleanup)
        self.root = Path(workspace.name)
        self.source = self.root / "checkout"
        self.source.mkdir()
        self.git("init", "-q")
        self.git("config", "user.name", "Fixture")
        self.git("config", "user.email", "fixture@example.invalid")
        (self.source / WORKFLOW).parent.mkdir(parents=True)
        (self.source / WORKFLOW).write_text("jobs:\n  queue-pypi:\n")
        (self.source / ".github/workflows/publish-pypi.yml").write_text("fixture\n")
        self.git("add", ".")
        self.git("commit", "-qm", "fixture")
        self.sha = self.git("rev-parse", "HEAD")
        self.git("tag", TAG)
        self.files = self.root / "files"
        self.files.mkdir()
        self.wheel = "livingproof_scenario_parameters-3.2.1-py3-none-any.whl"
        self.sdist = "livingproof_scenario_parameters-3.2.1.tar.gz"
        self.assets = {}
        for name in (self.wheel, self.sdist):
            self.asset(name, name.encode())
        self.manifest = "".join(f"{self.assets[n]['digest'][7:]}  {n}\n" for n in (self.wheel, self.sdist))
        self.asset("SHA256SUMS", self.manifest.encode())
        self.run_record = dict(
            event="push", path=WORKFLOW, id=101, run_attempt=2, head_branch="main",
            head_sha=self.sha, head_repository={"id": 7, "full_name": REPO},
            status="completed", conclusion="success",
        )
        self.jobs = [
            dict(name=name, run_id=101, run_attempt=2, head_sha=self.sha,
                 status="completed", conclusion="success")
            for name in ("package-parity", "package-release", "publish-release", "queue-pypi")
        ]
        self.jobs[2]["steps"] = [dict(
            name="Publish verified distributions and verify anonymous downloads",
            status="completed", conclusion="success",
            started_at="2026-12-02T00:00:00Z", completed_at="2026-12-02T00:01:00Z",
        )]
        self.release = dict(
            tag_name=TAG, immutable=True, draft=False, prerelease=False,
            published_at="2026-12-02T00:00:30Z",
        )
        bin_dir = self.root / "bin"
        bin_dir.mkdir()
        gh = bin_dir / "gh"
        gh.write_text(f"#!{sys.executable}\n" + """\
import json, os, shutil, sys
from pathlib import Path
args = sys.argv[1:]
record = json.loads(Path(os.environ["FIXTURE"]).read_text())
if args[0] == "api":
    print(json.dumps(record[args[1]]))
elif args[:2] == ["release", "download"]:
    assert args[2] == os.environ["RELEASE_TAG"]
    assert args[args.index("--repo") + 1] == os.environ["GITHUB_REPOSITORY"]
    destination = Path(args[args.index("--dir") + 1])
    for i, value in enumerate(args):
        if value == "--pattern":
            shutil.copyfile(Path(os.environ["ASSETS"], args[i + 1]), destination / args[i + 1])
else:
    raise SystemExit("Unexpected or non-read-only command")
""")
        gh.chmod(0o755)
        self.env = {**os.environ, "PATH": f"{bin_dir}{os.pathsep}{os.environ['PATH']}",
                    "GITHUB_REPOSITORY": REPO, "GITHUB_REPOSITORY_ID": "7",
                    "RELEASE_TAG": TAG, "SOURCE_SHA": self.sha, "RELEASE_RUN_ID": "101",
                    "GITHUB_OUTPUT": str(self.root / "summary"),
                    "FIXTURE": str(self.root / "fixture.json"), "ASSETS": str(self.files)}

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.source, text=True).strip()

    def asset(self, name, data):
        (self.files / name).write_bytes(data)
        self.assets[name] = {"name": name, "state": "uploaded", "size": len(data),
                             "digest": "sha256:" + hashlib.sha256(data).hexdigest()}

    def invoke(self):
        uri = f"repos/{REPO}"
        Path(self.env["FIXTURE"]).write_text(json.dumps({
            f"{uri}/actions/runs/101": self.run_record,
            f"{uri}/actions/runs/101/attempts/2/jobs?per_page=100":
                {"total_count": len(self.jobs), "jobs": self.jobs},
            f"{uri}/releases/tags/{TAG}": {**self.release, "assets": list(self.assets.values())},
        }))
        return subprocess.run(
            [sys.executable, SCRIPT, "--scratch", self.root / "download", "--output", self.root / "out"],
            cwd=self.source, env=self.env, capture_output=True, text=True, timeout=12,
        )

    def refused(self, message):
        result = self.invoke()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(message, result.stderr)
        self.assertFalse((self.root / "out").exists())
        self.assertFalse((self.root / "summary").exists())

    def test_exact_terminal_producer_stages_only_original_files(self):
        result = self.invoke()
        self.assertEqual(result.returncode, 0, result.stderr)
        staged = self.root / "out"
        self.assertEqual(sorted(x.name for x in staged.iterdir()), sorted([self.wheel, self.sdist]))
        for file in staged.iterdir():
            self.assertEqual(file.read_bytes(), (self.files / file.name).read_bytes())
        self.assertEqual((self.root / "summary").read_text(), f"checksums<<PACKAGE_HASHES\n{self.manifest}PACKAGE_HASHES\n")

    def test_independent_pages_failure_does_not_block_verified_python_release(self):
        self.run_record["conclusion"] = "failure"
        self.jobs.append(dict(name="deploy-manual / deploy", status="completed", conclusion="failure"))
        result = self.invoke()
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_failed_sender_cannot_authenticate(self):
        self.jobs[3]["conclusion"] = "failure"
        self.refused("evidence for queue-pypi")

    def test_manual_replay_cannot_authenticate(self):
        self.run_record["event"] = "workflow_dispatch"
        self.refused("same-repository Catalog release push")

    def test_cross_attempt_publisher_cannot_authenticate(self):
        self.jobs[2]["run_attempt"] = 1
        self.refused("evidence for publish-release")

    def test_older_publication_with_matching_tag_cannot_authenticate(self):
        self.release["published_at"] = "2026-12-01T23:59:59Z"
        self.refused("during that exact successful step")

    def test_byte_tampering_cannot_stage(self):
        (self.files / self.wheel).write_bytes(b"changed")
        self.refused("Release asset digest differs")

    def test_old_source_without_enrollment_cannot_authenticate(self):
        (self.source / WORKFLOW).write_text("jobs: {}\n")
        self.git("commit", "-qam", "unenrolled source")
        self.sha = self.git("rev-parse", "HEAD")
        self.git("tag", "-f", TAG)
        self.env["SOURCE_SHA"] = self.sha
        self.refused("predates automatic PyPI enrollment")
