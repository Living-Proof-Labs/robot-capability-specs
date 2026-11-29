# Robot capability specifications

**[Start here: documentation](https://docs.livingprooflabs.com/robot-capability-specs/)**

An open Living Proof Labs catalog of granular robot abilities, operating conditions,
and acceptance criteria, independent of any robot implementation.

The catalog provides versioned, document-only capability contracts and Gherkin
scenarios. Start with the [pause and verifier reference contracts](specs/v1/README.md)
and their [five fixture scenarios](specs/v1/reference.feature). There is no universal
schema or robot adapter here; runtime implementations belong in separate repositories.
See the [scope](specs/README.md) and [roadmap issue drafts](docs/issues/roadmap.md).

The [world contract](specs/worlds/README.md) defines versioned world selection
and conformance evidence independently of geometry and consumers. The
[open hallway world](specs/worlds/hallways.md) defines one door-free hallway
with named places and a MuJoCo/Gazebo matrix. This catalog contains their specifications
and parser checks, not world assets or engine execution.

To execute the thin reference demo, follow capability-verifier's own
[Quickstart](https://github.com/Living-Proof-Labs/capability-verifier#quickstart).
With Git, Docker Compose v2 and Task 3.54.0 installed, and Docker running, resolve
the verifier's latest release tag, then clone that tag:

```sh
tag=$(git ls-remote --tags --refs --sort=-v:refname \
  https://github.com/Living-Proof-Labs/capability-verifier.git 'v*' \
  | awk 'NR==1 { sub(/^.*\//, "", $2); print $2 }')
git clone --branch "$tag" https://github.com/Living-Proof-Labs/capability-verifier.git
cd capability-verifier
task demo
```

capability-verifier publishes a release only after its own CI run passes `task demo`
at that commit, so this path is one its CI has run. The verifier pins the catalog release
it consumes in its `specs.lock.json`, with commit and content-hash verification; it does
not automatically consume newer catalog releases. Its
[latest release](https://github.com/Living-Proof-Labs/capability-verifier/releases/latest)
attaches that run's verified reports.
Passing expectation tests include correctly detected FAIL and INSUFFICIENT_EVIDENCE
fixture grades; they are not robot safety certification. The catalog's capability checks cover
document formatting and Gherkin parsing, not runtime robot behavior.

Read the [authoring guide](docs/authoring.md) and [manual preview instructions](docs/verification.md).
The published manual follows the current main branch; its Documentation version
page identifies the exact source revision.

## Collaboration and mirrors

Shared collaboration and engineering procedures belong to
[collaboration-guidelines v7.10.9](https://github.com/Living-Proof-Labs/collaboration-guidelines/blob/v7.10.9/docs/collaboration.md).
[AGENTS.md](AGENTS.md) adopts that baseline; [CONTRIBUTING.md](CONTRIBUTING.md)
retains this catalog's additions and maintainer-approval override.

The public anonymous [GitLab pull mirror](https://gitlab.com/living-proof-labs/robot-capability-specs)
had full canonical ref parity verified on **2026-10-24**. Its downstream-only
`provider/gitlab-ci` and `provider/gitlab-ci-pilot` branches start from canonical
source bases and contain no CI implementation commits. GitLab-hosted CI and release
execution remain unverified, with an account identity gate unresolved. Git mirroring
does not copy hosted release objects. This dated observation does not establish
ongoing synchronization or end-to-end GitLab support; see the
[GitHub support issue](https://github.com/Living-Proof-Labs/collaboration-guidelines/issues/6).

## Development

Install [Task](https://taskfile.dev/docs/installation), Git, and Docker with
Compose. The tooling image supplies Node.js 24 and locked dependencies; host
project runtimes are not required. CI installs Task 3.54.0. Then run:

```sh
task verify
task preview
```

Individual commands are `task setup` (build tooling), `task check` (syntax
and whitespace), and `task test` (tests). `task verify` builds and runs checks
and tests. Inside the prepared image use `task -t Taskfile.runtime.yml verify`.
See the released [developer interface](https://github.com/Living-Proof-Labs/collaboration-guidelines/blob/v7.10.9/docs/developer-interface.md)
for shared tooling conventions. The manual generates its Tasks reference from
this repository's actual host and prepared-environment Taskfiles.

`artifacts/preview.json` identifies the exact checked-out commit. It is not a stable
release or a prediction of the next release version. Tooling is private to this
repository; no npm package is published.

## Scenario parameters for Python

`livingproof_scenario_parameters` is the Python reference for a scenario
parameter file and for route distance and exit crossing. It matches
`tooling/scenario-parameters.mjs` and the route measures in
`tooling/world-layout.mjs`. The package uses only the Python standard library
and requires Python 3.10 or newer. Install a released tag. Do not install from
a branch. Resolve the latest release tag, then install that tag:

```sh
tag=$(git ls-remote --tags --refs --sort=-v:refname \
  https://github.com/Living-Proof-Labs/robot-capability-specs.git 'v*' \
  | awk 'NR==1 { sub(/^.*\//, "", $2); print $2 }')
pip install "git+https://github.com/Living-Proof-Labs/robot-capability-specs@${tag}#subdirectory=python"
```

To pin a specific version, choose a tag on the
[Releases page](https://github.com/Living-Proof-Labs/robot-capability-specs/releases).
The built package version is that tag without the leading `v`. A pull request,
a local checkout, or any other tree that is not exactly one release tag
installs a development version such as `0.0.0.dev0+g<commit>`. That
development version is not a stable release.

## Releases

Shared [release policy](https://github.com/Living-Proof-Labs/collaboration-guidelines/blob/v7.10.9/CONTRIBUTING.md#release-from-main)
remains canonical. The shared release implementation is independently pinned in
the [release caller](https://github.com/Living-Proof-Labs/robot-capability-specs/blob/main/.github/workflows/release.yml);
see [ADR 0002](docs/adr/0002-shared-release-workflow.md) for adoption history.

Catalog tags version the complete bundle; capability revisions identify individual
contracts. Criteria changes that invalidate previously valid evidence or consumers
are breaking; additive abilities are features and meaning-preserving clarifications
are patches. Parsed Gherkin is not runtime execution evidence. Documentation
commit identity is separate from both catalog tags and contract revisions.

See [ADR 0001](docs/adr/0001-catalog-releases.md). Publishing is enabled on `main` after passing tests. Set repository variable
`RELEASES_ENABLED=false` to pause it; unset or `true` enables publishing. CI-only run
versions/downstream outputs remain a separate follow-up.

## Licensing

Original specification content under `specs/`, original tooling, and project
documentation are [Apache-2.0](LICENSE). Dependency texts retain their own terms.

## Execution compatibility matrix

See the [four released execution examples](specs/matrix/README.md) for the
500 ms and 250 ms contracts crossed with two released fixture executors. Execution
incompatibility is distinct from a capability failure or insufficient evidence.
The Gherkin here is parser-tested; runtime tests belong in capability-verifier.

The tooling now runs in Docker: use `task verify` and `task preview` on the host,
or `task -t Taskfile.runtime.yml verify` inside the prepared image. Host Node/npm
are no longer required. The image installs locked dependencies and Task 3.54.0.
`artifacts/tests.xml` retains individual expectation checks. When an existing
provider requires its CA bundle, `HOST_BUILD_CA_FILE` passes that existing file
as a temporary build secret without changing host trust or disabling TLS.
