<!-- SPDX-License-Identifier: Apache-2.0 -->
# Contributing

Use the released [shared contribution and release rules](https://github.com/Living-Proof-Labs/collaboration-guidelines/blob/v7.10.9/CONTRIBUTING.md),
[developer interface](https://github.com/Living-Proof-Labs/collaboration-guidelines/blob/v7.10.9/docs/developer-interface.md),
and [independent review procedure](https://github.com/Living-Proof-Labs/collaboration-guidelines/blob/v7.10.9/docs/independent-review.md).
[AGENTS.md](AGENTS.md) records this repository's explicit adoption and overrides.

## Catalog additions and override

Start with a [catalog issue](https://github.com/Living-Proof-Labs/robot-capability-specs/issues)
describing the requirement and observable acceptance criteria. Open a draft PR,
link the issue, and include test evidence. The engineering lead (Rivet) may merge
once required checks pass on the exact head revision and verification evidence
is recorded. A human approval is not a merge gate. Activating release
automation, including enabling publication credentials, still requires the
organization owner's approval.

Follow the [authoring guide](docs/authoring.md). Criteria changes that invalidate
previously valid consumers or evidence are breaking; meaning-preserving
clarifications are patches, and additive abilities are features. Preserve the
separate contract revisions and catalog bundle identity.

Run `task verify` on the Docker/Task host, or
`task -t Taskfile.runtime.yml verify` inside the prepared image. The manual's
Tasks reference is generated from those actual definitions. PRs have no release
token; catalog publication uses the shared workflow pinned independently in the
[release caller](https://github.com/Living-Proof-Labs/robot-capability-specs/blob/main/.github/workflows/release.yml).

Changes to user-run paths need a verification-agent comment before merge, tied
to the full candidate commit and reporting passed, failed, blocked and unrun
checks. Request Light verification for documentation and styling changes; see
the shared independent review procedure above.

Contribute only work you have the right to publish under
[Apache-2.0](LICENSE). Keep credentials, private datasets, proprietary SDKs and
robot adapters outside this catalog.

### Scenario Parameters on PyPI

Activation requires separate owner approval. The PyPI Trusted Publisher must
identify project `livingproof-scenario-parameters`, repository
`Living-Proof-Labs/robot-capability-specs`, workflow `publish-pypi.yml`, and
environment `pypi` restricted to protected `main`. Do not merge activation
before confirming that exact registration. The first eligible version comes
from a normal protected release after activation; never backfill old tags.

After the GitHub package release succeeds, an isolated job queues the same
repository's receiver. The receiver waits for that sender job, verifies the
original package and publication jobs in the exact attempt, and does not
depend on the separate Pages deployment. It verifies the existing immutable
wheel, source archive and checksums, and clean-installs both before PyPI sees
the same tested bytes. There is no separate manual upload or credential. If
publication fails, inspect the exact public PyPI files before recovery; never
rebuild or replace release bytes.
