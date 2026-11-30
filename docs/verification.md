<!-- SPDX-License-Identifier: Apache-2.0 -->
# Verify the catalog manual

## Initial inventory and gaps

Issue [#14](https://github.com/Living-Proof-Labs/robot-capability-specs/issues/14)
starts from Markdown contracts for revisions 1 and 2, four execution matrix
coordinates, and 13 explanatory Gherkin examples. Existing tests parse examples,
check selected document text, validate preview identity and guard the release
caller. They do not execute capability assessments. There is no universal schema,
CLI or runtime in this repository; no command or API reference is invented.

The initial gaps were no browsable manual, no authoring entry point, no manual
artifact or browser checks, and no development-container configuration. This
initial #14 change adopted the shared working baseline at
[its resolved commit](https://github.com/Living-Proof-Labs/collaboration-guidelines/commit/dd4b0391a9a66fa7944f6655aac57c67d3f8c002). At that time, the separately pinned
release workflow remained unchanged. That pin, and the workflow pins that
followed it, are recorded in
[ADR 0002](adr/0002-shared-release-workflow.md). No local `.agents/skills` exist.

## Bounded feature inventory

| Scenario identity | Observable expectation | Automated evidence |
| --- | --- | --- |
| `sources` | Markdown prose and Gherkin match authoritative files; exact revision and dirty state visible | manual JUnit |
| `links` | Every local page, asset and fragment resolves | manual JUnit |
| `navigation` | Desktop and mobile users reach versioned contracts | manual JUnit and screenshots |
| `search` | Searching for inhibition opens a matching contract | manual JUnit |
| `themes` | System preference and manual light/dark controls change readable surfaces | manual JUnit and screenshots |
| `version` | Version, source identity and canonical project path are explicit | manual JUnit |

The inventory covers the new manual, not all catalog behavior. Gherkin parsing
is reported separately in catalog JUnit. Runtime grades, physical robots,
external-link availability, non-Chromium browsers and live deployment remain
outside the offline automated claim. No line-coverage percentage is claimed.

## Reproduce and inspect

On a Linux host with Docker Compose and Task 3.54.0:

```sh
task setup
task verify
task preview
```

`task docs` builds only the manual; `task test:docs` builds and tests it.
The development container reuses the same Dockerfile. Inside it run
`task -t Taskfile.runtime.yml verify`; do not invoke the host wrapper.
Python 3.11 in the image supplies Zensical 0.0.73 and Playwright 1.64.1 from the
hash-locked requirements. Node dependencies retain their existing lock.

Sign in to GitHub, then download the manual artifact. An anonymous download
returns HTTP 401.

```sh
gh auth login
gh run download --repo Living-Proof-Labs/robot-capability-specs --name catalog-and-manual
```

The verify workflow publishes `catalog-and-manual` (retained for **14 days**).
That artifact contains `manual/html`, the test reports, and the screenshots.
A catalog release run publishes the same files under a name that adds the
run attempt, such as `catalog-and-manual-1`. `gh run download` extracts one
named artifact into the current directory. Serve `manual/html` with an
ordinary local HTTP server, for example:

```sh
python3 -m http.server 8000 --directory manual/html --bind 127.0.0.1
```

Open `http://127.0.0.1:8000/`. Search needs HTTP; opening files directly is not
supported. Read Documentation version, follow Revision 1 and Revision 2, open
an examples page and its original Gherkin download, search for `inhibition`,
open a result, and cycle themes at desktop and mobile widths. The automated
browser serves at `/robot-capability-specs/` to test the deployment base path.

CI retains catalog and manual JUnit, screenshots, source hashes and HTML after
failures when available. The Actions summary must show individual cases and
matching emitted/ingested counts; a report upload alone is not completion.
A failed test must retain its nonzero exit status. Independent review must repeat
these checks on the downloaded artifact and post evidence using the pinned
[review procedure](https://github.com/Living-Proof-Labs/collaboration-guidelines/blob/v7.10.9/docs/independent-review.md).

The [public manual](https://docs.livingprooflabs.com/robot-capability-specs/) is
published from a verified catalog release on main. See [deployment and live verification](../.github/PAGES.md)
for the deployed revision and evidence. The manual identifies its source revision;
it does not imply that every installed consumer uses that catalog version.

## Documentation ownership adoption

Issue [#16](https://github.com/Living-Proof-Labs/robot-capability-specs/issues/16)
adopts the guidelines release at
[its resolved commit](https://github.com/Living-Proof-Labs/collaboration-guidelines/commit/52a2f274576dab20e96ee1152b6c8d187cfbf377). Shared mechanics now link to their
released owner; catalog semantics, source paths, historical headings and the
maintainer-approval override stay here. The prepared #14 publication cleanup is
included rather than published as a second PR. That adoption left the release
workflow and executable example pins unchanged. Workflow pin history is in
[ADR 0002](adr/0002-shared-release-workflow.md).

The manual adds common root/source/help/license navigation and exact documentation
identity on every page. Catalog releases remain a separate link, not a badge
implying the documentation matches the latest release. Task descriptions and
summaries are generated using Task 3.54.0 from reviewed host/prepared Taskfiles;
source hashes and a freshness check guard that reference. No CLI, API, measured
coverage, private security route or runtime scenarios are invented. Existing
Gherkin pages remain explanatory and parser-tested.

Additional checks preserve historical headings, compare generated Task summaries
with native output, and exercise nested navigation with keyboard input and deep
link reload. Root/manual links are current reading destinations; shared guidance
and executable dependencies remain pinned to explicit releases.


## Shared documentation brand

Issue [#44](https://github.com/Living-Proof-Labs/robot-capability-specs/issues/44)
adopts the released guidelines and docs brand at v7.10.9
([resolved commit](https://github.com/Living-Proof-Labs/collaboration-guidelines/commit/c5fa9d9794d0ebd289f51b247fe7872de0db9c27)). The root
`docs-brand.lock.json` records the tag, resolved commit, source path and SHA-256.
The build downloads that immutable source, rejects checksum mismatches, and
stages it as `assets/brand.css`; no editable stylesheet copy is maintained here.
Rendered-page and browser checks guard shared colours and fonts, including
light/dark modes. The shared stylesheet loads fonts from Google Fonts; fallback
fonts remain available when that service is unavailable.

The [release caller](https://github.com/Living-Proof-Labs/robot-capability-specs/blob/main/.github/workflows/release.yml)
records the independently pinned shared workflow. Main is release-first: on a push,
an unversioned catalog and manual verify and an unversioned Python package build gate
`release`, which tags `main` first; no version forecast runs before it. Only when that
push published `v<version>` at the exact commit does `manual-release` build and seal
the manual from the release's version and commit, and `deploy-manual` publish it.
The workflow_dispatch replay rebuilds an existing published tag. See
[ADR 0002](adr/0002-shared-release-workflow.md) for adoption history. The adopted guidance and brand
remain at v7.10.9. Historical adoption notes above describe their original revisions.
The shared Renovate brand-lock updater is maintained in collaboration-guidelines,
not implemented here.

## Remaining adoption work

The 2026-11-18 audit of [main at that commit](https://github.com/Living-Proof-Labs/robot-capability-specs/commit/814764b1bbf8f17a33b248e56fef8381bbd05648)
confirmed the v7.10.9 guidance, verification-agent comment requirement and brand
lock are present. Issue #14 is closed as completed. The Pages API reports
`https_enforced: true`. Live `build.json` identifies that same clean revision,
and the landing page loads `assets/brand.css` with the custom palette. These
read-only observations do not replace live browser verification of a new deployment.

- [Tooling publication and consumption #78](https://github.com/Living-Proof-Labs/robot-capability-specs/issues/78):
  CI and the devcontainer still build the catalog Dockerfile locally. This is the
  temporary fallback pending a published multi-architecture image and verified
  index digest. Coordinate with
  [guidelines #47](https://github.com/Living-Proof-Labs/collaboration-guidelines/issues/47)
  and [PR #109](https://github.com/Living-Proof-Labs/collaboration-guidelines/pull/109).
  The guidelines image is not automatically a replacement for this catalog's
  Node, Python and browser tooling.
- [Weekly user-run drift #79](https://github.com/Living-Proof-Labs/robot-capability-specs/issues/79):
  the released [independent review procedure](https://github.com/Living-Proof-Labs/collaboration-guidelines/blob/v7.10.9/docs/independent-review.md#verification-of-user-run-paths)
  assigns weekly quickstart/install checks to the verification agent. Rivet
  coordinates the Vera handoff and execution mechanism. No released shared drift
  workflow was found at the pinned brand release v7.10.9 or in the shared
  workflow release pinned in the
  [release caller](https://github.com/Living-Proof-Labs/robot-capability-specs/blob/main/.github/workflows/release.yml)
  and the [verify workflow](https://github.com/Living-Proof-Labs/robot-capability-specs/blob/main/.github/workflows/verify.yml).
  Ordinary CI is not evidence that this weekly exercise runs. Each failure or
  blocked step belongs in its affected repository with the `drift` label.
- [Required checks coordination .github#98](https://github.com/Living-Proof-Labs/.github/issues/98):
  the live main rules returned on 2026-11-18 include pull requests and a merge
  queue without a `required_status_checks` rule. This matches the intentionally
  queue-only enrollment in the [organization policy](https://github.com/Living-Proof-Labs/.github/blob/6bd97df5c46103ce6af85ea2d2a8ccc9d6487b20/config/github/repository-policy.json):
  the catalog appears in `merge_queue_by_repository`, but not in
  `required_checks_by_repository`. A passing settings audit establishes conformity
  to that declared policy, not catalog test gating. Selecting and enrolling a
  catalog verification gate is future explicitly reviewed policy work with the
  organization policy owner, followed by the required approval before applying
  settings. Issue #98 is closed; that state does not establish test enforcement.

Before calling this migration live, the engineering lead may merge the verified
revision once required checks pass and verification evidence is recorded. Live
Pages publication remains a separately authorized step. After a successful
main-only Pages build and deployment, check live `build.json` for that clean
source and brand lock. Repeat the landing,
contract links, search, desktop/mobile and light/dark checks on the live URL.
A local build or draft PR does not establish deployment.
