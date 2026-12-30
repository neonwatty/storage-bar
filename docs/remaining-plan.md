# StorageBar delivery plan

**Outcome.** Quick Review shows what can be cleaned, lets the owner approve a specific batch, and keeps a durable receipt. The daily scan and Scan Now feed the same planner. App and CLI callers use the same policy and verification.

**Current checkpoint** [Engineering through 12d](#storage-release-acceptance) has reached isolated verification. Live trials and release remain open.

**Earlier baseline** Phases 1–4 and [PRs #6–8](#phase-5--enable-real-cache-cleanup) merged. [PR #9](https://github.com/neonwatty/storage-bar/pull/9) passed independent review and [macOS quality](https://github.com/neonwatty/storage-bar/actions/runs/52401072100) at `a585832` and merged at `39d96c0`. [PR #10](https://github.com/neonwatty/storage-bar/pull/10) merged the longer plan at `3c32f6f`. The pilot rehearsal used disposable projects. The ordinary app and morning job remain report-only. [5C.3](#5c3--pilot-one-real-cache) records the remaining live work.

[Local QA](#local-qa-preparation) · [Engineering run](#authorized-engineering-run) · [Mac-first roadmap](roadmap.md) · [Approval gates](#when-the-run-can-continue) · [PR receipts](#checklist-for-every-pr) · [Approved UX](fixture-ux-plan.md)

## Longer autonomous runs

**Proposed order** Finish storage on the Mac first. Keep the existing phase IDs for earlier PRs and receipts. Prepare the migration alongside storage, then bring the running Swift service and Mac features into this repo. No storage release depends on a phone, a new organization or a live server.

| Run | PRs and checks in order | Finish line |
| --- | --- | --- |
| 1 · Pilot | [5C.3](#5c3--pilot-one-real-cache) after [#9](https://github.com/neonwatty/storage-bar/pull/9) | One real Next.js removal verified. A hold preserves the item and leaves this gate open. |
| 2 · Everyday cleanup | [5D–5G](#5d--approve-each-batch-once) | Two independently approved batches, dependencies, History and read-only CLI status work on fixtures. |
| 3 · Git and Docker | [6–9](#phase-6--add-linked-worktree-cleanup) | Each type has an independently verified action, failure tests and a scoped live trial before enablement. Start [image history](#phase-8--prove-docker-image-eligibility) early so observations can accumulate. |
| 4 · Controls and release | [10–12](#phase-10--edit-cleanup-rules-in-settings) and [release acceptance](#storage-release-acceptance) | Rules, one daily trigger, manual scans, CLI proposals and approved actions agree across the app, worker and receipts. Verify the release on two Macs. |
| 5 · Bonsai Mac | [B0–B5](#milestone-b--bring-bonsai-to-the-mac) | One menu shows storage and scheduled work. The standalone Swift service passes compatibility checks. Start B0 during earlier runs. |
| 6 · Service and phone | [B6–B7](#b6--prove-compatibility-and-switch-the-server), then [D](#milestone-d--connect-the-experiences) | Existing iPhone workflows survive the service handoff and repo split. Add read-only storage health to the phone. |

**One decision can cover several PRs.** Agree on the run numbers, repositories, test machines and whether the run can publish and merge reviewed PRs. For an authorized merge, require independent review and green required checks on the exact revision, verify the resulting base and continue to the next slice. Without merge authority, leave reviewed PRs open. Keep the [checklist and receipt](#checklist-for-every-pr) current for each PR. A proposed run grants no authority by itself.

**While a decision is pending** Continue independent code, fixture and recovery work within scope. For example, a missing real cache need not block fixture work in Run 2, and short image history need not block Settings. Keep dependent live actions disabled. Do not substitute a different target, weaken a threshold, invent observations or mark a blocked trial complete.

**Decisions that need the owner** Use the [approval gates](#when-the-run-can-continue) for installation and exact live batches. Also separate changes to live settings, schedules, signing, repository ownership, package publication, production routing and retirement of old components. At each pause, give the owner the decision, verified result, expected effect and way back. Keep sensitive evidence private.

### Current run and next decisions

The [everyday rehearsal](testing.md#everyday-cache-rehearsal) covers two independent approvals, History, changed targets and agent reads. The [dependency rehearsal](testing.md#dependency-rehearsal) covers a verified offline npm installation. Ordinary registry installs remain held. The installed app and morning job still run report-only. An agent can read the [routine snapshot](scanner.md#read-routine-status) without starting a scan or gaining approval.

| Run 2 receipt | Reviewed PR | Integrated local checks |
| --- | --- | --- |
| 5D · Separate approvals | [#11](https://github.com/neonwatty/storage-bar/pull/11) | 96 scanner and 92 Swift tests |
| 5E · Everyday Review | [#14](https://github.com/neonwatty/storage-bar/pull/14) | 101 scanner and 106 Swift tests |
| 5F · Dependency proof | [#15](https://github.com/neonwatty/storage-bar/pull/15) | 130 scanner and 106 Swift tests |
| 5F · Dependency selection | [#16](https://github.com/neonwatty/storage-bar/pull/16) | 134 scanner and 108 Swift tests |
| 5G · Read-only status | [#17](https://github.com/neonwatty/storage-bar/pull/17) | 142 scanner and 112 Swift tests |

The phase notes below distinguish isolated implementation tests from the integrated checks above. Each PR records independent review and the required macOS result on its published revision. The early [Bonsai comparison](https://github.com/neonwatty/storage-bar/pull/12) and [image replays](https://github.com/neonwatty/storage-bar/pull/13) leave migration and image eligibility open.

**Live gate** Complete the [isolated rehearsal and rollback](#5c3--pilot-one-real-cache) before any approved installation or preview. Keep exact real targets separate. A missing candidate or unverified attempt cannot turn into an automatic retry.

**Next engineering scope** See the [delivery order](#delivery-order-and-checkpoints). Start with the linked-worktree proof in [Phase 6](#phase-6--add-linked-worktree-cleanup). Verify the Docker image observation chain before trusting a carried start date. Keep the migration at [source comparison](#b0--check-the-migration-inputs) until the supported phone builds and rollback owners are confirmed.

## UX baseline

- **Menu bar.** Show available space and the last scan or current status. The dot means a fresh, complete scan has at least one eligible cleanup opportunity. **Scan Now** and the morning scan refresh the same review workflow.
- **Review.** Lead with Ready and Held. Start with all Ready items included. Keep individual rows and hold reasons one click away. **Skip**, **Include**, **Include All**, and **Caches Only** edit the batch without adding checkboxes to the overview. A whole worktree covers its contained caches once.
- **Cleanup.** The displayed **Clean N items** button is the owner's one approval of that exact selection. Show progress, then a receipt in **History** with an outcome per item. Keep estimated size separate from observed free space.
- **Settings.** Put built-in idle thresholds, protections, and the daily scan time in one place. Show when rules need a rescan and when the next scan is due.
- **Agents.** Offer scan, review, and receipt lookup through the CLI. Cleanup uses the same exact-batch approval and verification as the app.

Keep **Sample Data** available for the walkthrough and regression checks. Simulated actions stay in the sample session. A live report can show eligible candidates for inspection. Only items with enabled adapters on a usable report can enter an approved batch. Stale or incomplete scans keep the last complete report available for inspection and offer a way to refresh it.

## Idle-time policy

The scanner owns the idle calculation. Measure elapsed time from validated source timestamps at the scan or recheck instant. A day is 24 elapsed hours. Reaching the exact minimum satisfies the age rule. Missing, invalid, future, or incomplete timing evidence holds the item. Other safety rules still apply.

| Resource | Current effective minimum | Clock starts from |
| --- | --- | --- |
| Generated caches and dependencies | 7 days for known completed or failed automation. 14 days for human or unattributed activity. | Latest observed checkout activity, including file, Git, build, and known chat or job timestamps. Current use can hold the checkout independently of age. |
| Linked worktrees | 7 days on the installed pilot. The scanner's unconfigured default is 30 days. | Latest observed worktree activity from the same evidence. A contained cache that is held can still hold the whole worktree. |
| Stopped Docker containers | 7 days. | The current container's most recent Docker `State.FinishedAt` on the same engine. Restarting and stopping again starts a new interval. |
| Docker images | 30 days for read-only review. | First observation in an uninterrupted run of same-engine observations with zero container references. A stopped container still references its image. A missing or broken history, a new reference, or an engine change restarts the evidence window. |

**Audit receipt.** The scanner modules used by both installed entry points matched a rebuild at `21b5163`. Both entry points apply the same machine override. The latest manual and dated reports both show seven days for worktrees. An older dated report shows why a report must retain the effective policy in force at its scan. The audit ran 28 passing maintenance fixture tests from that revision. A targeted test against the installed module reproduced one gap. Docker sub-millisecond stop timestamps are truncated, so a container stopped one nanosecond inside the limit can qualify early. Phase 7 must fix and retest that boundary before enabling live container removal. The existing interactive cache apply command also reloads the base config while the scans use the machine-adjusted config. Phase 5 must verify that the app uses one effective policy through scan and recheck. Phase 3 replaces the preset ages with synthetic activity timestamps and uses 30 days of unreferenced image history.

For each adapter, test immediately below, exactly at, and immediately above the minimum with a fixed clock. Cover changed or missing activity and actual source precision. Use the same effective thresholds and source semantics in Scan Now, the daily scan, approval, and final recheck. Display elapsed age and next eligibility from scanner data when supported. For images, describe the age as observed unreferenced time.

## Autonomous run

### Authorized engineering run

**Engineering closeout.** See the [isolated verification results and open decisions](#storage-release-acceptance). Baseline [#17](https://github.com/neonwatty/storage-bar/pull/17) at `5f4332b`. The previous run closed 5D–5G on fixtures. Scope recorded in the private [handoff checklist](../.agents/skills/autonomous-work/handoff-checklist.md). Live trials and rollout remain pending.

**One approval covers the full PR lifecycle** in `neonwatty/storage-bar` targeting `main`. It covers the opening plan PR, engineering and isolated verification for 5C.3a, 6–12 and release acceptance, necessary in-scope fixes, and a closing evidence PR. Create branches, commit, push, open and update PRs, run PR Review Toolkit, address findings, monitor and repair CI, refresh branches, merge verified green PRs and verify the result. Continue across the whole list without asking again per PR. Split a large change into smaller reviewed PRs with the same limits.

**Test scope** Use the existing login on each Mac. No separate account is needed. The run covers ad hoc signing, installation, registration and rollback of test copies at verified test destinations. Keep everyday installations and jobs untouched. Only create, change or remove resources owned by the test run. Check the actual destinations and worker before writing. If an existing resource conflicts, preserve it and pause only the affected test. Do not create accounts or grant new permissions.

**Docker tests** Use only the Air's already-running, verified OrbStack engine. [Pull a pinned public image and create disposable containers](#7-preparation--create-docker-test-resources). Starts and restarts apply only to those containers. [Use the Mac app to clean up the containers and then the image](#9c--clean-up-a-pulled-image-and-its-containers-in-the-app). Never start, restart or stop OrbStack or Docker Desktop, switch contexts, change shared settings, migrate data or prune. If the engine is unavailable, pause engine tests and continue independent work.

**Separate decisions** Keep live installation, registration, preview, scanner deployment, policy, schedule, production signing and rollout at the [approval gates](#when-the-run-can-continue). Every real batch still needs an exact owner decision. No unattended cleanup, repository transfer, service migration or iOS work is included.

### Delivery order and checkpoints

- [x] **Opening plan PR** Publish this checklist under the approved scope. Validate links, scope, dependencies and recovery points. Complete the full PR cycle below before feature merges.
- [x] **Start together** Prepare [5C.3a](#5c3--pilot-one-real-cache), develop [6a](#phase-6--add-linked-worktree-cleanup), prepare [Docker fixtures](#7-preparation--create-docker-test-resources) and replay [8a](#phase-8--prove-docker-image-eligibility). Use independent branches. A pending real cache cannot block fixture work.
- [x] **Run 3** Land each scanner proof before its app integration. Verify the [Docker test build](#7-integration--connect-the-test-app-to-orbstack) before 7b and require 8a evidence before 9a. Finish with the [9c app walkthrough](#9c--clean-up-a-pulled-image-and-its-containers-in-the-app). Keep live controls disabled while the relevant trial is pending.
- [x] **Run 4** Begin policy, scheduler and CLI fixture work as their contracts settle. Refresh shared approval tests as adapters land. Test Settings while image history accumulates. Use replayed evidence only for fixture tests. Verify the [routine Release package](#12d--package-the-routine-worker-for-release) before release acceptance.
- [x] **Closeout** Verify one integrated candidate on both Macs where authorized. Publish [release evidence](#storage-release-acceptance) and remaining decisions even if a live gate is open. Stop before rollout and Bonsai migration.

Use the numbered PRs below as the initial split. For an optional change, record the existing implementation, the passing proof and why a separate PR is unnecessary. Track each additional fix or split under its parent phase. Serialize merges against current `main`.

**Opening receipt** [#18](https://github.com/neonwatty/storage-bar/pull/18) merged as `f63df30`. The landed tree matches the reviewed revision. [PR checks](https://github.com/neonwatty/storage-bar/actions/runs/52511803959) and [main](https://github.com/neonwatty/storage-bar/actions/runs/52512595085) passed. Independent correctness, tests and documentation review found no blocking issues. Local checks passed 142 scanner and 112 Swift tests with no skips. The PR records the native review limitation and fallback.

### Start or resume

The [previous run](#current-run-and-next-decisions) completed its preflight and PR checks through [#17](https://github.com/neonwatty/storage-bar/pull/17). The private record for this scope includes the following checks.

- [x] Record decision reference, date, permitted actions, machines, limits, stopping point and previous working build privately. Check for partially completed operations and spent approvals before any retry.
- [x] Confirm repo root, clean isolated branch, remote, current base, available tools, review access, branch protection and CI triggers. Do not build over the running app. Preserve unrelated work.
- [x] Confirm the designated MacBook Air, authenticated transfer and pinned runtime. Serialize tests that share the Air's desktop, installation paths or engine. Before GUI tests verify control by opening and dismissing a harmless remote menu. Confirm the foreground window before each approval. Stop input on a focus change. Check the last receipt against Git, CI, build identity and relevant external state. Refresh invalidated proof. Record any missing dependency with its owner and continue only independent work.

### Checklist for every PR

Copy this checklist and the receipt into each PR, including plan, fix and closeout PRs. Link its phase here. Use `Pending`, `In progress`, `Blocked` or `Done` separately for engineering, isolated verification and live acceptance. Keep a blocked trial open after a code merge.

- [ ] **Define** Choose one deliverable. Record the predecessor, current base SHA, recovery point, files in scope, expected success, strongest failure and observable definition of done. Assign each phase check to a PR or a separately gated trial.
- [ ] **Build** Implement with isolated fixtures. Run focused tests, `make scanner-check` for scanner changes and `make check` with the pinned tools. Record counts, failures and skips for scanner and Swift tests, strict lint, Release and Periphery. Exercise the affected Release workflow where applicable.
- [ ] **Publish** Inspect the full diff and `git diff --check` for unrelated work, generated files and private material. Commit, push and open a draft PR to `main`. Read back the PR URL, base and head. Link the checklist and sanitized local evidence.
- [ ] **Review** Run PR Review Toolkit’s `review-pull-request` on the exact PR. Resolve the base and merge-base. Run `codex review --base origin/main` after refreshing the base. Use independent read-only correctness and tests reviewers, plus error handling, contracts and documentation reviewers where relevant. Send each distinct candidate to a fresh independent validator. Resolve confirmed defects and document any nonblocking follow-up. Record coverage, confirmed findings, resolution and remaining limitations. Record baseline failures and use the toolkit’s independent fallback only with a verified base and diff. Keep an unavailable required review open.
- [ ] **Repair** Monitor CI through completion. Inspect failing steps and logs. Reproduce, fix and add regression coverage where applicable. Push corrections, rerun affected checks and repeat review on the revised head. Record failed attempts and subsequent results. Retry a transient failure only with evidence. Record required approvals or access failures that cannot be resolved within scope. Never weaken a check, bypass protection or suppress a failing test to merge.
- [ ] **Merge** Update a behind branch, resolve in-scope conflicts and reverify. Confirm review and all required checks including `macOS quality` passed on the current head, no unresolved blocking findings, correct base, mergeability and an unchanged expected diff. Mark ready, re-read the head and branch requirements, then merge against that exact SHA. If the head or base moves, refresh evidence first.
- [ ] **Verify** Read back the merged PR and merge SHA. Fetch `main`, compare its landed tree with the reviewed result and monitor the push workflow. Investigate failures before dependent delivery. Record superseded runs separately and verify the cumulative result. Route fixes or a necessary revert through a reviewed PR.
- [ ] **Record and continue** Update the receipt with durable links and the next action. Carry the landed result into this file in the next PR. A blocker pauses only dependent work. Stop at a scope change, unavailable required permission or an unresolved safety decision.

### PR receipt template

Keep the exact final SHA, review summary, check URLs and merge result in the PR body so recording them cannot change the tested commit. Update the relevant phase below as work proceeds. The closing PR links prior receipts and carries its own final evidence in its body. Keep private approvals, raw logs, locations, machine identities and actual object IDs outside Git.

```markdown
#### <phase and slice> · <PR link> · <date>

- **Status** Engineering <state> · Isolated verification <state> · Live gate <state or N/A with reason>
- **Scope** <deliverable, dependencies, recovery point, sanitized evidence reference>
- **Revisions** <base, merge-base, tested head, build identity and environment>
- **Checks** <command or exact walkthrough, expected vs actual, counts, failures, retries and evidence links>
- **Failure proof** <changed, stale, partial, concurrent or interrupted case and independently observed outcome>
- **Review** <toolkit coverage, reviewer evidence, findings and fix revisions, final reviewed SHA>
- **CI and merge** <required run URLs and head, PR state, merge SHA, landed tree comparison, main run>
- **Effects** <synthetic or live, before and after, independent verification, recovery result, private evidence reference>
- **Next** <remaining check or gate, owner and action>
```

For each removal test, compare the approved selection, last recheck, per-target result, direct inspection, fresh inventory and History. Preserve skipped items and failures. Record measured space separately from estimates. Test cancellation, stale selection, competing claims, replay and interruption without a second effect. A scan or proposal must never dispatch cleanup.

### When the run can continue

Routine code, tests, disposable fixture operations, and in-scope fixes can proceed within the authorized run. Complete the safe portion of a phase before pausing at a gate. If a gate is waiting, continue only independent work inside the approved scope. Keep the blocked effect and its dependent delivery unchecked.

| Gate | Required evidence or authorization |
| --- | --- |
| Repository delivery | Recorded scope for the destination and allowed repository actions. Independent review and required CI on the exact head before an authorized merge. |
| Changes to a live installation | Owner approval for the named installation and effect. Record current state and the way back before applying changes. Includes scanner rollout, live policy, and editing the existing daily job. |
| Second Mac before app-driven live cleanup | Permission to use the specific test machine and run the exact reviewed build. Prove Phase 4 on disposable fixtures and verify the result independently. |
| First live cache, dependency, worktree, container and image trials | Fresh read-only preview, separate explicit owner approval of the exact targets and effects for each adapter, immediate per-target recheck, and a verification receipt. |
| Changed or uncertain state | Hold the affected target. Preserve verified outcomes and reconcile ambiguous effects before retrying. Get fresh approval if the target or effect changed, or if the prior approval was consumed. |

Scheduled scans, proposals, and CLI preparation carry no cleanup authority. Approval is bound to one batch. Use exact-target operations and leave broad prune, forced removal, and automatic cleanup outside this run. If a live change fails, stop that effect and use the recorded recovery path within its authorization. Preserve existing receipts. A code rollback does not restore removed data.

## Milestone A — Finish the storage foundation

Prove one real cache removal, then turn the rehearsal into an everyday workflow. Test each step on disposable data before live trials.

## Phase 1 — Land the report-backed review

**Scope and dependencies.** Bring the approved review layout to the read-only report path and land it with the existing Scan Now support. Use the same status and detail patterns as Sample Data.

**PR checklist**

- [x] StorageBar PR 1 brings the approved hierarchy to the report window and proves the Held count with refreshed snapshots.

**Autonomous boundary.** Local and synthetic report verification can run inside the approved scope. A live read-only recheck uses only an authorized report folder.

**Work checklist**

- [x] Align the report window with the fixture hierarchy and wording. Label report candidates according to their current action availability.
- [x] Update the on-screen Held count when a newer complete report is loaded. Preserve the latest complete dated or manual snapshot on incomplete input.
- [x] Put the read-only code through independent review and required macOS CI. Verify the exact delivery head and merge in the linked PR.

**Definition of done**

- [x] Quick Review opens with the correct available space, scan status, and counts. The on-screen Held count matches the report after a reload.
- [x] A complete report replaces the previous snapshot. An incomplete scan shows its status and retains the last complete report for inspection.
- [x] Sample Data still reproduces the approved walkthrough. The read-only report path offers Scan Now, reload, and inspection.

**Verification**

- [x] Run `make check`. In a Release build, walk through Ready, Held, empty, stale, and incomplete reports. Switch between two reports with different Held totals and check that the visible count follows the displayed report. Verify that Scan Now recovers from an incomplete scan when a complete snapshot arrives.
- [x] Open Sample Data in the isolated build and confirm the stale case clears the cleanup action. Use Scan Now to return to Ready. The menu indicator tests cover the ready and cleared states.
- [x] Rerun read-only Scan Now on the approved installed build. It completed without inventory issues, and the archived reports and morning job matched the baseline.

**Receipt.** Baseline evidence remains available. Live read-only Scan Now passed at `a6a58fa`; the sample walkthrough and badge passed at `4ddb15a`. [Live verification](scan-now-plan.md#phase-2--connect-the-native-scan-now-action).

#### Phase 1 · StorageBar [PR #1](https://github.com/neonwatty/storage-bar/pull/1)

- **State** Code verified. The PR records the exact delivery head, required check, and merge.
- **Base and starting head** `main` at `d080ee7`; `codex/native-review-prototype` at `2d7c8b1`
- **Recovery point** Clean starting head and the existing report-only installation
- **Verification at `57e67cf`** `make check` passed locally with 19 Swift tests and no unused code. A separately signed Release fixture app showed two Held items, retained them after a newer incomplete report, then showed three after a complete refresh. Empty and stale states and the Sample Data recovery were verified. The fixture worker test verified recovery without touching the managed reports.
- **Independent review and CI** Focused correctness, tests, fallbacks, contracts, and docs reviews found no qualifying issues in the report changes. The native CLI reviewer could not start with its model configuration. Hosted Xcode 26.6 hit a Swift compiler crash while compiling the sample picker at `57e67cf`. [Initial CI result](https://github.com/neonwatty/storage-bar/actions/runs/52191606234).
- **Hosted verification at `ce871e6`** The picker compatibility fix passed macOS quality. On the corrected Release build, History, Settings, and Review all opened through the sample picker. [Passing CI result](https://github.com/neonwatty/storage-bar/actions/runs/52191846727).
- **Authorized external effects** PR #1 merged. The approved live update and report-only rerun passed. [Live verification](https://github.com/neonwatty/storage-bar/pull/1).
- **Follow-up** Scanner ownership moved into StorageBar in Phase 2.

## Phase 2 — Coordinate manual and scheduled scans

**Scope and dependencies.** The scanner in `Scanner/` owns a shared per-user lock. Both entry points keep the existing report contract. Introduce lifecycle logging in this phase so the lock tests and rollout can show what each scan did. [Scan Now plan](scan-now-plan.md#phase-3--serialize-manual-and-scheduled-scans).

**PR checklist**

- [x] Import the scanner and synthetic tests into StorageBar. Verify both entry points from the standalone package.
- [x] Add the scanner lock and diagnostic events. Prove both start orders, interruption recovery, and dated report publication.
- [x] Connect Scan Now diagnostics to the macOS system log and document how to find manual and scheduled scan events. Split the Swift helper work into its own PR if it needs separate review.

**Rollout scope.** The installed scanner and both entry points were in scope. The Swift logging bridge was verified in a fixture build. Check it live at the next authorized app update.

**Work checklist**

- [x] Route manual and scheduled inventory through one per-user lock. Keep the existing manual-request coalescing active while a manual scan is waiting or running.
- [x] Log when each scan is requested, waits for the lock, acquires it, and finishes or fails. Include a run ID, timestamp, scan type, and outcome. Include wait and scan duration when known.
- [x] Emit scanner diagnostics on stderr. Send the Swift worker’s structured diagnostics to the macOS system log and use the existing private stderr destination for the morning job. Drain the worker’s stdout and stderr concurrently.
- [x] Document the exact commands and log locations for finding a run and comparing its events. Use stable failure reasons for unavailable inventory, interruptions, and report publication failures.

**Definition of done**

- [x] **One inventory at a time.** In fixtures that start both entry points, in either order, the recorded intervals for inventory do not overlap. The waiting scan starts after the active scan finishes. Repeated Scan Now requests while the manual scan is waiting or running produce one manual inventory and one result.
- [x] **One dated report per scheduled day.** When the morning job waits, it still writes one report for its original Phoenix date, including when it acquires the lock after midnight. It reads history for that scheduled date and records when inventory actually starts. An existing report for the day stays byte-for-byte intact.
- [x] **Recovery.** Interrupt the lock owner before publication. The next attempt can acquire the lock and complete. No interrupted result replaces the last complete report, and the dated archive stays intact.
- [x] **Consistent policy.** With matching inputs and a fixed clock, the manual and scheduled reports agree on thresholds, activity timestamps, and decisions. Both use the configured seven-day worktree threshold. Manual stdout still decodes as one schema v2 report.
- [x] **Visible diagnostics.** For both entry points, a fixture run can be followed by run ID from request to outcome using the documented log commands. The logs show which scan waited, elapsed time, and why a recoverable run failed. When a process is killed before it can log an outcome, the last event and the next lock acquisition show where recovery occurred. Diagnostic output excludes repository paths, report contents, and credentials.

**Verification**

- [x] Run `make scanner-check`. Hold one fixture at inventory start and start the other in both orders. Assert that the second waits and both publish their expected result. Repeat with two manual requests, an existing dated report, a scheduled wait across midnight, and an interrupted lock owner.
- [x] Run `make check`. Capture stderr and assert ordered events, one run ID across all events for each scan, a safe failure reason, and the absence of a synthetic private path. Exercise the Swift worker with enough stderr output to fill a pipe and confirm it still delivers a valid stdout report. Observe fixture events in both documented log destinations.
- [x] Verify manual publication, scheduled diagnostics, lock handoff, dated archive and calendar against the rollout baseline.
- [ ] At the next authorized native app update, trace a manual run ID from request through publication in unified logging. The installed Phase 1 worker discards scanner stderr.

#### Phase 2 · StorageBar [PR #2](https://github.com/neonwatty/storage-bar/pull/2)

- **State** Scanner delivery complete. Live verification of the updated Swift worker remains pending. Base `0a711a1`, tested head `5332ad4`, identical merged tree at `e9b2c75`. Rollback copies of both previous launchers were retained.
- **Local verification** Imported 18 modules and five fixture suites from `21b5163`. Both packaged entry points published schema v2 reports. At `a39e1fb`, `make check` passed 39 scanner and 21 Swift tests, the Release build and unused-code audit. Fixtures covered both start orders, subprocess lock retention after interruption, midnight rollover, policy parity, scheduled stderr and correlated manual unified logs under load. [Scanner guide](scanner.md)
- **Review and CI** Independent focused review covered lock recovery, archive validity and diagnostic streaming. The native CLI reviewer was unavailable. [PR checks](https://github.com/neonwatty/storage-bar/actions/runs/52333351738) and [main checks](https://github.com/neonwatty/storage-bar/actions/runs/52346254305) passed.
- **Installed scanner** On Dec 28, Scan Now refreshed Review. The triggered morning job waited 3 minutes 58 seconds, acquired the lock and wrote one dated report. Both scans reported zero issues and matching policies. All 17 prior reports, configuration and calendar matched their checksums. The automatic 9:30 a.m. Phoenix run recognized the existing report and preserved its checksum. Both scheduled runs exited successfully.
- **Next action** Verify manual publication in the unified log at the next authorized worker update.

## Phase 3 — Review and approve one exact batch

**Scope and dependencies.** Use synthetic reports matching the Phase 2 schema and the approved Sample Data controls to prove exactly which actions a click authorizes. The only receiver is a test recorder that accepts a synthetic batch and records the attempt. Keep the live review path read-only.

**PR checklist**

- [x] Deliver selection, single-use approval and recording in one fixture PR. The existing scanner review API accepts the shared synthetic plan.

**Work checklist**

- [x] Preserve the original schema v2 observation, effective policy fingerprint and planner identity evidence for each candidate. The display fields in `ReportEntry` alone cannot identify a checkout or engine. Use the scanner's review rules.
- [x] Drive the overview, details, size estimate and **Clean N items** from one ordered selection. Start with eligible items included. Apply **Skip**, **Include**, **Include All** and **Caches Only** to that selection.
- [x] At the click, validate the latest observation and freeze the report identity, policy, ordered targets, actions and a single-use approval ID. Consume once before handing off. Invalidate on refresh, selection or policy change, or session switch.
- [x] Log creation, rejection reasons and consumption by approval ID. Limit diagnostics to the ID, lifecycle event and fixed reason codes.
- [x] Restrict the recorder to the synthetic session. Keep report-supplied commands and the existing whole-report cache `apply` path disconnected. Execution and durable recovery start in Phase 4.

**Definition of done**

- [x] Every accepted click records exactly the displayed targets in order. Overlapping items count once. Skipping a checkout leaves its children excluded until the owner explicitly chooses them.
- [x] Empty, ambiguous, held, stop-only and unsupported selections cannot be approved. Future, stale, incomplete or superseded input requires fresh review. A previous complete report can still be inspected.
- [x] Repeated clicks and replay produce at most one recorded attempt. Live input produces zero. The recorder performs zero filesystem, Git or Docker cleanup operations.

**Verification**

- [x] Run `make check`. Extend [selection tests](../Tests/CleanupPreviewTests.swift) with a checkout, two covered caches, an unrelated cache and a held item. Compare displayed count, estimate and ordered IDs to the recorder through skip, include, cache substitution and restore.
- [x] With a fixed clock, accept a complete eligible fixture exactly 24 hours old and reject it one millisecond later. Reject a future report and a newer incomplete scan masking an older complete result. Refresh successfully and review again.
- [x] In separate synthetic snapshots, replace a checkout at the same path, change the engine or policy, or duplicate a target. Also change the selection just before submission. Each invalidates the old approval. Double-click and replay a valid request, then inspect the single attempt.
- [x] Launch Release normally with isolated preferences and a temporary synthetic report folder. Open **Try Sample**, then **Sample Data → Daily Report**. Check that selection and approval stay in the sample session. The `--sample` launch hides the return action.
- [x] Check the approval trace for one creation, one consumption and a duplicate rejection with the same ID. Confirm private paths, labels, commands and report data stay out of the trace.
- [x] In a test, pass report-mode data directly to the sample approval boundary. Expect zero recorder calls and verify the fixture targets are intact.

**Receipt**

- **State** Fixture implementation verified. The delivery PR tracks the exact hosted revision and check result. Base and recovery point `6b1d949`, tested code `574a82b`.
- **Local verification** Isolated `make check` passed 42 scanner and 37 Swift tests, strict lint, the Release build and Periphery. The scanner and Swift tests use the same [sample plan](../App/Preview/SamplePlan.json). Tests covered six independent items reduced to four and restored to six, overlapping items, the 24-hour boundary, changed evidence, replay and report isolation.
- **Release walkthrough** Opened a synthetic one-item report in an isolated app. In Sample Data, chose **Caches Only** and skipped the unrelated cache. The four recorded fixture items were `.next-local`, `node_modules`, `smoke-atlas-18` and `atlas-web:pr-18`. The checkout and skipped cache remained. Stale input cleared the button and a sample rescan restored it. Returning to the report preserved its checksum. [Reproduction and logs](testing.md#sample-approval)
- **Diagnostics** The Release click produced one creation and consumption with a shared ID. The recorder test verified a duplicate rejection under the same ID. Logs contain only this ID, event and fixed reason.
- **Independent review** Corrected the remaining checkout estimate, checks for renamed duplicate containers, protection for held caches and image age from history. Follow-up review confirmed those fixes.
- **Next action** Phase 4 begins with disposable local fixtures and durable receipts. A second Mac requires its own authorization. Live reports remain read-only.

## Phase 4 — Prove execution and receipts on disposable fixtures

**Scope and dependencies.** Consume the approved batch from Phase 3. Use the planner for rechecks, an isolated cache fixture for execution, and an independent check for the result.

**PR checklist**

- [x] Connect the fixture runner, independent verification, durable receipts, and History in one StorageBar PR.
- [x] Confirm the bundled plan and scanner review tests cover the two candidates. No scanner contract change needed.

**Autonomous boundary.** Local fixture runs come first. Gate completion on the exact reviewed build running on an authorized second Mac with disposable data. Dependent live cleanup stays gated until the receipt is recorded.

**Work checklist**

- [x] Recheck immediately before each action with the approved policy and fresh activity. Keep execution bound to the target identity and approved operation. Hold an item if a policy change invalidated its approval.
- [x] Persist the batch and per-target attempts. Record removed, held, already gone, failed, not run, and unverified outcomes. Record the reason when cancellation or interruption leaves items not run.
- [x] Connect the existing progress, receipt, and History views to actual fixture execution. Keep estimated cleanup size and timestamped free-space observations separate.

**Definition of done**

- [x] Durable receipts account for every approved item. A report or process claiming success alone cannot produce a verified removal.
- [x] An item whose identity or eligibility changes is held. A second request after interruption reconciles the result and requires a fresh approval for further actions.

**Verification**

- [x] Run `make check`. Use disposable directories to test a successful removal, a target replaced before execution, a target already removed, a permission denial, cancellation, and a process interruption after one item. Compare the receipt with observed filesystem state and reopen History after relaunch.
- [x] Run the exact reviewed build on an authorized second Mac. Verify folder access survives relaunch, a dated report loads, Scan Now works with fixtures, and the receipt agrees with the second Mac's filesystem. Use the [second-Mac test guide](testing.md#second-mac-acceptance) for the private run record.

**Receipt**

- **State** Done on disposable fixtures. [Phase 3](https://github.com/neonwatty/storage-bar/pull/4) at `f6288b5` is the base and recovery point. The reviewed code at `e7fb82d` passed [macOS quality](https://github.com/neonwatty/storage-bar/actions/runs/52369316986). [PR #5](https://github.com/neonwatty/storage-bar/pull/5) tracks the final documentation revision and its checks.
- **Scope** [Test Caches](testing.md#disposable-cache-execution) runs only with `--disposable`. Two app-created empty directories stand in for the scanner candidates. Sample Data stays simulated. Live reports remain read-only.
- **Local verification** Isolated `make check` passed 42 scanner and 58 Swift tests, strict formatting and lint, Release build and Periphery. Tests covered activity boundaries, changed identity or policy, missing targets, permission denial, cancellation, replay, false success and interruption before verification.
- **Release walkthrough** Scan Now found two test folders. Terminating the isolated app after the first recorded removal left only `.next-local` on disk. Relaunch showed one removal and one not run due to interruption. A new approval removed the remaining folder. Both parents were empty and History showed both receipts. The sample estimate and timestamped volume readings appeared separately.
- **Independent review** Corrected elapsed age at rescan, delayed consumption until the approval is durable and preserved History when the fixture inventory is missing. Follow-up review confirmed all three fixes. The UI also retains a newly completed receipt if refresh fails.
- **Second Mac** Verified the source tree at `e7fb82d` and matched the Release executable by checksum. `make check` passed all 42 scanner and 58 Swift tests. The saved folder reopened after relaunch with the dated report unchanged. Only the fresh candidate report showed a dot. Empty, stale and incomplete reports offered no cleanup.
- **Second Mac recovery** Scan Now found two test caches. After interruption, History showed one removed and one not run. Replacing the survivor at the same path with the same timestamp produced **Held** and preserved the replacement. After restoring the original, a fresh approval removed it. Independent inspection confirmed both target parents were empty and all three receipts were complete.
- **Next action** PR #5 merged at `f5e709f`. Phase 5 starts with the cache adapter on fixtures. Its first live removal needs approval of the exact target. No installation or schedule changed.

## Phase 5 — Enable real cache cleanup

**Scope and dependencies.** Build on [Phase 4](https://github.com/neonwatty/storage-bar/pull/5) at `f5e709f`. Deliver the scanner and native workflow in separate PRs. Keep daily reports read-only through the rehearsals. No production installation, policy, scheduled job or real cache changes are included through 5C.2.

### 5A — Recheck and remove only selected generated output

**Work checklist**

- [x] Bind an ordered selection to one complete recent report, its effective configuration and the identity of each approved cache. Keep terminal confirmation interactive. A report alone grants no authority.
- [x] Recheck under the inventory lock immediately before each attempt. Use the same planner and idle thresholds for the scan and recheck. Refuse stale, changed or ambiguous evidence.
- [x] Verify the result independently. Preserve partial outcomes and stop uncertain work.

**Definition of done**

- [x] In a temporary Git project, only the selected ignored output disappears. An unselected sibling, tracked sources and unrelated directories survive. A changed policy or target prevents removal.
- [x] The scanner distinguishes a verified removal from an unsuccessful or uncertain attempt. No new unattended live deletion command exists.

**Verification**

- [x] Run `make scanner-check` and `make check`. Check immediately below, at and above the 7- and 14-day defaults. Exercise new source, build and chat activity, a protected path, mount, active checkout, tracked file, symlink, replacement, replay and false success.
- [x] Exercise an explicit policy override, then change the policy between review and action. Check the filesystem independently in both cases.
- [x] Confirm independent review and macOS quality on the published PR head.

**Receipt**

- **State** Done. [PR #6](https://github.com/neonwatty/storage-bar/pull/6) merged at `e80f286`. Base and recovery point `f5e709f`, tested implementation `a28ff51`. Independent review and [macOS quality](https://github.com/neonwatty/storage-bar/actions/runs/52387544941) passed at `e6ada99`.
- **Verification** Isolated `make check` passed 64 scanner and 58 Swift tests, strict lint, Release and Periphery. A selected cache disappeared and its sibling and tracked source survived. Changed policy, new activity, a replaced target and a bind mount prevented removal. The idle tests include one nanosecond on either side of each limit.
- **Independent review** Fixed ambiguous results after an interrupted move, inconsistent report timestamps and edits during removal. A duplicate hard link inside the cache now holds it before staging. A changed checkout can hold later targets in that checkout. [Scanner behavior](scanner.md#reviewed-caches)
- **Boundary** The interactive command requires terminal confirmation. The internal batch cursor enforces order and single use within one process. The native caller must journal approval before dispatch and prevent replay across launches. No installed entry point changed.
- **Next action** Connect the native app to temporary Git projects in 5B.

### 5B — Connect native Review to the cache scanner

**Work checklist**

- [x] Use scanner observations for Review, selection and the menu bar dot. Keep the app sandbox and separate test data from the normal daily folder.
- [x] Carry the exact approval into the scanner. Persist attempts before dispatch, support cancellation between items and reconcile interruption without replay.
- [x] Refresh inventory and available space after execution. Show verified outcomes in History, even after relaunch or a refresh error.

**Definition of done**

- [x] One click in the native review window can remove selected generated output in disposable Git projects. A changed target is preserved. The receipt, next scan, badge and disk state agree.
- [x] Normal launch, Sample Data and the existing empty-folder rehearsal retain their original safety boundaries. A scheduled scan cannot start cleanup.

**Verification**

- [x] Run `make check`, including selection, stale input, cancellation, interruption and failure tests. Run the isolated Release workflow on two Macs with generated data. Inspect the files independently, relaunch and compare History.
- [x] Record the exact scanner and app revisions and independent review. Keep machine-specific details private. Track required macOS CI against the final head in the [PR checklist](https://github.com/neonwatty/storage-bar/pull/7).

**Receipt**

- **Revisions** Scanner and recovery point `e80f286`. Native app and test launcher `f5fd50c`. [PR #7](https://github.com/neonwatty/storage-bar/pull/7) passed [macOS quality](https://github.com/neonwatty/storage-bar/actions/runs/52390301377) at `09097dd` and merged at `a70794d`.
- **Verification** Both Macs passed `make check` with 67 scanner and 66 Swift tests each, no skips, clean lint, Release and Periphery. Independent review found a stale status after a successful rescan. Fixed and re-reviewed at `f5fd50c`.
- **Selection** In a local rehearsal, Review removed only the selected cache. A new build in the skipped cache made the next attempt hold it. The new contents survived. History retained both outcomes across relaunch.
- **Full batch** On both Macs the same isolated Release build removed two populated caches in one click. The dot cleared and Review showed **Nothing to clean**. Independent inspection confirmed both directories were absent and both tracked sources and Git links remained. After relaunch the original receipt was still present and both newly created caches were intact.
- **Boundary** [Test Projects](testing.md#disposable-git-projects) uses private pipes and a worker limited to its own disposable projects. Normal launch has no live cleanup connection. The installed scanner and morning job are unchanged.

### 5C.1 — Verify the private worker connection

**Scope and dependencies** Start from `a70794d`. Connect Review to a dedicated, embedded XPC service. Keep the existing Scan Now worker and the morning job report-only. Prove the interface with disposable projects before binding any installation to a real scanner.

**Work checklist**

- [x] Verify both app and worker identities and protocol version before accepting work. Use one private scanner session per connection and the existing approval journal.
- [x] Share the scanner session logic across the rehearsal and worker. Use one effective config for inventory and recheck. Never accept a command, config or report from a client.
- [x] Keep cleanup disabled in a regular Release build. Document the separate installation trust decision.

**Definition of done**

- [x] A sandboxed Release app can clean the selected disposable cache through XPC. History and a new scan agree with independent file checks.
- [x] An unexpected peer, incompatible protocol, changed policy or repeated request cannot remove a cache. An interrupted attempt cannot automatically retry. Daily reports remain readable.

**Verification**

- [x] Run `make scanner-check` and `make check` on isolated sources, including peer, policy, interruption and replay tests. Check the scan-only entry points.
- [x] Exercise the packaged XPC service on disposable Git projects. Compare a successful removal and a refused attempt with on-disk state and receipts.
- [x] Review the implementation independently. Record the final revision and required macOS CI in the [PR checklist](https://github.com/neonwatty/storage-bar/pull/8).

**Receipt**

- **Revisions** Base and recovery point `a70794d`. Reviewed implementation `27da7ed`. A test-only lint correction produced `60f58cd`. [PR #8](https://github.com/neonwatty/storage-bar/pull/8) records final review and [macOS quality](https://github.com/neonwatty/storage-bar/pull/8/checks).
- **Checks** Both Macs passed `make check` at `60f58cd` with 71 scanner and 78 Swift tests each, zero skips, strict lint, Release and Periphery. Both manual and scheduled scans left two eligible caches intact. Tests rejected a different caller, a mismatched worker, invalid versions and replay. Changing the effective policy held the second item.
- **Independent review** An idle disconnect could require two clicks to scan again. The next scan now opens a new session on the first click. A cleanup request cannot reconnect. An XPC test verifies both cases.
- **[Release rehearsal](testing.md#private-worker-rehearsal)** On the development Mac, the sandboxed app showed two ready caches. After an edit to the second, one click returned **1 removed · 1 held**. The original paths showed only the first directory absent, the edit preserved and both tracked sources intact. Review showed one held item. Relaunch kept the receipt and left both fresh caches untouched.
- **Boundary** The [XPC service](scanner.md#private-cache-worker) only accepts a staged rehearsal. The ordinary app and both report entry points retain their existing behavior. Review the installation pairing separately before any live changes.

### 5C.2 — Prepare a single-cache pilot

**Scope and dependencies** Start from [PR #8](https://github.com/neonwatty/storage-bar/pull/8) at `8673743`. Bind the sandboxed app, private worker and packaged scanner to the installation. Keep the current installation and report jobs unchanged. Test with synthetic resources only.

**Work checklist**

- [x] Verify both peer identities and the scanner package. Require a separate, installation-specific trust decision. Preserve Daily Reports when the pilot is unavailable.
- [x] Reload the same effective policy for scan and recheck, including the seven-day worktree override. Keep the existing scan and schedule commands read-only.
- [x] Let the owner inspect the exact path, idle evidence, estimate and effect before approving one Next.js cache. Keep a single-use record and a receipt across relaunch.

**Definition of done**

- [x] A staged copy can remove only one explicitly selected disposable cache. Changes after review hold the item. A new scan and independent inspection match the receipt.
- [x] An untrusted or incomplete package, repeated approval, policy change or selection outside the pilot cannot cause removal. No normal build gains an unattended cleanup command.

**Verification**

- [x] Run `make check` and test the installation checks, limits, effective policy and recovery. Run a sandboxed Release rehearsal with disposable projects and verify the original paths before quitting.
- [x] Record independent implementation review and the [proposed installation and rollback](scanner.md#proposed-installation-and-rollback). Leave installation and live removal for separate owner decisions.
- [x] Track final review and required macOS CI on the [PR checklist](https://github.com/neonwatty/storage-bar/pull/9) at the exact PR revision. Both must pass before merge.

**Receipt**

- **Revisions** Base and recovery point `8673743`. [PR #9](https://github.com/neonwatty/storage-bar/pull/9) carries implementation `5cebf37` and explicit request UUID validation at `6a55c1b`. The [hosted check](https://github.com/neonwatty/storage-bar/pull/9/checks) and final review are recorded in the PR.
- **Checks** Both Macs passed `make check` on `6a55c1b` with 90 scanner and 89 Swift tests each, zero skips, strict lint, Release and Periphery. The first run flagged the request ID as unused by application logic. The worker now explicitly rejects malformed IDs before dispatch. Manual and scheduled fixture scans preserved both caches.
- **Independent review** Rechecking just the list could misinterpret a different checkout as a removal. Confirmation now needs the original session, approval ID, matching checkout identity, policy, engine, no pending staging and direct absence. The worker also validates the package before starting the scanner and on every exchange.
- **[Release rehearsal](testing.md#single-cache-rehearsal)** The first test copy refused a temporary directory alias. Preserving the physical path fixed startup. With disposable projects, one approval removed only the chosen output. A changed cache was held, including the edit. Both tracked sources survived. Relaunch showed a saved receipt and no second action. A withheld registration left review unavailable and Daily Reports accessible. On `6a55c1b`, Back consumed no attempt and a different selection removed only that folder. The fresh scan, journal and original paths agreed.
- **Boundary** The regular Release has no pilot flag or bundled Node. The separately staged candidate passed strict signature checks and contains no fixture or scanner CLI. It was neither installed nor launched. No real cleanup, permission, policy, job or installed scanner changes. The next gate belongs to the owner.

### 5C.3 — Pilot one real cache

**Scope and dependencies** After the reviewed pilot PR merges, prove one real `.next` or `.next-local` removal. Keep the current manual scanner and scheduled job report-only. These are separate operational decisions. Record any necessary code fixes in their own PRs.

**Work checklist**

- [x] **5C.3a · Rebuild** Re-stage the reviewed pilot from `39d96c0` in an isolated build. Compare signatures, embedded worker and scanner, registration, effective rules, previous build and [rollback path](scanner.md#proposed-installation-and-rollback). Verify the prior CI receipt and record fresh component hashes privately.
- [x] **5C.3a · Check destinations** Use the Air's current login. The candidate uses the real home directory. Confirm the app, registration, policy, reports, sandbox, inventory lock and its private parent directory, claims and bookmarks are absent or belong to this run. Reject symlinks, shared lock files and conflicting jobs. Never replace a lock or adjust existing permissions. A conflict blocks this rehearsal only.
- [x] **5C.3a · Check inputs** Use a fresh test repository. Check its shared Git directory, every registered worktree and the selected cache are inside the test root. Limit the policy to that repository. Read existing Codex activity without changing it. Apply the [engine checks](#7-preparation--create-docker-test-resources) before the pilot accesses Docker. Missing evidence must hold the action.
- [x] **5C.3a · Rehearse failures** Use independent disposable fixtures for a mismatched peer, missing registration and stale policy. Verify each blocks removal. A hold after dispatch consumes the single claim. Never reset it for another case.
- [x] **5C.3a · Rehearse the candidate** Reserve the installed test pair's single attempt for one eligible synthetic cache via **Review Cache**. Verify the result on disk, then relaunch and confirm replay is blocked. Leave the everyday scanner and job untouched. Preserve claims and History through rollback. Verify read-only reporting with synthetic reports on the previous test build, restore the initial installation state and confirm existing files and jobs are unchanged.
- [ ] **5C.3b · Live preview gate** Obtain separate approval for the named installation, registration and read-only checks. Match the candidate and verify folder access, Scan Now publication, the unchanged morning job, report archive and effective policy. Present the exact folder, idle evidence, estimate and permanent effect privately. No candidate means the trial stays open.
- [ ] **5C.3c · Exact action gate** Obtain separate approval for that folder. Recheck in the original review session. Record the result, claim, direct filesystem state and same-session rescan. Stop on a hold or ambiguity.

**5C.3a isolated receipt** The [reviewed pilot](https://github.com/neonwatty/storage-bar/pull/9) at `39d96c0` passed 90 scanner and 89 Swift tests. All three registered components matched the private staging copy on the Air. A first project stayed held after its index time changed. The operator preserved it and used a fresh project. Two inspections agreed on one eligible 4,096-byte synthetic cache and two held checkouts. Independent failure fixtures covered a mismatched peer, missing registration and a changed policy.

After a successful remote menu check, one in-app confirmation removed that cache. Direct inspection and the immediate rescan agreed. After relaunch the app showed the saved result and refused another confirmation. The receipt and spent claim were unchanged. Withdrawal restored the original absence of the temporary installation, policy and registration. The private archive retained the claim and History. Existing jobs and reports were unchanged.

Six read-only synthetic report tests passed on the previous Debug build at `8673743`. macOS refused a supplementary instrumented Release test bundle because the signing teams differed. Signing protections stayed in place. Separately, after withdrawal the earlier signed read-only package at `1cef20e` returned a fresh empty inventory on both Macs. Its file checksums matched before and after. The live preview and exact action remain gated.

**Delivery** Record a separate operational receipt for a, b and c. Carry the sanitized results into the next PR or closeout. Any necessary fix gets its own reviewed PR and a fresh rehearsal of affected behavior.

**Definition of done**

- [ ] The installed worker accepts only its paired app and the exact single-use approval. Daily Reports remains usable if the worker is unavailable.
- [ ] The chosen folder and its staging area are absent. Tracked files and skipped items remain intact. The receipt, direct inspection and same-session rescan agree. Record free space separately from the estimate.

**Verification**

- [ ] Follow the [single-cache rehearsal](testing.md#single-cache-rehearsal). Test mismatched peers, missing registration, a changed policy and replay after relaunch. All must prevent removal. Verify one scan trigger and an intact report archive.
- [ ] Compare the reviewed and final identities, path state, receipt and next inventory. If the checkout, evidence or selection changed, record the hold. No automatic retry or claim reset.

**If the pilot stops** Before dispatch, a missing candidate can wait for a later read-only scan. After a recorded attempt, even a hold spends the pilot. A new click cannot reopen it. Preserve the claim and journal. Reconcile the outcome, then either defer live enablement or seek approval for a separately registered pilot with its own history, followed by a new preview and exact target decision.

**Receipt** In progress. The [merged tree](https://github.com/neonwatty/storage-bar/actions/runs/52413710086) passed CI. A clean package from `39d96c0` passed local `make check`, nested signature, sandbox, registration and component comparisons. The previous build passed signature verification. The isolated install and rollback passed as recorded above. The owner controls the live installation and exact removal gates.

### 5D — Approve each batch once

**Scope and dependencies** One worker and journal PR after 5C.2. Develop on disposable projects while 5C.3 is pending. Keep the pilot’s one-attempt limit intact for pilot installations.

- [x] **Work** Add a routine mode that binds each approval to a fresh observation, effective policy, engine, ordered targets and actions. Persist the claim before dispatch. Recheck and record each target. Retain older receipts.
- [x] **Done** A fresh approval can start a second batch. Replaying the first approval, racing two callers or relaunching after a lost reply cannot repeat an action. Cancellation preserves finished results.
- [x] **Verify** Run `make check`. Use two separate batches, duplicate requests, a replacement cache and a forced disconnect after the first effect. Inspect original paths and journal entries. Reopen the app and confirm no automatic retry.
- **Receipt** Implementation `8fc8224` on `3c32f6f` passed isolated `make check` with 96 scanner and 92 Swift tests, strict lint, Release and Periphery. Two approvals removed distinct temporary caches. Changed order, the wrong approval ID, missing claims and replay were refused. Review found a second caller could retain a stale selection after a lost reply. The journal is now rechecked under the lock and the second caller cannot dispatch. Unknown outcomes remain held. See the [batch PR](https://github.com/neonwatty/storage-bar/pull/11) for final review and CI. Live use remains gated on 5C.3 and a reviewed rollout.

### 5E — Use Quick Review and History every day

**Scope and dependencies** One native app PR after 5D. Reuse the [approved walkthrough](fixture-ux-plan.md). Keep the sample session isolated.

- [x] **Work** Connect the dot, Ready and Held groups, selection, **Clean N items**, cancellation and History to the worker. Refresh after each batch. Distinguish an inspectable candidate from an enabled action. Keep path, idle evidence and hold reasons in details.
- [x] **Done** The owner can approve the visible selection in one click, skip an item, review results after relaunch and run a new scan. No stale, incomplete or unsupported selection can run. The dot and Review agree on fresh opportunities.
- [x] **Verify** Run `make check` and the Release walkthrough with two caches. Skip one, change it before a later approval, interrupt a batch and reopen History. Compare timestamps, estimates, observed space, disk state and results. Repeat with missing worker access.
- **Receipt** [Everyday rehearsal](testing.md#everyday-cache-rehearsal) on disposable projects. Implementation `d530f96` passed `make check` with 101 scanner and 106 Swift tests, strict lint, Release and Periphery. Two separate clicks produced two receipts and a clear rescan. Both tracked sources survived. History reopened after relaunch with no retry. The displayed volume reading stayed equal across each 8 kB estimate. A changed second folder was held and its edit survived. Automated tests covered interruption, unavailable worker, expiry and recovery.
- **Review** A fresh daily report now asks the worker for a new review. It cannot authorize anything. Review caught a skipped folder returning as selected on refresh. Tests now prove that skipped, new and replaced paths require opt-in after a passive refresh. The badge follows the active source. Daily Reports and Sample Data remain separate. Live installation still awaits 5C.3.

### 5F — Qualify dependencies separately

**Scope and dependencies** After 5D, prove the scanner policy for `node_modules` in one PR. Connect it to 5E in a second PR only after the scanner proof.

- [x] **Work** Verify the exact ignored dependency directory, checkout identity, rebuild inputs and use. Hold tracked, active, ambiguous or protected data. Explain the reinstall cost in details. Keep other cache names outside this allowlist.
- [x] **Done** A selected dependency directory can be removed and rebuilt in a disposable checkout. Source, manifest, lockfile and skipped cache survive. Neither an approved Next.js cache nor a prior batch grants approval for dependencies.
- [x] **Verify** Run `make scanner-check` and `make check`. Test both activity classes and the time boundaries. Change the lockfile or introduce a tracked file after review. Confirm the hold. Rebuild the unchanged fixture and verify its tests pass.
- [x] **Scanner** Require an ignored standalone npm installation with a complete byte-for-byte rebuild proof. Recheck before staging. Hold ambiguous contents and the enclosing worktree.
- [x] **Scanner verification** Remove and rebuild the disposable installation offline. Verify the package result, skipped Next.js output and tracked files. Change an input or add an unexpected file and expect a hold.
- [x] **App** Connect only proven dependencies to batch selection and show the reinstall cost. Live trials require separate approval.
- **Scanner receipt** Implementation `308d811` passed isolated `make check` with 119 scanner and 89 Swift tests, Release and Periphery. The first review found a matching install marker could hide unrelated files. The revised scanner compares every installed file and directory with verified local archives. Edited contents, missing or extra files, mismatched declarations and a late lockfile edit all held. The disposable package ran again after offline reinstall. See [supported installs](scanner.md#dependency-proof). Ordinary registry installs and workspaces remain held.

- **App receipt** [Dependency rehearsal](testing.md#dependency-rehearsal) at `4820c38` passed isolated `make check` with 129 scanner and 100 Swift tests, Release and Periphery. In the signed app the reinstall notice appeared in selection and at approval. Skipping the Next.js folder removed only the test dependencies. The receipt, claim and disk state agreed. Source, manifest, lock, local archive and skipped output were unchanged. Offline reinstall restored identical files and the package returned 42. **Scan Now** then held both folders because the checkout had recent activity. Pilot denial and stale selection tests passed. No real dependencies were touched.

### 5G — Let agents read storage status

**Scope and dependencies** Move the storage-only portion of B3 forward. One CLI PR uses the receipt contract from 5D and report semantics from 5E. No server dependency.

- [x] **Work** Expose versioned, machine-readable status and receipt lookup. Include observation time, freshness, available space, Ready, Held, reasons and per-target results. Distinguish an unavailable source from an empty inventory.
- [x] **Done** A local agent can answer what qualifies, why an item is held and what happened last time without opening the UI or changing state.
- [x] **Verify** Compare app and CLI for the same fresh, stale and incomplete reports, missing journal and interrupted batch. Run `make check`. Verify no write to reports, approvals, policy, scheduled jobs or targets.
- **Receipt** [Read-only CLI](scanner.md#read-routine-status) at `d3af046` passed combined `make check` with 142 scanner and 112 Swift tests, strict lint, Release and Periphery. The signed two-batch rehearsal and CLI agreed on two, one and zero Ready items. Each UUID returned the same target and outcome as History. Reads left snapshot and receipt bytes and modification times unchanged.
- **Failure checks** In the combined Release rehearsal, losing the disposable registration before dispatch produced no claim. The app showed one unverified result and one item not run. The CLI returned unavailable with no Ready list, and the receipt still matched. Restoring the test registration allowed a new manual scan on fresh projects with no retry. Tests cover stale, missing, incomplete and malformed data, journal recovery and held paths with line breaks. Unverified attempts can never appear as Ready in a valid snapshot.
- **Scope** Cache and dependency reviews only. The installed report scanner and scheduled job do not write this snapshot. Agent proposals and approved execution remain in Phase 12.

## Milestone C — Expand deterministic cleanup

Build on Phase 5 without waiting for the server migration. Reuse the approval and receipt flow for each adapter. Settings and CLI callers follow the same planner rules. Each scanner PR proves eligibility and independent verification. Its app PR proves selection, refusal and History. Record a separate [PR receipt](#pr-receipt-template) for each.

## Phase 6 — Add linked-worktree cleanup

**Scope and dependencies.** Reuse the approved-batch and receipt flow. Target individual registered worktrees through Git and keep primary, protected, and tool-managed checkouts held under planner policy.

### Phase 6 PRs

#### 6a — Verify and remove a linked checkout

- [x] **Work** Reuse the 5D approval mechanism with a new claim per batch. Keep the effective seven-day worktree minimum in fixtures and test one tick below, at and above it against the latest checkout evidence. Hold missing or future evidence.
- [x] **Verify** Use disposable clean, dirty, locked and unpublished checkouts. Change identity or activity after review. Hold on missing process evidence, unsafe nested projects, unproven dependencies or overlapping mounts. Protect the primary and tool-managed checkouts.
- [x] **Done** Only an eligible registered checkout disappears from disk and Git. The branch and sibling survive. Every changed or protected case stays intact.
- [x] **Receipt** [#19](https://github.com/neonwatty/storage-bar/pull/19) merged as `91cd699` after independent review and [macOS CI](https://github.com/neonwatty/storage-bar/actions/runs/52531422857) at `b55543c`. The landed tree matched. Local checks passed 266 scanner and 112 Swift tests. The CLI preserves uncertain recovery evidence without hiding a verified sibling. The [main check](https://github.com/neonwatty/storage-bar/actions/runs/52533229830) passed.

**6a progress** The disposable scanner rehearsal passed 41 focused tests and all 175 scanner tests with no skips at `164a662`. Independent review of [#19](https://github.com/neonwatty/storage-bar/pull/19) caught a late ignored write, skipped registration activity and an unchecked sibling link. The corrected rehearsal stages the checkout privately, preserves unexpected data and verifies the remaining registrations in both directions. At `5bd9b43`, 73 focused and 201 scanner tests passed. The second review exposed publication, bind mount, activity and survivor changes during staging. Rechecks now run before unregistering and around final discard. The independent CLI also detects a parked copy, interrupted registration or broken survivor link. Recovery data stays available on an uncertain attempt before discard. A failure observed only after files are gone cannot restore them and must produce an unverified receipt. Eligibility follows the latest evidence immediately before, at and after seven days. Git removal requires a matching fixture registration, branch, checkout, contents and claim. An uncertain result stops the batch. The next review caught process checks running too early in the final cache recheck. After Docker and chat inspection, the scanner now checks running processes again. Registration and checkout timestamps also stay pinned around the move. At `3a2dde3`, 94 focused tests and 212 scanner checks passed. Late activity caused a hold or an unverified result with the private copy retained where identity had changed. At `9df5943`, integrated checks passed 251 scanner and 112 Swift tests. Review found that a read-only process opening a parked file during the final Git queries could be missed. A new test reproduced a false removal receipt. At `d777c71`, rechecking activity after the Git proof and checksum walk preserved the recovery copy, stopped the sibling attempt and returned an unverified receipt. A separate injected out-of-space failure left an empty staging directory that made an earlier removal appear unverified. A regression test reproduced that incorrect result. The scanner now retires only its matching empty directory, stops the batch and preserves the earlier verification. Further review reproduced six failures at `44d1496`. The last process scan could outlive evidence for a local or published ref, a sibling link, the checkout root or a nested directory. A refused Git move also left an empty slot that affected sibling verification. The corrected scanner compares on-disk Git and checkout metadata across the final subprocesses and removes only its own empty reservation on a failed move. All six regressions and 39 related tests passed.

**6a final checks** At `b9c8e27`, four more fixture faults reproduced. Changing permissions on the parked root or touching its sibling could invalidate the result after the recovery files were discarded. A no-effect move reporting success could leave an empty slot. Losing publication during the last Git inventory could produce a false success. The scanner now compares the moved root’s metadata and survivor timestamps, checks the reservation independently of the exit code and compares Git evidence through the final inventory. All 77 focused tests passed, including preserved recovery files, sibling verification, and a stopped batch when publication disappeared.

**Sibling verification** At `e16589c` review found two remaining ways an empty staging directory could obscure an earlier result. Both a completed rollback reporting failure and a failed content check after rollback reproduced the issue. Reservation cleanup now checks the original identity on exit from either move. The 79 targeted tests passed. A separate test changed a survivor after the last unlink of the second checkout. Its result stayed uncertain. The CLI can distinguish that empty recovery from a verified sibling using the checkout and private directory identities in its marker. Unreadable or malformed markers keep empty recovery ambiguous. All eight targeted checks passed after this change. The marker has no cleanup authority. Review at `e58d04e` caught a false verification when a single new directory appeared in recovery. The regression failed before the fix. Status now checks the marker for every parked checkout before inspecting the remaining children. Eleven verification tests passed. A further check moved the parked data under another directory and confirmed the checkout remained unverified and the tracked bytes survived. At `c185186` review found that a regular file in another checkout’s marked recovery caused an unrelated false hold. The regression reproduced it. The CLI now checks the identity of directories only after validating the marker. Five focused tests passed with loose files, multiple children and corrupt markers. Process and Git checks cannot lock out concurrent changes. The test remains restricted to disposable fixtures. App integration and live acceptance remain separate.

#### 6b — Connect worktree Review and History

- [x] **Work** After 6a, show exact path, idle evidence, included outputs, independent holds and the scope of **Caches Only**. Count a covered cache once.
- [x] **Verify** Exercise whole checkout, caches only and skipped sibling. Change a checkout after review. Compare receipt, disk and `git worktree list --porcelain` after relaunch.
- [x] **Done** The caches-only path preserves the checkout and branch. A changed checkout is held. Neither approval can silently expand to cover the other action.
- [x] **Receipt** [#22](https://github.com/neonwatty/storage-bar/pull/22) merged as `b701fa4` after independent review and [macOS CI](https://github.com/neonwatty/storage-bar/actions/runs/52536522945) at `75c460d`. The landed tree matched. The signed mixed batch and relaunch agreed with direct inspection. Local checks passed 269 scanner and 119 Swift tests. Live trials remain gated. The PR tracks the [main check](https://github.com/neonwatty/storage-bar/actions/runs/52538293308).

**6b fixture results** On the signed test build at `a851d4e`, **Caches Only** removed one generated directory. The checkout, branch and skipped sibling remained. Whole checkout removed the selected path and registration, preserved both branch tips and left the sibling intact. The app displayed one receipt after relaunch in each case and no claim replayed. A tracked edit made after review caused a hold and survived with the checkout and its cache intact. The test status CLI returned the same outcomes as History. Private copies of all three checkouts matched before each operation. Repeated whole checkout at `c123d6d`, `9daf1cb`, `b61dc4a` and `ef1a6c6` across the scanner corrections. Switching from **Caches Only** back to **Use Worktree** preserved the excluded sibling and counted the selected checkout once. The single approval and receipt matched the direct path and Git checks. These are disposable repositories. No user checkout or installed app was changed.

**6b review** Independent review of [#22](https://github.com/neonwatty/storage-bar/pull/22) found a dropped **Caches Only** selection on passive refresh, mixed targets displayed out of order, overlapping Ready and unverified paths in CLI input, and a History warning that implied a registered path still existed on disk. New tests reproduced the dropped selection and contradictory status. Refresh now preserves unchanged selections under a new approval ID. Contiguous sections follow execution order. The status reader rejects double counting and conflicts in both directions. History describes the latest report without asserting a folder exists.

**Mixed selection** The signed app at `c21a3eb` displayed a whole checkout followed by the sibling’s cache. After one approval, History and the CLI reported both removals in that order, including after relaunch. Direct inspection verified the first checkout and registration gone, both branch tips unchanged and the second checkout intact except for its generated folder. The fresh scan held the primary and the recently changed sibling. The 29 kB estimate had no measurable effect on reported free space. One claim and one receipt remained. Review also exposed two failures outside that walkthrough. An expired predecessor hid all prior selections during refresh, and a malformed receipt could double-count a checkout and its cache. Both failed tests before correction. Unchanged selections now survive expiry under fresh evidence. Each receipt must have nonoverlapping targets.

### Phase 6 acceptance

**Autonomous boundary.** Use disposable Git repositories through verification. The first live checkout needs its own approval. The approved action removes only the registered checkout and its covered generated files. Preserve the branch.

**Definition of done**

- [x] An eligible linked worktree can be removed through its precise Git operation. A worktree that changes after review is held.
- [x] A worktree approval covers its included caches once. **Caches Only** keeps the worktree and limits the action to the selected generated directories.

**Verification**

- [x] Run the app and scanner checks. Use a disposable repository with clean and dirty linked worktrees, an unpublished commit, and a locked checkout. Verify the age boundary and the **Caches Only** path. Change a checkout after approval, then compare its path and `git worktree list --porcelain` with the receipt.

**Receipt.** Signed fixture and independent Git results above. Final review and CI pending. Live enablement depends on fixture evidence and owner-approved targets.

## Phase 7 — Add stopped-container cleanup

**Scope and dependencies.** Apply the verified batch flow to individually approved disposable containers on the identified OrbStack engine. Document how to opt in at creation with `maintenance.disposable=true`. Leave existing containers unchanged.

### Phase 7 PRs

#### 7 preparation — Create Docker test resources

- [x] **Work** Add a repeatable fixture tool in its own PR. Keep CI synthetic. Require explicit selection of the MacBook Air and `--context orbstack` for engine operations. Verify the local socket, engine ID and initial inventory against the private preflight. Refuse a changed engine, unknown resources or name collisions before creating anything.
- [x] **Protect the host** Confirm the engine is running without launching it. Compare the Docker CLI, default context, socket and credential helper with the private baseline before setup, before each mutation and after teardown. Simulate outages, wrong endpoints and engine changes. On drift or an unexpected restart, stop engine operations, preserve evidence and report the difference. Do not restore settings or helpers. Keep a private journal of each intended change before dispatch, then record the observed identity and result.
- [x] **Pull an image** Select a small Docker Official Image for Linux arm64, such as BusyBox. Pin its reviewed digest in the test definition. Check the engine is empty, then run `docker --context orbstack pull --platform linux/arm64 "$repository@$digest"`. Verify the registry digest and local image ID separately. Add a unique test tag and record all references. If the pull fails, report the failure and leave the pull walkthrough open.
- [x] **Create containers** From that exact local image, create and start two uniquely named containers with a run label, `maintenance.disposable=true`, no mounts, no published ports, no network and no restart policy. Run a trivial command that exits successfully. Leave both stopped for review. Record full IDs, image references, labels, status and exact `FinishedAt` in the private manifest.
- [x] **Add controls** In separate cases, include a container without the disposable label, a multi-tag image and a sibling sharing a layer. Use run-owned archives for additional image variants without leaving build cache. Record the full IDs, tags and layer relationships. Keep these cases separate from the [pull walkthrough](#9c--clean-up-a-pulled-image-and-its-containers-in-the-app).
- [x] **Verify** Inspect directly and compare with the scanner. Newly exited containers and newly unreferenced images must be held. Restart one test container and let it exit again. Add a stopped reference to the unreferenced image in a separate case. Verify the changed stop time and broken image history. Recreate clean cases for 7a–9c.
- [x] **Timing** In test builds only, share a controlled clock across scan, review, recheck and verification. Replay independent dated observations for image history. Prove seven-day and 30-day boundaries separately from elapsed-time trials. New fixtures start fresh. Keep real-time proof pending until the interval is observed. Never alter the system clock, backdate engine data, shorten live thresholds or count replay as live proof.
- [x] **Recover** Interrupt setup after Docker succeeds but before recording the returned ID. Reconcile the journal against direct inspection before retrying. Before teardown recheck engine, ownership, full IDs, tags, references and stopped state. Retire only unchanged test objects, containers before images, using exact non-forced operations. Hold anything ambiguous or running. Never remove a volume or use a label as sole authority.
- [x] **Done** Two independent setup and teardown cycles reproduce the expected inventory. Lost ownership or endpoint changes prevent mutation. Fresh inspection matches the original baseline and Docker Desktop routing is unchanged. A leftover or failed inspection keeps teardown open.
- [x] **Receipt** Link the [PR evidence](#pr-receipt-template), sanitized before/after counts, timing method, interruption result and any outstanding resources. Keep the manifest and actual identities private.

**Preparation receipt** [#21](https://github.com/neonwatty/storage-bar/pull/21) merged as `8eb03a7` after five independent review roles and [macOS quality](https://github.com/neonwatty/storage-bar/actions/runs/52518014344) on `0deedfb`. The landed tree matched. The [main check](https://github.com/neonwatty/storage-bar/actions/runs/52519470887) passed. The PR records final verification. Local `make check` passed 160 scanner and 112 Swift tests without skips.

**Preparation evidence** On the first revision, two independent Air cycles each pulled one pinned image and created two disposable containers. Both fresh stops were held. Restart advanced only the selected stop. The first pull exposed a digest repeated as a tag. The tool stopped, a regression test covered the duplicate, and recovery verified the original image without pulling again. The second cycle deliberately interrupted after the first create. Recovery adopted that ID once. A third cycle verified an unlabeled container, multiple tags, two images with a shared layer and a new stopped reference. Each cycle closed with zero images, containers, volumes and build cache. Host checks passed throughout. No engine restart or default routing change. The [fixture tool](../Scanner/scripts/docker-fixtures/README.md) used real time for fresh holds and its own precise teardown. Independent review of [#21](https://github.com/neonwatty/storage-bar/pull/21) identified three gaps in recovery. The corrected fixture at `cb2b5b6` holds a pull without a confirmed response, requires a successful baseline scan before adding a reference and reports the actual next operation after interrupted teardown. Seventeen synthetic tests passed. All three Air cycles were repeated with the corrected tool. The first stop advanced, the second stayed unchanged, the recovered ID matched by role, and the sibling changed from unreferenced to referenced. Three closed journals, no pending operations and an empty engine. A further simulated lost teardown response showed why even a matching bare digest cannot prove ownership across commands. At `899ed30`, 18 focused tests passed. The repeated Air interruption, recovery, restart and teardown cycle closed with no remaining test objects. Controlled time, elapsed intervals and app-driven removal remain separate checks.

#### 7 integration — Connect the test app to OrbStack

**[PR #25](https://github.com/neonwatty/storage-bar/pull/25) follow-up** The [first hosted check](https://github.com/neonwatty/storage-bar/actions/runs/52546879259) flagged the app entry point and 232 related declarations. Keep one unconditional Swift entry point and select the test launch inside it. Repeat strict Periphery and both Release builds. A regression reproduced a container joining between verification and the scanner’s list. The test now confirms the worker stops before inspecting that ID or saving a report. All four binding tests passed. Engine staging also rebuilt a deliberately stale scanner from the previous base. The signed copy contained the current bridge and no daily helper. Repeat the read-only engine check with fresh bindings before adapter delivery.

**Isolation follow-up** At `ed5e000`, disabling background monitoring still left menu and window routes to the managed scanner. Restrict those routes and report events in the test workspace. Stage the dedicated app without its managed scan helper. Verify both disabled and ordinary navigation in Swift tests and inspect a newly signed pair before repeating the engine tests. The ordinary status CLI rejects observations in the future. Compare shifted reports through the status reader with the fixture clock supplied explicitly. The ordinary CLI still uses real time.

**Launch isolation** The first engine variant also compiled the ordinary fixture launch options. The dedicated variant now omits those runners. The staging check rejects an older build that still advertises them. The normal Release retains the existing fixture entry points. Compare the two products after rebuilding.

**Isolation evidence** At `9e498af`, strict lint and all 119 Swift tests passed with no skips or failures. The test workspace refused report navigation from both the routine and sample pages, ignored a newer report and kept the original selection. The ordinary workspace retained its report fallback. Both Release builds passed. Two separately staged test pairs passed deep signature verification. Only the ordinary batch copy included the daily scan helper. Only the engine copy included the synthetic binding and clock entry point. Periphery found no unused code. These packaging checks did not launch either app or use an engine. Repeat the signed engine readback with the integrated revision.

**Peer refusal** At `15bbe99`, both separately signed test copies repeated the zero and seven-day readback. The engine, exact IDs, timestamps and held reference matched all observations. On private copies, a foreign registration and a swapped worker both failed without creating an observation or a claim. Restoring the original worker restored the expected manifest and signature. Staging also refused the earlier engine product containing alternate fixture runners. The operator restored the empty engine. No GUI approval, removal or elapsed-time trial is claimed.

**Recheck on the Air** The integrated build at `231aad9` repeated the signed checks after isolation changes. Both app and worker signatures and all staged component hashes matched. The test app held both fresh exits and showed both eligible at a simulated seven days. Both full IDs, raw times and the held image matched the original engine. Neither pair created a claim. The fixture operator restored the empty baseline and confirmed unchanged host routing. Repeat after adapter integration.

- [x] **Work** After fixture preparation, stage a separately identified test app and paired worker with private reports, policy, lock and approval journal. Bind the pair to one run, its manifest, exact socket and engine ID. Allow only recorded test targets. Share the controlled clock across scanner, app and worker. Keep this clock and test registration out of the Release package.
- [x] **Verify** Inspect the signed components and run a read-only scan against the new containers. Compare IDs, timestamps and holds with Docker. Reject a foreign manifest, wrong peer, changed endpoint, missing clock or unlisted target before dispatch. Simulate failures without redirecting Docker. Verify the ordinary app cannot accept these test inputs.
- [x] **Done** The test build reads the designated engine and private history without touching everyday reports or jobs. The failure cases leave the engine unchanged. Repeat these checks after integrating each adapter for 7b, 9b and 9c.
- [x] **Receipt** Link the [PR evidence](#pr-receipt-template), test build identity, clock checks and refusal results. This proves the test setup only.

**Read-only integration evidence** At `e5a113f`, 185 scanner tests passed. Three new tests covered fresh and shifted observations, missing clocks, a foreign binding, endpoint drift, unknown resources, registration mismatch and injected request fields. Two separately signed [fixture pairs](../Scanner/scripts/docker-fixtures/README.md#paired-read-only-scan) on the Air used the native app’s headless readback, XPC, worker and review decoder. Signatures and component checksums matched. The app found two stopped containers and one held image, with zero eligible containers at real time and two at a simulated seven days. Engine, full IDs and raw stop times matched direct inspection in both private reports. No used claim appeared. Tool teardown restored the empty engine with unchanged routing. This verifies read-only integration. Repeat with the container and image adapters before app acceptance. Elapsed-time trials and GUI actions remain open.

**Integration receipt** [#25](https://github.com/neonwatty/storage-bar/pull/25) merged as `4c71404`. The [corrected check](https://github.com/neonwatty/storage-bar/actions/runs/52560764312) passed at `8093ce9` after five independent reviews. The landed tree matched. The PR tracks the [main check](https://github.com/neonwatty/storage-bar/actions/runs/52562482519). Local checks passed 276 scanner and 124 Swift tests without skips. Both Release builds passed. Both signed pairs repeated the read-only Air scans at this revision. Exact stops, IDs, engine and the held image matched. Neither scan consumed a claim. Teardown restored the empty baseline and routing stayed unchanged.

#### 7a — Prove stopped-container removal

**7a timing PR** First correct the read-only eligibility calculation. Keep the exact Docker stop on the reviewed entry. Verify a one-nanosecond change at the seven-day boundary and after a second exit, including a changed stop within the same millisecond. Missing, invalid and future times must hold. The separate execution PR requires the fixture tool and authorized test engine.

- [x] **Work** Use the [fixture tool](#7-preparation--create-docker-test-resources). Verify the actual Docker endpoint and engine ID before and after each test. Refuse an unknown or changed engine.
- [x] **Verify** Preserve Docker stop-time precision across inventory and recheck. Test seven days minus one nanosecond, exactly seven days, plus one nanosecond, future and missing values. Cover a restart followed by a new stop.
- [x] **Done** Require `maintenance.disposable=true`, exited state, no mounts and no restart policy. Recheck the exact ID, state, engine and latest stop immediately before removal. Verify exact ID absence on the same engine. A restart, replacement or new mount leaves that target untouched. Never stop a running job or remove a volume.
- [x] **Receipt** [#26](https://github.com/neonwatty/storage-bar/pull/26) merged as `4ee32a1`. After the recovery fix, all five review roles found no remaining issue at `c6698e7`. Local checks passed 290 scanner and 124 Swift tests with no failures or skips. [PR CI](https://github.com/neonwatty/storage-bar/actions/runs/52564009050) passed, the landed tree matched and the PR tracks [main CI](https://github.com/neonwatty/storage-bar/actions/runs/52565876955).

**Timing evidence** At `db73f20`, 26 focused checks passed. The checkout scanner held a stop one nanosecond too young and accepted the exact boundary and one nanosecond beyond it. Future, missing and invalid times held. A second exit within the displayed millisecond invalidated recheck. On a verified empty Air engine, the fixture tool pulled one pinned image and ran two disposable containers. Each scanned full ID and raw timestamp matched direct inspection, both before and after restarting one container. Only that stop changed. Both fresh stops stayed held. Tool teardown returned the engine to zero images, containers and volumes. No host setting changed. This proves timing and fresh holds only. Actual elapsed days, removal and app verification remain open.

**Independent boundary check** At `e48e989`, 28 focused scanner tests passed. A separate in-memory check compared the scanner with integer nanosecond arithmetic for 7, 14 and 30 days. All 180,108 comparisons agreed, including one nanosecond early, the exact deadline and one nanosecond beyond it. All 96 invalid inputs and 12 future stops stayed held. This check read no Docker data.

- [x] **Timing receipt** [#23](https://github.com/neonwatty/storage-bar/pull/23) merged as `49fe86c` after independent review and [macOS CI](https://github.com/neonwatty/storage-bar/actions/runs/52540790341) at `914e4df`. The landed tree matched. The independent comparison matched 180,108 cases. The verified checkout preserves raw Docker timestamps. The installed version remains unchanged. The PR tracks the [main check](https://github.com/neonwatty/storage-bar/actions/runs/52542323735).

**7a execution PR** The [private container worker](../Scanner/scripts/docker-fixtures/README.md#private-container-review) checks the original fixture inventory, clock and engine before accepting an ordered selection. It records intent, rechecks the exact stop and claim, and removes one full ID at a time without force. Success requires the expected reply and an independent inventory showing only that ID gone. The ordinary scanner cannot apply these test entries.

**Execution evidence** At `67fc8b5`, 33 focused synthetic checks passed across the Docker fixture suites. After building the scanner, run `node --test Scanner/test/docker-*.test.mjs` from the repository root. A restart held only the changed target. A late mount or revoked claim stopped dispatch. Lost replies and engine drift after dispatch left the result unverified, stopped the batch and required inspection without replay. An earlier verified removal survived a later refusal. Full checks, review and CI belong in the PR receipt. The [7b walkthrough](#7b--connect-container-review-and-history) records the later app-approved removal on the test engine. No elapsed-time or live trial is claimed here.

**Late restart check** At `54d7dfc`, simulating a second `/bin/true` exit during the final engine check reproduced an incorrect `removed` result. At `8a918d0`, the worker repeated the exact container inspection after that check and returned `held`, cleared pending intent and issued no removal. All 34 synthetic Docker tests passed, including wrong-engine, expiry and revoked-claim cases. Scanner lint, formatting and type checks passed. Docker inspection and removal remain separate requests. A restart and exit between the last inspection and removal can still escape detection. Keep other clients from modifying the fixtures during the Air walkthrough.

**Adapter recheck** On the tree from `ced2bb7`, 17 focused tests passed including the list guard from #25. The adapter held a stop changed during the final engine check, preserved the first verified result after later drift and refused to replay an ambiguous operation. Local checks passed 289 scanner and 124 Swift tests without skips. The separate app walkthrough belongs to 7b. The PR records independent review and hosted checks.

**Recovery check** Independent review of [#26](https://github.com/neonwatty/storage-bar/pull/26) found that inspecting an interrupted setup before resuming it could prevent the worker from scanning the completed run. A regression at `1adcb85` reproduced the failure after a lost response to the first start. The worker now starts from the first observation marked complete for the setup phase. The partial state still cannot bind. After recovery and resume, the scan returns both exact IDs without further effects.

#### 7b — Connect container Review and History

- [x] **Work** After 7a and [test app integration](#7-integration--connect-the-test-app-to-orbstack), display stop age, hold reasons and exact selection. Document [opt-in at creation](scanner.md#stopped-containers). Exclude running-job stop proposals from removal.
- [x] **Verify** In the app, review two eligible disposable containers. Restart one and let it exit again before the final recheck. Click **Clean 2 items** for the original selection. Compare History with independent inspection of both IDs on the original engine.
- [x] **Done** Only the unchanged container is removed. The restarted item is held, History reflects both, and a disconnected engine cannot report success.
- [x] **Receipt** [#27](https://github.com/neonwatty/storage-bar/pull/27) merged as `16e658d`. Review caught an inaccurate hold message and an unsupported container outcome in the status reader. Both regressions failed before correction. At `e96149d`, 294 scanner and 132 Swift tests passed without failures or skips. All five independent review roles cleared the revision, [PR CI](https://github.com/neonwatty/storage-bar/actions/runs/52567473204) passed and the landed tree matched. The PR tracks [main verification](https://github.com/neonwatty/storage-bar/actions/runs/52568994614).

**7b fixture evidence** At `9795b0d`, 124 Swift and 216 scanner tests passed. The fixture review shows the full ID and completed days since exit. Synthetic cases covered a changed stop, skipped IDs, unavailable replies and a mixed receipt. History retained the ordered outcomes after reopening, and the original approval could not dispatch again. The PR receipt will record the integrated checks, independent review and CI.

**Air readback** At `c930f7f`, the signed app and worker scanned two test containers and one image without GUI input. Neither fresh exit qualified. With the test clock seven days ahead, both qualified. After restarting one and letting it exit, only its unchanged sibling qualified. The IDs and exact stops matched direct inspection. The harmless remote menu check failed, so no approval or app removal was attempted. The operator verified fixture teardown separately. The next walkthrough used new fixtures after remote control passed.

**7b app walkthrough** At `37aa3b3`, local checks passed 292 scanner and 131 Swift tests without skips. The signed Air build held both fresh exits. Both full IDs became ready at a simulated seven days. With the original review open, the operator restarted only the first test container and let it exit. Docker confirmed the exact stop changed and the second stop did not. One **Clean 2 items** click produced one receipt. History and the status reader agreed on the held first ID and removed second ID. Direct inspection found only the first container and its image. Relaunch preserved one spent claim and one receipt with nothing ready. Separate fixture teardown restored the empty inventory. The later recovery fix concerns partial setup observations. This walkthrough used a complete setup from the start.

### Phase 7 acceptance

**Autonomous boundary.** Run fixtures on an isolated test engine. The first live pilot names only the approved container IDs and engine. Volumes and running containers stay outside scope.

**Definition of done**

- [x] Eligible stopped containers can be removed by exact ID. A restart, attached data, or engine change holds that item.
- [x] The receipt reports verified targets and current holds individually.

**Verification**

- [x] Run the app and scanner checks. Test a Docker timestamp just inside the threshold with nanosecond precision, the exact threshold, a future timestamp, and a missing timestamp. Only the exact threshold qualifies among these cases. On an isolated engine restart one of two approved stopped fixtures and confirm the other is the only removal. Check a wrong engine and a mounted fixture.

**Receipt.** The checkout passed the nanosecond boundary and synthetic removal checks. Signed readback confirmed the changed stop on the test engine. The [signed walkthrough](#7b--connect-container-review-and-history) verified one app removal and one changed stop. Real elapsed time and the owner-approved live trial remain open. The installed scanner is unchanged.

## Phase 8 — Prove Docker image eligibility

**Scope and dependencies.** This read-only work can start alongside 5D. Use durable daily observations from the same engine and the planner's effective image policy. Publish eligible and held entries through the read-only report.

### Phase 8 PRs

#### 8a — Prove the observation chain

- [x] **Work** Replay dated reports first. Reconstruct the full interval from independently dated same-engine records and stable image IDs. Reject a carried start earlier than the evidence. Keep manual and daily results consistent.
- [x] **Verify** Test one observation claiming 30 days, a gap of 36 hours and just over it, non-advancing or missing time, an engine change, a missing image and a reference from a stopped container. Verify the 30-day boundary at ±1 ms.
- [x] **Done** Only a complete, unreferenced interval reaching the minimum qualifies for review. Publish the reason and any unknown size through the read-only report. Broken continuity resets or holds the interval. No image action is authorized.
- [x] **Receipt** [#20](https://github.com/neonwatty/storage-bar/pull/20) merged as `be2f7d5`. Five independent reviewers found no remaining issues at `22df66f`. Local checks passed 181 scanner and 112 Swift tests, zero skips or failures. [PR CI](https://github.com/neonwatty/storage-bar/actions/runs/52521847922) passed and the landed tree matched. The [main check](https://github.com/neonwatty/storage-bar/actions/runs/52522695726) passed. The PR records final verification.

**8a progress** After [#20](https://github.com/neonwatty/storage-bar/pull/20) review, the read-only scanner passed all 180 scanner tests including 34 focused replay, review and sample checks on top of #21. Changed evidence has its own hold reason. Paused containers retain the prior running observation. CLI tests verify Docker call logging with a positive control, and a legacy container fixture includes a matching entry. Both manual entry points use one observation instant through a Phoenix midnight. Replaying a saved plan can only narrow the original decision. A lost same-day file, a future publication and an image missing its container evidence cannot promote a hold. The configured archive also works with a date-named external manual plan. The saved review now follows the scan date even after a later publication. Inconsistent dates or container observations cannot extend the interval. Explicit file read failures stop the manual CLI. Consecutive dated observations now decide image review. An unsupported carried date, missing day, unreadable observation, stopped reference or engine change cannot extend the interval. A report may offer review with unknown size. It cannot dispatch removal. A subsequent review found that losing one archive day could silently shrink verification to the remaining candidate. The new two-image regression test requires the whole check to stop and verifies that one explicit, fully supported ID remains checkable. All 35 focused tests passed. The instructions now distinguish the checkout from installed tools. The app needs 8b to display review-only candidates separately. Elapsed-time trials remain open.

#### 8b — Show image evidence if the current report view needs changes

- [x] **Work** Use 8a reports to compare qualified, held and unknown-size entries against the planner. Expose observed time without implying a known creation or last-use date.
- [x] **Verify** Open each synthetic report in Release. Confirm exact reason, unknown estimate and no actionable image selection.
- [x] **Done** The view agrees with the report. If the existing view passes, attach the walkthrough to 8a and record 8b as unnecessary.
- [x] **Receipt** [#24](https://github.com/neonwatty/storage-bar/pull/24) merged as `ce0ab27` after independent review and [macOS CI](https://github.com/neonwatty/storage-bar/actions/runs/52544943551) at `74d8b69`. The landed tree matched. The signed walkthrough showed read-only eligibility and an unknown estimate. Old removal labels stay held. No image action is available in this view. The PR tracks the [main check](https://github.com/neonwatty/storage-bar/actions/runs/52546496686).

**8b fixture receipt** The signed, isolated Release at `222fe82` displayed one image ready for review with an observed start and unknown size. A stopped container, the image it referenced and a second image short of 30 days stayed held. The report gave the hold reasons and offered no **Clean** action. The report view and tests were unchanged at `f774c21`. A follow-up compatibility check reproduced an older scanner’s image removal label entering the daily Ready count. The report view now holds those entries pending a new history check. The badge reflects image review candidates as of the scan. Daily Reports displays the supplied decision without authenticating the scanner or replaying the archive. The scanner verifies the dated history. A new regression reproduced one ID appearing in both lists. The view now groups duplicate image IDs and gives a hold precedence in either order while preserving the raw report. The delivery agent will record independent review and CI in the PR. Live observations remain separate.

### Phase 8 acceptance

**Autonomous boundary.** Use replayed reports for policy decisions. Any authorized observation on a live engine is read-only. Image removal remains gated on Phase 9.

**Definition of done**

- [x] An image becomes ready only after the required history of being unreferenced on the same engine. A reference from a stopped container, an observation gap that breaks policy, or an engine change holds it.

**Verification**

- [x] Run the scanner checks one tick before, at, and after the 30-day review boundary. Confirm a single observation, a stopped-container reference, an engine change, and a broken history cannot inherit earlier time. Open the report in the app and verify the reason is visible.

- [x] **Preliminary replay** Check elapsed-time boundaries and broken observation sequences with synthetic images. Keep live observations and removal outside this PR.
- [x] **Before enablement** Verify the entire dated chain independently of the carried start time. Reject a claim older than the available evidence.

**Receipt.** Tests at `440d4b4` passed isolated `make check` with 95 scanner and 89 Swift tests. Replays covered 30 days ±1 ms, the 36-hour gap boundary, missing images, stopped containers and engine changes. A separate synthetic probe exposed a gap. A single prior row first seen yesterday could carry a 30-day start time into review. The 8a checkout now rejects that isolated claim. The installed scanner remains unchanged. No live Docker access or action.

## Phase 9 — Add verified image cleanup

**Scope and dependencies.** Use proven Phase 8 entries. Bind each approval to the current engine, exact image identity, and agreed tag effects.

### Phase 9 PRs

#### 9a — Bind removal to the image and its tags

- [x] **Work** Require 8a proof and the isolated engine checks from 7a. Bind the engine, exact image ID, every tag and repository digest reference, expected effects and container references to the approval.
- [x] **Synthetic checks** Use disposable multi-tag and shared-layer fixtures. Recheck immediately before acting. Add a stopped-container reference, change a tag or replace an image after approval. Simulate an engine change. Record partial effects if removal stops between references.
- [x] **Late changes** Move an approved alias to a sibling or add a stopped reference during the last checks. Expect zero removal attempts. Reassign a tag after survivor inspection or interrupt a digest lookup. Expect an unverified receipt and a pending intent.
- [x] **Engine checks** Recreate the [test images](#7-preparation--create-docker-test-resources) for each independent case. Inspect each approved operation and the surviving image directly on the original engine.
- [x] **Done** Changed cases hold. If removal would require force, hold and report it. Verify absence of the original ID and every approved reference on the same reachable engine. A removed tag alone, an unavailable engine or a remaining image never counts as verified removal.
- [x] **Receipt** Add the [PR evidence](#pr-receipt-template) for 9a and link the final checks.

**9a engine reply check** At `440d1cc`, the empty test engine returned an exact missing-image error for each of four separate inspections covering an ID, a tag and two digest references. The test worker’s parser accepted each reply. The engine ID and host settings matched before and after. This checks the parser only. The signed app check below covers an actual test removal.

**9a fixture receipt** At `0b4c355`, 49 focused Docker checks passed on synthetic inventories. The [image test provider](../Scanner/scripts/docker-fixtures/README.md#private-image-review) and image tests were unchanged at `8760586`. Tests covered a surviving shared-layer sibling, changed references, a force refusal, a partial untag, a lost response and loss of the engine. A partial change stayed unverified. Recovery inspected the intent without repeating removal. Only the test worker accepts these operations. The PR tracks independent review and CI.

**9a regression receipt** On `e73360d`, a moved alias allowed three removal attempts, a late reassignment passed verification and a force refusal after untagging lost its reason. The [regression tests](../Scanner/test/docker-image-guards.test.mjs) now confirm that the worker checks the container list and resolves the exact target after the engine guard, then checks approval. Completion and recovery require an explicit missing-image response for the full ID, every tag and every repository digest on the pinned engine. A refusal after an untag stays unverified with `partialImageRequiresForce`. The worker never retries with force.

From `Scanner/`, `npm run format:check`, `npm run lint` and `node --test 'test/docker-*.test.mjs'` passed with 57 synthetic tests. The Air check below confirmed the Docker CLI’s missing-image replies. Reserve the test engine exclusively throughout the run. Docker inspects and removes in separate calls, so another writer can still change a tag between calls.

**9a engine verification** The signed test app at `fe4f6cb` exercised this adapter with two independent sets of fixtures and a simulated clock. A new stopped reference held the selected image before dispatch. Direct inspection confirmed both images and both stopped containers remained. A fresh case removed only the selected multi-tag image. Each of its two tags, two repository digests and full image ID returned an explicit miss on the same engine. The sibling retained its identity, references and shared layer. The operator separately retired the survivors and verified the empty baseline after each case. A later change limits recovery to complete setup observations. Both cases began from complete setups. No live cleanup or real elapsed time is claimed.

**9a delivery** [#28](https://github.com/neonwatty/storage-bar/pull/28) landed as `6a912de` with the reviewed tree. [PR checks](https://github.com/neonwatty/storage-bar/actions/runs/52570804984) passed. The [main check](https://github.com/neonwatty/storage-bar/actions/runs/52572463797) is tracked in the PR receipt. Local checks passed 318 scanner and 132 Swift tests with zero failures or skips, strict lint, Release and Periphery. Independent validation confirmed the fixed-offset app could not use the advanced clock. The revised worker instructions passed all 24 image tests. Five independent reviewers cleared the updated diff. The matching signed interface follows below.

#### 9b — Review image effects and receipts

- [x] **Work** After 9a show tag consequences and unknown reclaim estimates. Keep unproven images out of executable batches.
- [x] **Verify** Test selection, a late reference, lost response and a fresh scan. Compare image and tag inspection to History and confirm other images sharing layers survive.
- [x] **Done** The receipt distinguishes verified absence from uncertainty and never promises the sum of shared layer sizes.
- [x] **Receipt** Add the [PR evidence](#pr-receipt-template) for 9b and link the final checks.

**9b scan receipt** At `eb0580e` the signed native test app ran `--check-test-scan` on the MacBook Air at zero offset and on either side of 30 days. The private record contains 34 independent engine scans, including 29 daily observations, for two images with three tags and a shared layer. The checks matched the binding, engine, IDs, tags, digests, layers, absence of container references and dated history. Both images stayed held 118,505 ms and 110,758 ms before their thresholds. Both qualified for review 1,509 ms and 17,860 ms after their thresholds. Only the test clock advanced. Real elapsed time remains unproven.

**9b partial removal** The History test first reproduced a missing explanation for a force refusal after a tag was already removed. At `055cead`, all 138 Swift tests passed. History now reports the earlier tag change and explains why removal stopped. This remains an unverified result. A new attempt requires a new review.

**9b signed app verification** With the paired app at `fe4f6cb`, adding a stopped reference after review held the selected image. The app showed that a fresh scan was unavailable after the fixture changed. Direct inspection confirmed both images and both references remained. On a new run, the test app showed two eligible images and an unknown estimate. One approval removed the selected image with two tags and two digests. The receipt and a fresh scan agreed with direct inspection of the missing references and surviving shared layer. Both runs used a simulated clock. The operator separately retired the surviving fixtures.

The [signed app walkthrough](../Scanner/scripts/docker-fixtures/README.md#signed-app-walkthrough) requires this interface. A scan with an invalid fingerprint, reversed offset or stale timestamp cannot advance the app clock. Live image cleanup stays disabled.

**9b recovery and status checks** A simulated relaunch reproduced a journal completion date before the interrupted start. Recovery now uses the latest recorded batch event as a lower bound when the fixture clock has yet to refresh. The attempted item stays unverified. The CLI rejects conflicting tag or digest ownership in a single inventory and rejects a receipt that combines an image with another item. A held approval after a late reference now has a separate unavailable-rescan test from the ordinary referenced-image display case. All 24 focused Swift and 20 status tests passed.

**9b delivery** [#29](https://github.com/neonwatty/storage-bar/pull/29) landed as `026c4f6` with the reviewed tree. [PR checks](https://github.com/neonwatty/storage-bar/actions/runs/52574216286) passed. The [main check](https://github.com/neonwatty/storage-bar/actions/runs/52576429348) is tracked in the PR receipt. Local checks passed 323 scanner and 142 Swift tests with zero failures or skips, strict lint, Release and Periphery. Five independent reviewers cleared the recovery, reference and receipt changes.

#### 9c — Clean up a pulled image and its containers in the app

**Scope** After 7b, 8a and 9b, run one uninterrupted test on the MacBook Air. Use the [fixture tool](#7-preparation--create-docker-test-resources) for setup, the [paired test build](#7-integration--connect-the-test-app-to-orbstack) for cleanup and Docker for independent verification. Carry the same engine and object identities through the whole walkthrough.

- [x] **Set up** Pull the pinned image and run both containers to completion. Click **Scan Now**. Confirm both are held by age and the image is held by both stopped references. Check the IDs against the manifest.
- [x] **Clean the containers** Advance only the test clock to seven days after the later stop. Scan again. In **Quick Review**, skip one container and click **Clean 1 item**. Verify only the selected ID is absent. The skipped container still holds the image. Rescan and approve the other container separately.
- [x] **Start image history** Confirm both container IDs are absent. Save the first complete scan with zero references in the test's dated archive. This starts the image clock. Verify the image is still held. Save daily observations through 30 days, checking just before the threshold. Advance the test clock strictly between observations, including the threshold scan and subsequent rechecks. Do not count time spent referenced.
- [x] **Clean the image** At the threshold, use **Scan Now** and review the exact ID, tags and repository digest references. Cancel once and verify the image remains. Review again and click **Clean 1 item**. Verify the image ID and every approved tag and digest reference are absent on the same reachable engine.
- [x] **Done** Before any teardown, compare direct Docker inspection and a fresh inventory with all three successful app receipts. Relaunch and verify History persists, no action repeats and the original empty baseline is restored. A missing object on an unreachable engine, a removed tag alone or cleanup by a script cannot pass this test.
- [x] **Receipt** Link the [PR evidence](#pr-receipt-template), the three decisions and outcomes, timing method, before/after counts and any recovery. If interrupted, preserve evidence and record any manual teardown separately. Keep the walkthrough pending until it passes end to end. Live trials still require real elapsed time and separate approvals.

### Phase 9 acceptance

**Autonomous boundary.** Require Phase 8 evidence and isolated-engine verification before presenting exact IDs and tag effects for the first live trial.

**Definition of done**

- [x] An eligible image can be removed through an exact-target operation. A newly referenced, retagged, or replaced image is held.
- [x] Verification distinguishes an absent image from a changed tag or a still-present image.
- [x] The [9c walkthrough](#9c--clean-up-a-pulled-image-and-its-containers-in-the-app) proves the app removed the two containers and their pulled image in separate approved batches.

**Verification**

- [x] Run the app and scanner checks. Use disposable images sharing a layer, a multi-tag fixture, and a stopped-container reference. Add a reference or change a tag after approval and verify the hold. Compare the reported result with direct image inspection.

**9c signed walkthrough** The signed test pair at `1213bf9` used one binding on the Air with verified remote menu control. The initial inventory had zero images, containers and volumes. Setup pulled the pinned image and ran both disposable containers to completion. The first app scan held both stops by age and the image by reference. Direct inspection agreed with the manifest.

| App decision | Independent check on the same engine |
| --- | --- |
| At seven simulated days, skip the second container and confirm the first. | Only the first ID was absent. The skipped stop still held the image. |
| Rescan and confirm only the remaining container. | Both IDs were absent. One image remained and the first complete scan without references started its clock. |
| Cancel image review, then review the same ID, tag and two digests and confirm once. | Cancellation left all four names intact and two receipts. After confirmation all four returned explicit missing-image replies. The app reported one removal with unknown reclaimed space. |

The private archive retained 42 observations. Daily checks continued through day 29. The image stayed held 118,590 ms before the threshold and qualified 1,421 ms after it. Only the test clock advanced. Relaunch showed nothing to clean and three separate single-item removals in History. CLI status agreed, the three claims remained spent and no operation repeated. Read-only inspection closed the run with zero containers, images or volumes and unchanged routing. There was no scripted teardown. The separate shared-layer controls used their own inventories and teardown. Real elapsed time and all live cleanup remain pending.

At `57be155` a replay of the final Air status at its recorded observation time matched all three separate outcomes. This checked the updated reader against the original evidence.

**9c delivery** [#30](https://github.com/neonwatty/storage-bar/pull/30) landed as `a02b073` with the reviewed tree. [PR checks](https://github.com/neonwatty/storage-bar/actions/runs/52576927884) passed. The [main check](https://github.com/neonwatty/storage-bar/actions/runs/52578595931) is tracked in the PR receipt. Local checks passed 323 scanner and 142 Swift tests with zero failures or skips, strict lint, Release and Periphery. Independent correctness, test and documentation reviews found no blocking issues. The evidence covers isolated verification. Live trials remain open.

## Phase 10 — Edit cleanup rules in Settings

**Scope and dependencies.** Wire the fixture Settings layout to the planner's effective rules. Use the same policy interface for built-in thresholds and supported protections.

### Phase 10 PRs

#### 10a — Unify effective policy and validation

- [x] **Work** Compare manual, daily, worker and legacy CLI policy resolution. Preserve the configured seven-day worktree value and distinguish it from the unconfigured default. Validate the worktree floor against the generated-output rule.
- [x] **Verify** Use a private fixture store. Round-trip thresholds and protections. Test invalid values, partial writes, stale versions and recovery. Cover automated activity and the human or unknown activity floor.
- [x] **Done** All consumers resolve the same effective values and fingerprint from a saved fixture policy. An invalid write preserves the previous usable policy.
- [x] **Receipt** Add the [PR evidence](#pr-receipt-template) for 10a and link the final checks.

**10a fixture proof**

- [x] [Saved policy tests](../Scanner/test/saved-policy.test.mjs) preserve the standard 30-day default and the machine’s seven-day override. The private copy starts from the effective values. It restores custom protections without changing the built-in paths. A partial write, interrupted rename, competing writer, stale revision or malformed edit leaves the previous settings usable.
- [x] [Workflow tests](../Scanner/test/policy-workflow.test.mjs) compare saved values, fingerprints and eligibility across the manual CLI, dated publisher and both worker modes. A nine-day automation rule keeps the 14-day human and unknown floor. The tests cover one millisecond below, at and above each limit. Old reviews stay held after restoring the rules. Fresh worker and legacy adapter rechecks agree when a fixture cache is already absent.
- [x] At `21904d4`, `make scanner-check` passed formatting, lint, type checks, build and 165 tests on Node 24.16.0. The delivery PR tracks the integrated checks, independent review and macOS CI.

**Rollout constraint.** The [policy interface](../Scanner/src/maintenance/policy.ts) produces a versioned document. Only the [fixture store](../Scanner/test/policy-fixture.mjs) writes it. The installed launchers still adjust the raw config for scans. The legacy CLI needs the effective config supplied explicitly, while the pilot and batch workers apply the override on every legacy read. Consolidating those installed paths requires separate approval.

**10a delivery** [#31](https://github.com/neonwatty/storage-bar/pull/31) landed as `37448cd` with the reviewed tree. [PR checks](https://github.com/neonwatty/storage-bar/actions/runs/52579099918) passed. The [main check](https://github.com/neonwatty/storage-bar/actions/runs/52580259551) is tracked in the PR receipt. Local checks passed 328 scanner and 142 Swift tests with zero failures or skips, strict lint, Release and Periphery. Independent reviewers cleared the final revision. The PR records findings, resolutions and the native review limitation.

#### 10b — Make Settings reflect scanner rules

- [x] **Work** Bind Settings to the proven interface. Preserve the installed seven-day worktree value when consolidating the override. Show effective values, editable options and protections. Keep unsupported image timing unavailable. Offer **Scan Now** after a change.
- [x] **Verify** Change a rule during review, then compare manual and dated scans, last recheck and UI. Restore the fixture policy and verify it survives relaunch.
- [x] **Done** Affected approvals are stale immediately. Only newly scanned eligibility is actionable. The installed policy stays untouched.
- [x] **Receipt** Add the [PR evidence](#pr-receipt-template) for 10b and link the final checks.

**10b signed rehearsal** On the separately staged policy build at `ae6f898`, the app showed seven days for automated caches, 14 for other caches, seven each for worktrees and stopped containers, and 30 for image review. The time controls were inspected without changing their values. Protecting one of two disposable caches invalidated the review and CLI status until **Scan Now**. The new review showed one ready and one held. The protection survived relaunch. Restoring the original rule and scanning returned two ready items. Both projects matched their backups and no claim or receipt appeared.

**10b integration** At `d7cc484`, `make scanner-check` passed all 313 tests with the pinned runtime. `make lint test` passed strict lint and 140 Swift tests. Both suites had zero failures or skips. `make dead-code` passed the ordinary Release build and Periphery. The engine test configuration also built in Release. Policy edits are refused with worktree, container and image bindings. Policy and engine rehearsals share the block on everyday report navigation and events.

**10b integrated rehearsal** At `6dc0d47` the signed policy app raised automated caches from seven days to eight and raised the worktree floor to match. Protecting the first cache retired the observation and CLI availability. A new scan showed one held and one ready. The CLI, manual and dated scans agreed with the worker. Relaunch preserved both edits. Restoring the original values, rescanning and relaunching returned both caches to Ready with a new policy revision. Both projects matched their backups. No claim or receipt appeared. The installed policy and job stayed unchanged.

### Phase 10 acceptance

**Autonomous boundary.** Use a fixture policy store for writes and recovery tests. Changing the installed policy requires authorization for the named settings and a record of the previous values.

**Definition of done**

- [x] An accepted rule edit affects the next report and makes affected approvals stale. Invalid input leaves the previous policy in force. The owner can see the effective values the scanner uses.

**Verification**

- [x] Run the app and scanner checks. Change a threshold and a protection in fixtures, then compare the effective policy and eligibility after both a manual and a dated scan. Verify that final recheck uses those same values. Try a cache threshold below the planner minimum, a worktree threshold below its required floor, and a policy change during review.

**Receipt.** Flagging a rule edit and moving an item to Held after a rescan passed in Sample Data at `4ddb15a`. The signed fixture and planner checks above cover a saved policy. Installed changes remain gated.

**10b delivery** [#32](https://github.com/neonwatty/storage-bar/pull/32) landed as `e7b06d8` with the reviewed tree. [PR checks](https://github.com/neonwatty/storage-bar/actions/runs/52581513630) passed. The [main check](https://github.com/neonwatty/storage-bar/actions/runs/52583154567) is tracked in the PR receipt. Local checks passed 330 scanner and 147 Swift tests with zero failures or skips, strict lint, Release and Periphery. Review reproduced hidden History when the worker was unavailable on relaunch. The app now restores local receipts before refreshing policy. The corrected fixture retains a protected row and verifies its Held reason in Review and published status. Both regressions failed first and all 27 focused tests then passed. The PR records final review and the native model limitation.

## Phase 11 — Manage the daily scan schedule

**Scope and dependencies.** Edit the existing daily job through a supported scheduler interface after the shared lock is deployed.

### Phase 11 PRs

#### 11a — Prove single-job scheduling and rollback

**Scope** Use the Phase 2 scan lock, one test identity and private scanner inputs. Keep the scheduler driver out of the shipped app. The installed job and its reports stay untouched.

- [x] Validate the saved job, loaded calendar and Phoenix time zone in fixtures. Reject a stale or foreign job without writing.
- [x] In fixtures, restore the previous definition and registration on a failed replacement and report any unverified recovery. Race two requests for the same day with a manual scan and expect one dated archive.
- [x] Run `make check` on the integration revision and record the full results.
- [x] On the Air, capture the baseline, change the time, disable, re-enable, inject a failure and compare restored readback. Record the private evidence reference and remove the temporary registration.

- [x] **Work** Confirm the shared scanner lock and capture an isolated copy of the existing job, time zone, next trigger and previous configuration. Verify the identity is test-only.
- [x] **Verify** Change the time, disable and re-enable in isolation. Simulate a failed update and restore the previous schedule. Race a manual scan with a scheduled run.
- [x] **Done** One enabled trigger creates at most one dated publication for the scheduled occurrence. No duplicate job or overlapping scan. If the interface already suffices, attach this proof to 11b.
- [x] **Receipt** Add the [PR evidence](#pr-receipt-template) for 11a and link the final checks.

**Local receipt** At `9feab3d`, `make lint` and `make test` passed with 118 Swift tests and zero skips. The [development driver](../scripts/schedule-fixture/README.md) compiled under Swift 6. Only a synthetic registry ran. From `Scanner/`, `npm run build` and `node --test test/schedule-occurrence.test.mjs test/maintenance-scan-lock.test.mjs` passed all 10 tests. Both scheduled requests waited for Scan Now, then one published and the other found the existing report. The delivery PR tracks the integrated checks, independent review and CI.

**Air receipt** At `4008d94`, the temporary job started absent with a 09:30 Phoenix test definition. The driver enabled it, moved it to 05:44, disabled it and re-enabled it. A failed load at 11:00 restored the previous calendar and registration. The scheduler fired once at 05:44. The sole dated report arrived five seconds later with zero entries and issues. Direct service inspection showed one run and exit zero. Readback identified tomorrow’s next trigger. Restoration matched the original plist checksum and disabled state. The final absence check matched the initial result. The private test record retains the trigger, driver and report evidence. The job had no repositories, Docker access or login persistence.

**11a delivery** [#33](https://github.com/neonwatty/storage-bar/pull/33) landed as `b847357` with the reviewed tree. [PR checks](https://github.com/neonwatty/storage-bar/actions/runs/52587392367) passed. The [main check](https://github.com/neonwatty/storage-bar/actions/runs/52589040468) is tracked in the PR receipt. Local checks passed 331 scanner and 157 Swift tests with zero failures or skips, strict lint, Release and Periphery. Review caught an edit racing inventory, incomplete runtime and lock checks, conflicting rehearsal times and extra launch properties. The driver now holds the scanner lock through the final registration check and command. It requires all 21 scanner files, an executable runtime, private lock storage and a calendar-only registration. Regressions failed before repair and all ten focused tests passed after it. Fresh Air runs on `0266917`, `1403fcd` and `eeaa381` each recovered the trigger after the injected failure and published once. The final 11:36 Phoenix report arrived 5.49 seconds after the trigger with no issues. Restoring 09:30 disabled matched the original hashes and left no registration. See the PR for independent review and the native model limitation.

#### 11b — Wire scheduling controls and missed scans

**Scope** Following the 11a trigger and rollback proof, use reusable SwiftUI Settings in a private test app. Keep the driver and its registration out of the shipped app. The only writable job is the staged UUID under the current login.

- [x] Bind the native controls to verified readback. Separate unsaved choices from the active trigger and require an explicit save.
- [x] Read the independent dated reports. Refresh on wake and relaunch. Distinguish missed, incomplete and unavailable results from a verified success.
- [x] Run `make lint` and `make test` with a synthetic registry, private reports and a fixed clock. Expect one trigger across edits, no writes after identity or readback failure and no false miss before the first deadline.
- [x] On the authorized Mac, compare the staged controls, registered trigger and private reports. Restore the disabled baseline and verify readback. Keep real evidence in the private record.

- [x] **Work** After scheduler proof, use the existing morning time as the initial value. Bind **Scan daily**, **Time** and **Next scan** to verified job state, including time zone and last success.
- [x] **Verify** Relaunch after edits. Restore the test job. Simulate sleep, wake, a missed run and an unavailable scheduler with the isolated driver.
- [ ] **Physical observation** Check an actual sleep and wake cycle when available. Neither Mac was put to sleep during the run.
- [x] **Done** Displayed time and state match scheduler readback. A missed or failed run is visible. No test touches the live morning job.
- [x] **Receipt** Add the [PR evidence](#pr-receipt-template) for 11b and link the final checks.

**Local receipt** At `76273f1`, `make lint` passed and `make test` passed all 138 Swift tests with no skips, including 14 schedule tests. The driver and isolated Settings app compiled with Swift 6 in optimized mode for macOS 15. Synthetic checks covered relaunch, wake, a changed scanner, unavailable registration, stale edits, an unsuccessful exit and a damaged newest report. The [Settings section](../Scheduling/ScheduleSettings.swift) uses verified Phoenix time. It waits five minutes for publication before showing a missed scan. A later valid report updates the result. The [staging script](../scripts/stage-schedule-settings) keeps the scanner and registration separate from the ordinary app. The PR tracks integration checks, independent review and CI. Physical sleep and wake remain unobserved.

**Signed Settings rehearsal** At `3253ede`, the private job on the development Mac started disabled at 09:30 Phoenix. An unsaved edit left the active time unchanged. Saved enablement survived relaunch. Moving the trigger to 06:40 changed the sole calendar entry. Its one successful run produced one empty report five seconds after the deadline. Settings agreed with the last success and the following day’s trigger. After disabling and restoring 09:30, the original definition and configuration matched byte for byte, the registration was absent and the completed report stayed intact. The installed morning job was outside this test.

**Air Settings rehearsal** At `bda38ff` the private test app saved 10:40 Phoenix after an interrupted unsaved edit left the disabled baseline intact. With the app closed, the test job ran once and exited successfully. The only report recorded zero items and issues about 2.5 seconds after the trigger. Relaunched Settings showed the completed scan and the next day’s 10:40 trigger. Restoring the disabled 09:30 definition through Settings preserved the last success, report and original definition checksum. The temporary registration was absent again.

**Later trigger on the same day** A regression test reproduced an earlier report appearing to satisfy a later trigger. At `4f3137a` the app distinguishes the prior daily publication and preserves its timestamp. All three history tests passed. The taller test window also showed the full Refresh control. At `4a4a335` the private development job ran at 10:49 and again after moving it to 10:51. The sole report kept its original checksum. The accessible and visible dates advanced together without a manual refresh and both showed the original success. Restoring the disabled definition removed the test registration and preserved the report.

### Phase 11 acceptance

**Autonomous boundary.** Use a distinct test job and report destination under the Air's existing login. Leave the installed morning job running. A separately authorized live schedule change updates only the existing job and verifies the resulting trigger.

**Definition of done**

- [x] An accepted schedule edit yields one daily trigger at the selected time in the displayed timezone. The app reports what happened when the Mac was asleep or a scan was missed. The previous schedule can be restored.

**Verification**

- [x] On an authorized test installation, change the scan time, turn daily scans off and on, and verify the next run after relaunch. Confirm one active trigger and one daily report when enabled. Verify wake and missed-run status in fixtures. Restore the original schedule and verify the installed state again.

**Receipt.** The existing morning scan is working. Sample controls and next-run preview passed at `4ddb15a`. Private trigger and rollback evidence is above. Physical sleep remains unobserved and control of the installed schedule remains gated.

**11b delivery** [#34](https://github.com/neonwatty/storage-bar/pull/34) landed as `98325c0` with the reviewed tree. [PR checks](https://github.com/neonwatty/storage-bar/actions/runs/52594787179) passed. The [main check](https://github.com/neonwatty/storage-bar/actions/runs/52596287593) is tracked in the PR receipt. Local checks passed 331 scanner and 174 Swift tests with zero failures or skips, strict lint, Release and Periphery. Review reproduced lost drafts during scheduler contention, activation dates carried across CLI changes, pre-registration deadlines, missed scans masked by earlier damage or failed exits, and publication timing across midnight and wake. All 27 focused checks passed after the fixes. Signed development runs on `0ac8c40`, `fa52d74` and `b360615` verified draft recovery, separate incomplete and failed-exit warnings, and one complete publication. Each rollback preserved the report and disabled the private job. `e7c849e` distinguishes an early start from early publication at the five-minute boundary. The publication check relies on a single private writer and the archive’s final link change time. The PR records the independent reviews and native model limitation. Physical sleep remains unobserved.

## Phase 12 — Share the workflow with CLI callers

**Scope and dependencies.** Use the existing planner commands and the approved-batch contract. Cover each adapter as it becomes available for app cleanup.

### Phase 12 PRs

#### 12a — Extend status, receipts and proposals

**Scope** Extend 5G and the tested adapters at `dab2828`. [Status schema 5](scanner.md#read-routine-status) exposes app-ordered choices, including cache alternatives beneath a whole checkout. [Proposal schema 1](scanner.md#propose-a-selection) describes an exact selection. The CLI continues reading status and receipts from versions 1–4. A proposal carries no approval. Live dispatch and registration stay unchanged.

- [x] **Work** Extend 5G for each verified adapter. Version the proposal schema and include the exact ordered selection, covered items, observation, policy and expected effects.
- [x] **Verify** Compare app and CLI for fresh, stale, incomplete, offline and partial data. Snapshot the journal, approvals, schedule and targets around a read-only check-in.
- [x] **Done** A caller can inspect or propose the same selection. Read-only commands have no effects. A proposal alone cannot consume a claim or execute. The app shows exact targets for owner review without a dedicated agent button.
- [x] **Receipt** Add the [PR evidence](#pr-receipt-template) for 12a and link the final checks.

**Isolated proof at `6dd7f7f`**

- [x] `make scanner-check` passed 310 tests on Node 24.16.0. `make lint test dead-code` passed strict formatting, lint, 133 Swift tests, Release and Periphery. Neither suite skipped tests. The separate `STORAGEBAR_ENGINE_TEST` Release build compiled without starting an engine.
- [x] Private headless checks fed Swift `CacheStatus` output to the built CLI. Ready counted a whole worktree once. Its two outputs, a separate cache, two containers and two images each matched the observed choices. Proposals expired one millisecond after 24 hours. An offline inventory refused proposals and preserved the partial receipt.
- [x] [CLI fixtures](../Scanner/test/proposal.test.mjs) reject changed observations, invalid arguments, unknown, held, duplicate, reordered or overlapping targets and mixed image batches. Success and refusal preserved the synthetic journal, claims, schedule, policy and target contents, identities and timestamps. A signed image fixture can reopen offline with its test clock reset and still show prior receipts.
- [x] The [signed walkthrough](testing.md#read-only-proposal-rehearsal) at `128da5c` matched whole-checkout and cache choices to the app. Overlap, reversed order and a superseded observation were refused. Forty file snapshots matched across read-only requests. The worktree list and both backups were unchanged. No claim, receipt or schedule change occurred. The PR tracks integrated checks, review and CI. Reverting to the prior build requires a fresh scan to restore its private snapshot format. Keep Phase 12b execution separate.

**12a delivery** [#35](https://github.com/neonwatty/storage-bar/pull/35) landed as `9ae33f0` with the reviewed tree. [PR checks](https://github.com/neonwatty/storage-bar/actions/runs/52597395688) passed. The [main check](https://github.com/neonwatty/storage-bar/actions/runs/52598434108) is tracked in the PR receipt. Local checks passed 338 scanner and 175 Swift tests with zero failures or skips, strict lint, Release and Periphery. Independent review reproduced a proposal for two nested outputs covered by the same checkout in a malformed snapshot. The decoder now checks the alternatives before collapsing them into one Ready item. The regression failed before repair, then all 27 focused tests passed including the valid sibling case. No execution occurred. The PR records independent review and the native model limitation.

#### 12b — Share approval and execution

**Scope** Start from 12a at `6dd7f7f`. Limit the handoff to a signed rehearsal pair. The CLI sends an expiring request for a specific projection and ordered selection to the running app. Quick Review shows the request separately. Only the owner edits the selection or chooses **Clean**. The existing runner, private worker and journal remain responsible for every effect. Revert to 12a and rescan the fixture to return to read-only proposals.

**Verification plan** Run `make scanner-check`, `make lint` and `make test`. Require zero dispatches from an unconfirmed, expired, forged or replayed request. Race competing requests and owner clicks for a single effect. Interrupt a batch and compare History with CLI results after recovery. Verify the signed handoff on disposable projects and run `make check` before delivery.

- [x] **Work** After 12a use one in-app owner decision, one claim and one journal across app and CLI. Revalidate the original observation, policy, engine, identities and effects immediately before dispatch.
- [x] **Verify** Race both callers on a fixture. Change the approved selection, expire the scan and interrupt after the first effect. Compare per-item results through both interfaces after relaunch.
- [x] **Done** Only one caller can dispatch an approved item. Mismatched or replayed approvals fail. The other caller can read the same receipt. Keep shared live execution disabled pending 12c.
- [x] **Receipt** Add the [PR evidence](#pr-receipt-template) for 12b and link the final checks.

**Local fixture receipt** The [request protocol](scanner.md#request-an-in-app-review) at `1db95c9` and app integration at `d94a33d` passed 315 scanner and 139 Swift tests. A follow-up concurrent run exposed a race when a second FIFO writer changed the pipe timestamp. A disposable pipe reproduced the change without an identity or permission change. At `491d3dd` the CLI rechecks the opened pipe’s type, device, inode, owner, mode and link count. All 24 repeated two-caller tests passed. At `7974f0b`, replayed IDs are excluded before review and older projections retain their receipt format. Strict lint, 316 scanner tests and 140 Swift tests passed, with no skips. The tests cover changed order, effects, policy, expiry, competing clicks, lost replies and recovery after one recorded removal.

**Signed rehearsal** In the combined test build at `162daea`, a [pair of callers](testing.md#requested-cleanup-rehearsal) requested the same single output. Neither changed the app’s original selection. One owner decision in the test app matched one removal, one claim and one journal. A competing caller and a replay were refused. The receipt matched the CLI after relaunch. Leaving a new request unanswered and replacing another with **Scan Now** both cleared the suggestion without changing either project or claiming a batch. Recovery after interruption is covered by the automated tests. Release and live execution stay disabled.

**Policy integration** The first combined check exposed an older test of the retired status key. A new regression then reproduced a policy save leaving the prior request reader open and publishing an older schema. At `84f8117`, all 162 Swift tests passed. With the signed combined test app at `af8155f`, protecting the requested cache cleared the suggestion and cleanup action. The private status retained version 6 with no observation, candidates or receipts. An independent check found the request channel closed. A new scan held the requested cache. The waiting CLI returned `observationChanged`. Reverting the rule and rescanning restored two eligible caches but the old request still failed. Both projects matched their backups. No claim, receipt or removal occurred.

**12b integration** At `bba3e85` competing requests left both outputs intact until one in-app decision on the second. Only that output disappeared. The winner received the same receipt as History. The competing request returned `selectionChanged` and replay returned `observationChanged`. Relaunch preserved one spent claim and one journal entry. An unanswered request expired and another was withdrawn on rescan, each with no effect. The compatibility entry point follows in 12c.

**12b delivery** [#36](https://github.com/neonwatty/storage-bar/pull/36) landed as `9d2279f` with the reviewed tree. [PR checks](https://github.com/neonwatty/storage-bar/actions/runs/52601606680) passed. The [main check](https://github.com/neonwatty/storage-bar/actions/runs/52603397890) is tracked in the PR receipt. Local checks passed 345 scanner and 185 Swift tests with zero failures or skips, strict lint, Release and Periphery. Review reproduced an enabled image confirmation after the linked request changed or expired. The sheet now explains the change and requires a fresh review. The regression failed before repair. All 32 focused Swift tests and six request tests passed. The duplicate-link case now uses matching targets. The guide distinguishes a never-started item from a started attempt without a result. The PR records independent review and the native model limitation. Two new regressions reproduced a valid line lost after an expired one, an obsolete reader draining a newer request and a prior link still dispatchable after another scan. Each reader now checks its publication under the journal lock, handles multiple lines and preserves a split line. The same publication must still be current for linked dispatch. All 34 focused Swift tests passed. The rehearsal compares IDs with the journal and CLI, and visible paths and outcomes with History. A simulated clock advance during a poll reproduced exit 0 for a receipt first seen after expiry. The CLI now bounds each wait and checks both clocks again before returning a receipt. History remains available for reconciliation. All 34 focused scanner tests passed after the new regression failed.

#### 12c — Close the legacy execution path

- [x] **Work** After 12b, route interactive `apply` through the common approval and verification flow. If retirement is necessary, seek a separate decision and keep the affected rollout blocked.
- [x] **Verify** Test the machine override, a stale batch, a changed protection, simultaneous callers and a missing approval through the legacy command. Compare IDs and outcomes to the app.
- [x] **Done** Every supported execution entry point shares policy and one-use authority or refuses without effect. No scheduled or agent caller can grant itself approval.
- [x] **Receipt** Add the [PR evidence](#pr-receipt-template) for 12c and link the final checks.

**12c rehearsal** The [compatibility command](scanner.md#reviewed-caches) at `162daea` and the app used one observation, policy and journal. In a signed disposable rehearsal, interactive `apply` and a second `request` for the same path left the two preselected items and files intact. After excluding the first and approving the second in the app, one claim, journal and receipt matched one removed output. Independent copies matched all surviving project files. The successful caller and History agreed with the CLI receipt after relaunch. The competing caller returned `selectionChanged` and replay returned `observationChanged`. An unanswered request expired. A manual scan cancelled a new request. Neither produced a claim, receipt or changed file.

**Checks** At `54df1c0`, `make check` passed 320 scanner and 140 Swift tests with zero failures or skips, strict lint, Release and Periphery. Cases include the seven-day machine override, newly protected folders, changed evidence, stale selection and missing approval. Only the checkout changed. The installed CLI and live execution remain separate gates.

**12c integrated rehearsal** At `0d4a771` the app handled competing interactive `apply` and `request` callers for the same selection. Only the request completed after one in-app confirmation. A separate `apply` on a fresh fixture waited for a second decision. Each run removed only its selected output. Both skipped items and source files matched the saved copies. Relaunch preserved two claims and two matching receipts. Neither the declined competitor nor a stale replay had any effect.

**12c delivery** [#37](https://github.com/neonwatty/storage-bar/pull/37) landed as `96d913e` with the reviewed tree. [PR checks](https://github.com/neonwatty/storage-bar/actions/runs/52606440915) passed. The [main check](https://github.com/neonwatty/storage-bar/actions/runs/52608224635) is tracked in the PR receipt. Local checks passed 349 scanner and 186 Swift tests with zero failures or skips, strict lint, Release and Periphery. The signed rehearsal at `f31632b` confirmed the revised 12b reader. One request won with one linked removal and one spent claim. Interactive `apply` returned `selectionChanged`. Replay failed. Direct checks confirmed the skipped cache and both source files matched their backups. History and the journal matched the CLI after relaunch. Review also found an explicit config test replacing the worker fingerprint. Both the signed snapshot and new worker-session test confirmed that a different home changes the effective policy. The revised guidance and diagnostic retain that refusal. All 16 focused tests passed using the original worker fingerprint for the positive case. The PR records independent review and the native model limitation. Independent review reproduced a one millisecond discrepancy between the worker and the published status. The new regression failed for 496 of 1,000 millisecond values in a fixed second. The corrected formatter preserved all 1,000 values. All 25 focused Swift tests passed and the CLI continues requiring exact observation equality.

#### 12d — Package the routine worker for Release

**Scope** After 12c and the adapter integrations, produce one Release package for the two-Mac checks. The existing [staging script](../scripts/stage-cache-pilot) produces a single-cache candidate or fixture batches. Neither proves routine Release behavior.

**Engineering** The integrated package follows 12c, policy, scheduling, image review and engine isolation. It runs read-only while adapter trials remain open. Use the shared menu, report and scanner code with an empty private inventory. Accept only a read-only scan. Reject external commands and cleanup requests. Keep the signed pair, its registration and the prior build in separate private directories. Return to the intact prior pair to recover. Full acceptance still requires the integrated revision and owner decisions above.

**Staging provenance** A new regression exposed an untracked file hidden from ordinary status by Git configuration. At `085604b` the five focused checks passed, including dirty and changed source, an unavailable status check, a moved revision and clean staging in disposable repositories. A separate packaging check verified all 17 regular files and refused to overwrite the first usable copy. The delivery PR records the signed checks after integration.

**Verification procedure** Run `make scanner-check`, `make lint`, `make test`, `make routine-release` and `scripts/stage-routine-release`. Verify deep signatures and the packaged allowlist. Expect a fresh, empty report through both **Scan Now** and `--check-routine-scan`. A changed pin, worker, clock input, test manifest, linked inventory or execution request must fail with no effects. Run `make check` on the integrated revision.

- [x] **Work** Add a distinct packaging path for the routine app, paired worker, pinned runtime and scanner. Record the adapter enablement list, component hashes, registration format and rollback build. Exclude test payloads and clock controls. Stage locally with ad hoc signing. No live registration, deployment or production signing.
- [x] **Verify** Inspect nested signatures, identities, packaged files and effective rules. Exercise a valid pair and read-only reporting at test destinations. Present a pilot registration, test manifest, injected time, mismatched worker and disabled adapter through app and CLI tests. Each must fail to authorize changes. Verify pending adapters stay unavailable for cleanup.
- [x] **Done** The integrated package uses the real clock and one approval contract. Only a matching routine registration can enable the worker. Rehearse rollback without losing claims or History. If a test destination is unavailable, keep its acceptance check open.
- [x] **Receipt** Link the [PR evidence](#pr-receipt-template). Distinguish fixture behavior, integrated package checks and pending live decisions. Rebuild from the merged revision and reverify any changed artifact before acceptance.

**Local proof before integration** The [read-only package](testing.md#read-only-routine-release-package) passed 323 scanner tests, 146 Swift tests, strict lint and a Release index audit across both schemes. Two ad hoc builds returned fresh empty reports through the signed CLI. A missing, pilot or other build’s pin, an unexpected inventory file and a swapped worker all stopped the scan. Time and execution arguments were refused. Reopening the prior pair preserved synthetic History and claim bytes, file identities and modification times. The check covers preservation only. This package creates no claims or History. All live adapters and rollout remain gated.

**Recovery baseline** The run lead verified the same ad hoc package from `1cef20e` on the development Mac and MacBook Air. All 27 file checksums matched. The signed read-only CLI returned a fresh, empty report on each Mac. **Scan Now** also passed in the development Mac app. Keep this prior test pair and its private receipt intact. No routine package has rolled out. Repeat verification on the integrated revision before accepting it. The delivery PR tracks independent review and CI.

**Integration correction** The first combined Swift run found a test reading the old `ready` field. A focused test reproduced a schema change from 6 to 5 and an open request pipe after saving rules. The [12b correction](#12b--share-approval-and-execution) retained the caller’s schema and receipt links and closed the previous inbox. A fresh scan was required. Both schemas have regression tests.

**Preliminary package** On the combined development branch at `bdd49dc`, 352 scanner and 174 Swift tests passed. Two signed pairs each passed the read-only check. The second refused a pilot pin, the other pair’s pin and a missing pin. With an unexpected file the CLI refused to scan and the app showed an unavailable scan even after a manual retry. The file survived. Restoring the original pin and empty inventory recovered both checks. Repeat staging on the reviewed revision and use a fresh build of the merge for two-Mac acceptance.

**12d delivery** [#38](https://github.com/neonwatty/storage-bar/pull/38) landed as `1d07b95` with the reviewed tree. [PR checks](https://github.com/neonwatty/storage-bar/actions/runs/52609524061) passed. The [main check](https://github.com/neonwatty/storage-bar/actions/runs/52611052676) passed. Local checks passed 355 scanner and 192 Swift tests with zero failures or skips, strict lint, Release and Periphery. At `05c94a7` two independently staged Release pairs verified their signatures, registrations, 27 manifest entries, 17 scanner files and real-clock scans. Four unsupported commands per pair exited 2. The second pair refused pilot, mismatched and absent pins, then refused an unexpected file without changing it. All four refused scans exited 1. Restoring the original state recovered both scans. Review showed that staging continued after a runtime identifier mismatch. The script now requires successful identity inspection and exact agreement between the original and copied runtime. All six focused scanner checks passed after a failing regression. At `5bf1c98` two fresh signed packages passed the same manifest, signature and scan checks. All four registration and inventory refusals repeated and both scans recovered. The PR records independent review and the native model limitation.

### Phase 12 acceptance

**Autonomous boundary.** Test simultaneous app and CLI use with fixtures. Scheduled or agent-driven execution still requires a fresh, exact owner-approved batch.

**Definition of done**

- [x] A CLI caller can prepare and inspect a batch. Execution validates one explicit approval for the exact targets and returns the same receipt as the app.

**Verification**

- [x] Run the app and scanner checks. On fixtures, compare app and CLI output against the same report. Try the legacy command with a machine override, a stale batch, a mismatched approval and simultaneous execution from both entry points. Confirm the legacy command either follows the shared rules or refuses with no effect. Verify a single recorded effect for a successful removal, none for a refusal and no replay after interruption.

**Receipt** The isolated builds in 12a–12c demonstrated proposal, confirmation and receipt parity. The packaged routine scanner has no execution path. The installed CLI remains unchanged. The closing evidence PR covers the frozen build and rollback.

## Storage release acceptance

**Scope and dependencies** Full storage completion requires 5C.3, 5D–5G and Phases 6–12. Keep the release candidate usable without a phone or service. Treat the release checklist and any fixes as separate PRs.

**Limited release** The owner can explicitly defer a cleanup type and advance to B after the remaining scope passes release acceptance. Keep deferred actions disabled in the app and CLI, document the limitation and leave the corresponding work and live trial open. Record a limited release separately from full storage completion.

**Acceptance checklist**

- [x] **Candidate** Freeze the [12d Release package](#12d--package-the-routine-worker-for-release), integrated revision, component hashes, current baseline, migration inputs and rollback instructions. Run `make check` and capture the tested build identity. Rebuild and repeat affected proof after any candidate change.
- [ ] **Two Macs** Use the [second-Mac walkthrough](testing.md#second-mac-acceptance) on the development Mac and the MacBook Air with the same Release artifact. Rehearse clean install, upgrade, quit, reopen and rollback in isolation. Verify bookmarks, receipts, policy, scanner paths and the original test schedule survive.
- [x] **Workflow evidence** Use the paired test build for a mixed approval, covered caches, skipped items, a changed checkout, a restarted test container, a newly referenced image, simulated engine loss and interruption. Compare Ready, Held, estimates and History to CLI, disk, Git and engine evidence. Require at most one effect per target. Verify every reported removal directly. Held, skipped and unstarted items have no effect. Reconcile unverified attempts without replay. Relaunch must preserve completed outcomes and require a fresh approval for remaining work.
- [x] **Release evidence** Repeat applicable checks on the frozen package with real time and its own registration. Record disabled actions, missing permissions and unobserved intervals separately. Never substitute a test build result for Release verification or a live trial.
- [ ] **Recovery** Verify a failed upgrade returns to the prior working build and preserves the journal. Reconfirm manual scans, one enabled morning trigger, read-only scheduled scans and accurate missed-run status.
- [ ] **Trial register** Record each enabled type below independently. For each, capture private preview, exact approval, before and after state, recheck, observed verification, remaining holds and rollback limits. A test-only result cannot close a real trial.
  - [ ] Next.js cache under [5C.3](#5c3--pilot-one-real-cache).
  - [ ] Supported dependency directory and proof that its rebuild inputs survived.
  - [ ] Linked checkout removed, registration gone and branch intact.
  - [ ] Stopped container absent on the approved engine.
  - [ ] Image absent with every approved tag and digest reference gone and a verified observation chain.
- [x] **Closing evidence PR** Reconcile the PR list, revisions, CI runs, measured results, exceptions, live gates and owners. Publish the sanitized record even if release is blocked. Route each required code fix through its own full PR cycle. Record the final merge and main check in the closing PR.
- [ ] **Release decision** Obtain explicit approval for the named rollout or an explicitly limited release. Keep deferred adapters disabled in every interface. Validate installed identity, first manual report and the next observed scheduled report after rollout. Leave an unobserved scheduled run pending.

**Definition of done** Engineering closeout accounts for every slice and records outstanding gates. Full release requires all enabled types to pass live trials, matching results on both Macs, successful recovery and verified rollout. A limited release records any deferred trial separately.

**Receipt** Engineering through 12d is complete. Isolated verification passed for the scope below. **Live acceptance is pending.** No adapter is enabled in the routine candidate. The owner has yet to choose a full or limited release.

### Frozen candidate and recovery

The development Mac built [`1d07b95`](https://github.com/neonwatty/storage-bar/commit/1d07b95adbaf75e03158133a03ba6102bd33c640) from a clean checkout of the [12d merge](https://github.com/neonwatty/storage-bar/pull/38). `make check` passed 355 scanner and 192 Swift tests with no failures or skips, strict lint, Release and Periphery. We staged one [read-only Release package](testing.md#read-only-routine-release-package) and copied the entire directory to a fresh private destination on the Air. The prior pair remained in place. Component hashes and machine receipts stay in the private run record.

| Check | Development Mac and MacBook Air |
| --- | --- |
| Identity | Both verified the same manifest digest, 27 file checksums, 17 scanner files, registration, nested signatures and pinned runtime before and after testing. |
| Scope | Both returned fresh system-clock reports from an empty private inventory. Each rejected `--now`, `--sample`, `apply` and `--check-test-scan` with exit 2. The free space reading describes the volume. The empty report says nothing about everyday cleanup eligibility. |
| Interface | Both showed **Private inventory · Read-only** and **Nothing to clean** in dark appearance. **Scan Now** refreshed Review on each. Both quit and reopened. On the Air the menu also disabled Scan Now during a scan and allowed a new scan after completion. The development Mac's status item was inaccessible to the test driver. |
| Recovery | After quitting the candidate, both reopened the intact `1cef20e` test pair. Its signed CLI and app again showed an empty inventory. The prior manifests verified. Checksums for the sampled synthetic receipts, spent claims, policies, schedule files and reports matched the baseline on each Mac. Both private schedules remained unregistered. |

This was a side-by-side rehearsal. The routine pair has no folder picker, journal migration, policy editor or scheduler. Recovery used separate registrations and required no data conversion. The [schedule tests](#phase-11-acceptance) exercised private jobs and restored their disabled baselines. Sleep and wake were simulated. Light appearance, bookmark persistence in an installed upgrade, the development status menu and an observed live morning run remain open. No account, permission or system setting changes were needed.

**Next decisions** The owner chooses whether to start the [live cache pilot](#5c3--pilot-one-real-cache) and approves each exact batch separately. The delivery agent must verify each approved effect directly and update the trial register. Keep live preview, installation, registration, policy, scheduling, production signing and deployment gated. Repeat affected checks on any changed candidate. Rollout and Bonsai migration each require separate authorization.

### What the isolated builds proved

Workflow evidence spans the paired builds below and automated fault simulations. No single build exercised every case.

| Build | Result | Limit |
| --- | --- | --- |
| Pilot `39d96c0` | One synthetic cache removed. Relaunch preserved the spent claim and History. The previous Debug build passed six report checks. | macOS rejected a supplementary instrumented Release test bundle because signing teams differed. No signing rules changed. The signed read-only rollback pair was checked separately. |
| Checkout review `a851d4e`, `c21a3eb` | An edit after review held the checkout and preserved its cache. A whole checkout counted once with its covered cache. One decision removed a checkout and the sibling’s cache. Inspection confirmed the checkout registration was gone, branch tips and the sibling survived, and History matched the CLI. | The 29 kB estimate produced no measurable free-space change. |
| Container review `37aa3b3` | Restarting a test container after review changed its stop time. The app held it and removed only its unchanged sibling. Relaunch preserved both outcomes in one receipt. | Time advanced only in the test build. |
| Image review `fe4f6cb` | A new stopped reference prevented removal. In a separate case the selected image, both tags and both digests disappeared. The shared layer survived. | Reclaimed space remained unknown. |
| Air walkthrough `1213bf9` | Three decisions removed two containers separately and then the image. The skipped container held the image. Cancellation had no effect. Direct inspection, three receipts and three spent claims agreed after relaunch. The engine returned to its original empty inventory with routing unchanged. | The 42 observations used a controlled clock. Neither seven nor 30 real days elapsed. |
| Shared decisions `bba3e85`, `0d4a771`, `f31632b` | Competing callers needed one in-app decision per selection. One request won while interactive `apply` returned `selectionChanged`. History and CLI agreed. Expiry, replacement and replay caused no removal. Skipped outputs matched the backups. | Interrupted dispatch and recovery were tested with fixtures. The installed CLI did not change. |

The [engine fixtures](../Scanner/test/docker-fixtures.test.mjs) simulated a lost connection during verification. The attempt stayed pending. [Image tests](../Scanner/test/docker-image-removal.test.mjs) kept removal unverified when the engine became unavailable after dispatch. The [recovery checks](#9b--review-image-effects-and-receipts) kept interrupted attempts unverified. No test required turning off the engine.

The run used independent PR Review Toolkit reviewers against verified diffs when the configured native model was unavailable. The PRs record findings, repairs and superseded checks. On [#25](https://github.com/neonwatty/storage-bar/pull/25) the original Periphery check failed. The corrected integration included the regression test that was pending at handoff. The table below records the final checks for each landed tree.

### Delivery checks

Every merge below matched its reviewed tree. Counts are local passing tests on the reviewed head. The [closing evidence PR](https://github.com/neonwatty/storage-bar/pull/39) tracks its own independent review, merge and final checks.

| Slice | PR | Reviewed | Landed | Scanner / Swift | Checks |
| --- | --- | --- | --- | --- | --- |
| Plan | [#18](https://github.com/neonwatty/storage-bar/pull/18) | `23e89ed` | `f63df30` | 142 / 112 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52511803959) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52512595085) |
| 6a | [#19](https://github.com/neonwatty/storage-bar/pull/19) | `b55543c` | `91cd699` | 266 / 112 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52531422857) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52533229830) |
| 8a | [#20](https://github.com/neonwatty/storage-bar/pull/20) | `22df66f` | `be2f7d5` | 181 / 112 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52521847922) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52522695726) |
| 7 preparation | [#21](https://github.com/neonwatty/storage-bar/pull/21) | `0deedfb` | `8eb03a7` | 160 / 112 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52518014344) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52519470887) |
| 6b | [#22](https://github.com/neonwatty/storage-bar/pull/22) | `75c460d` | `b701fa4` | 269 / 119 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52536522945) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52538293308) |
| 7 timing | [#23](https://github.com/neonwatty/storage-bar/pull/23) | `914e4df` | `49fe86c` | 272 / 119 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52540790341) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52542323735) |
| 8b | [#24](https://github.com/neonwatty/storage-bar/pull/24) | `74d8b69` | `ce0ab27` | 272 / 122 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52544943551) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52546496686) |
| 7 integration | [#25](https://github.com/neonwatty/storage-bar/pull/25) | `8093ce9` | `4c71404` | 276 / 124 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52560764312) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52562482519) |
| 7a | [#26](https://github.com/neonwatty/storage-bar/pull/26) | `c6698e7` | `4ee32a1` | 290 / 124 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52564009050) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52565876955) |
| 7b | [#27](https://github.com/neonwatty/storage-bar/pull/27) | `e96149d` | `16e658d` | 294 / 132 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52567473204) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52568994614) |
| 9a | [#28](https://github.com/neonwatty/storage-bar/pull/28) | `e8a73c7` | `6a912de` | 318 / 132 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52570804984) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52572463797) |
| 9b | [#29](https://github.com/neonwatty/storage-bar/pull/29) | `57be155` | `026c4f6` | 323 / 142 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52574216286) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52576429348) |
| 5C.3a and 9c | [#30](https://github.com/neonwatty/storage-bar/pull/30) | `14bc13f` | `a02b073` | 323 / 142 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52576927884) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52578595931) |
| 10a | [#31](https://github.com/neonwatty/storage-bar/pull/31) | `223af0c` | `37448cd` | 328 / 142 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52579099918) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52580259551) |
| 10b | [#32](https://github.com/neonwatty/storage-bar/pull/32) | `637fbf1` | `e7b06d8` | 330 / 147 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52581513630) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52583154567) |
| 11a | [#33](https://github.com/neonwatty/storage-bar/pull/33) | `eeaa381` | `b847357` | 331 / 157 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52587392367) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52589040468) |
| 11b | [#34](https://github.com/neonwatty/storage-bar/pull/34) | `e7c849e` | `98325c0` | 331 / 174 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52594787179) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52596287593) |
| 12a | [#35](https://github.com/neonwatty/storage-bar/pull/35) | `122bd5a` | `9ae33f0` | 338 / 175 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52597395688) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52598434108) |
| 12b | [#36](https://github.com/neonwatty/storage-bar/pull/36) | `3856bf1` | `9d2279f` | 345 / 185 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52601606680) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52603397890) |
| 12c | [#37](https://github.com/neonwatty/storage-bar/pull/37) | `9c80a42` | `96d913e` | 349 / 186 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52606440915) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52608224635) |
| 12d | [#38](https://github.com/neonwatty/storage-bar/pull/38) | `5bf1c98` | `1d07b95` | 355 / 192 | [PR](https://github.com/neonwatty/storage-bar/actions/runs/52609524061) · [main](https://github.com/neonwatty/storage-bar/actions/runs/52611052676) |

## Local QA preparation

**Goal** Hand off one clearly labeled Mac app for a guided manual walkthrough. Begin at [#39](https://github.com/neonwatty/storage-bar/pull/39), `455f12c`. Preserve the [read-only package and its evidence](#frozen-candidate-and-recovery). This run stops before owner QA. [Live acceptance](#storage-release-acceptance) and Bonsai remain separate decisions.

**Boundary** Use one development Mac, a distinct test identity, synthetic reports and disposable resources created by this run. Keep the sample simulation separate from changes to test files. Leave everyday apps, data, permissions, services, Docker and jobs alone. Use private fixtures for scheduling. Leave physical sleep and elapsed seven-day and 30-day trials open. Never change system appearance or time for a test.

**Delivery** Follow the [PR checklist](#checklist-for-every-pr) and [receipt template](#pr-receipt-template) for each slice, including the plan and handoff. Split implementation as needed. In a clean worktree run `npm --prefix Scanner ci` with the pinned Node, `make check` and `git diff --check`. Require passing scanner and Swift tests, strict lint, Release builds, Periphery, independent review and green macOS quality at the reviewed head. Verify the merge tree and main checks. Record failures, retries and observed results separately from simulation. Keep machine details private.

### QA1 — Isolate the app and establish a baseline

- [x] **Work** Stage a separate locally signed QA app with a stable identity across two versions. Map each workflow to its test data. Revisit the [supplementary Release test failure](#5c3--pilot-one-real-cache) without changing signing protections.
- [x] **Verify** Launch and quit the earlier build. Check signatures, scanner and registration. Try a missing or mismatched registration. Expect no effect and no fallback to everyday storage. Verify ordinary builds cannot enter this QA session through launch arguments or report data.
- [x] **Done** Retain a verified baseline, its test state and recovery instructions. Account for any remaining test-host limit.
- **Receipt** [#40](https://github.com/neonwatty/storage-bar/pull/40) landed as `ff8441d` with the reviewed tree after independent review and [macOS quality](https://github.com/neonwatty/storage-bar/actions/runs/52646373737). Local checks passed 355 scanner and 192 Swift tests with no failures or skips, strict lint, Release and Periphery. The [main workflow](https://github.com/neonwatty/storage-bar/actions/runs/52648461095) is recorded in the PR receipt.

**QA1 test host** The embedded Release test reproduced the signing-team mismatch. All six [report cases](testing.md#release-report-checks) passed in a standalone Release target. The app keeps its signing settings and Debug integration tests. [#41](https://github.com/neonwatty/storage-bar/pull/41) landed as `c9fa834` with the reviewed tree after independent review and [macOS quality](https://github.com/neonwatty/storage-bar/actions/runs/52648887770). Local checks passed 355 scanner and 192 Swift tests with no failures or skips, strict lint, Release and Periphery. The [main workflow](https://github.com/neonwatty/storage-bar/actions/runs/52650403144) is recorded in the PR receipt.

**QA1 staging** The [QA package](testing.md#isolated-local-qa-app) uses a policy test worker, two generated projects, private History, a synthetic report bookmark and simulated sample settings. The first rehearsal refused missing registration on launch and retry. Restoring it recovered both candidates. The bookmark and changed sample time survived relaunch. The signed baseline refused missing registration and recovered after restoration. The ordinary Release binary excludes the QA entry point. Retain the earlier installation and its private state for QA4. [#42](https://github.com/neonwatty/storage-bar/pull/42) landed as `8b460e6` with the reviewed tree after independent review and [macOS quality](https://github.com/neonwatty/storage-bar/actions/runs/52651189950). Local checks passed 355 scanner and 194 Swift tests with no failures or skips, strict lint, Release and Periphery. The [main workflow](https://github.com/neonwatty/storage-bar/actions/runs/52652714003) is recorded in the PR receipt. Six standalone Release report tests passed.

### QA2 — Unify the walkthrough

- [x] **Work** After QA1, connect the menu, Review, Scan Now, selection, progress, History, Settings and scheduling in one isolated application. Label simulated results and actual disposable effects.
- [x] **Verify** Follow [Sample approval](testing.md#sample-approval) and [Disposable cache execution](testing.md#disposable-cache-execution) where applicable. Inspect empty, ready, held, stale, incomplete and unavailable states. Compare a single approved effect with the receipt and disk. Check cancellation, replacement after review, skip and replay. No sample command may execute.
- [x] **Done** All walkthrough steps use one app. Relaunch preserves the expected settings and disposable History. A changed target stays intact.
- **Receipt** [Unified walkthrough](testing.md#unified-walkthrough) verified. In an early signed build, automation reached the receipt too late to cancel. Both backed-up outputs were removed and source files matched. With a five-second pause, cancellation left both untouched. Changing a generated file after review resulted in a hold and preserved the new contents. The signed head repeated both checks. A fresh review removed only the second output. Its receipt and spent approval matched disk. The failure simulation changed neither project nor the journal. Automated tests cover replay and incomplete reports. [#43](https://github.com/neonwatty/storage-bar/pull/43) landed as `636244a` with the reviewed tree after independent review and [macOS quality](https://github.com/neonwatty/storage-bar/actions/runs/52653408289). Local checks passed 355 scanner and 196 Swift tests with no failures or skips, strict lint, Release and Periphery. The [main workflow](https://github.com/neonwatty/storage-bar/actions/runs/52654810286) is recorded in the PR receipt. Six standalone Release report cases passed separately.

### QA3 — Check appearance and the menu

- [x] **Work** Exercise QA2 in light and dark appearance inside the app. Inspect contrast, keyboard access, labels, resizing, busy states, warnings and receipts.
- [x] **Verify** Check duplicate prevention, the eligibility dot, quit and relaunch through the shared menu and tests. Stale and incomplete reports must never show the dot.
- [ ] **Owner check** Open the physical status item, scan twice in quick succession and reopen Review. Try the narrowest window width.
- [x] **Done** Record observations by appearance and surface. Recheck fixes. If the driver cannot reach the local status item, leave that interaction open with exact steps for the owner.
- **Receipt** On the signed build, light Review and a dark held receipt were readable at default size. Zoom and restore preserved the receipt. Return closed it. The shared window menu opened Review, refreshed stale data and quit the app. The indicator cleared for empty, stale, offline and busy states. Tests rejected a second scan and switching sources while busy. The local driver could not target the physical status item or confirm the minimum width. The owner checks both in the [walkthrough](local-qa.md).

### QA4 — Upgrade and recover at the same destination

- [x] **Work** Seed the earlier installation with a synthetic folder bookmark, rules, scanner location, private schedule, receipts and spent approvals. Preserve a verified copy. Upgrade at the same test path and identity with the candidate from QA3.
- [x] **Verify** Reopen and check the bookmark and state. Observe one private [daily trigger](../scripts/schedule-fixture/README.md) and read-only report. Check manual scans, simulated wake and missed runs. Restore the disabled baseline and verify the temporary job is absent.
- [x] **Done** Rehearse a failed update separately. Reopen the previous working app and compare preserved records. Require no repeated effects, lost History or duplicate trigger. Record side-by-side checks separately.
- **Receipt** Upgraded the locally signed QA app from `8b460e6` to the reviewed `b5122f6` build at the same path with the earlier identity and project binding. A mismatched registration blocked scans and retry. Restoring the original app reopened its receipt and bookmark. With the matching registration the update kept the protection rule, simulated time, bookmark, scanner, single receipt and spent approval across relaunch. A manual rescan repeated no effect. The bookmark points inside the test container. Everyday installation, production signing and external folder access remain open.

**Scheduling** The sample time is a simulation. Separately, one private test job recovered from an injected replacement failure and ran once with the app closed. Its single dated report matched the empty manual inventory with zero issues. Restoring the disabled schedule recovered the original definition checksum. The test registration was absent afterward. Wake and missed runs used synthetic events.

### QA5 — Hand off for manual testing

- [x] **Work** After QA4, freeze the tested revision. Provide a short walkthrough, expected results, reset instructions, observed limitations and a private launch location.
- [x] **Verify** Repeat the affected checks on the final build. Start a fresh walkthrough without reusing a spent approval or overwriting evidence. Confirm no test job remains active.
- [x] **Done** Deliver the verified app with any open owner checks clearly marked. Stop before manual QA, live changes and migration.
- **Receipt** The [owner walkthrough](local-qa.md) uses a new private installation from `636244a`. Launch showed two ready items and empty History. The shared menu rescanned both projects. After quit both matched independent copies, with no receipt or spent approval. The scheduling fixture remained off. The [handoff PR](https://github.com/neonwatty/storage-bar/pull/44) tracks its own review, merge and main verification. Private paths, identity, checksums and recovery copies stay outside Git. Owner QA is next.

## Scan Scope before Bonsai

Follow the [Scan Scope checklist](scan-scope.md) for the regular app and the QA practice window. Existing installations, jobs and the read-only candidate stay separate.

## Milestone B — Bring Bonsai to the Mac

**Outcome.** One menu bar for storage and automations. A separately running Swift server supports the optional phone app. Local review and scanning work with that service stopped. See [repository ownership](roadmap.md#where-the-code-will-live).

**Sequence and authority.** Prepare B0 in parallel. Schedule the migration after storage acceptance. Keep local package and fixture work independent of transfers and publishing where possible. Start from a reviewed revision of [Codex Automation Browser](https://github.com/neonwatty/codex-automation-browser). Reconcile changes since the [source snapshot](https://github.com/neonwatty/codex-automation-browser/tree/609be42b73a7a1917276fa87b60bd6cdc51f5ae9) before each import. Record which repository owns each component during the transition. Keep the existing service and client deployable through B6.

Use the [PR checklist](#checklist-for-every-pr) for each slice below and split changes across repos into linked PRs. Each receipt needs the source and destination revisions, checks, reviewer, rollback evidence and next owner. Repository transfers, package publication, app installation, live routing and retiring the old service each require explicit scope. Test with synthetic data until an authorized live check.

### B0 — Check the migration inputs

**Scope and dependencies** A read-only comparison and fixture inventory can run during storage work. Keep the current Swift service, iOS app and source repository working throughout.

- [ ] **Work** Map the shared models, local reader, service, web assets, menu, packaging, release pipelines and ownership. Identify the current and previous supported phone clients. Record fixture inputs and expected API responses.
- [ ] **Done** Every component has a source revision, destination, compatibility check and rollback owner. Each product can be tested independently before any transfer.
- [ ] **Verify** Compare the source against the recorded revision before each import. Reproduce the baseline with synthetic data. Preserve both the combined and production dead-code checks until replacement audits pass.
**B0 receipt · source inspection only.** At review, [Codex Automation Browser main](https://github.com/neonwatty/codex-automation-browser/tree/a305671a2bbec65a6aa6fec0dc2f35d30fe27573) was `a305671`. [Two commits since `609be42`](https://github.com/neonwatty/codex-automation-browser/compare/609be42b73a7a1917276fa87b60bd6cdc51f5ae9...a305671a2bbec65a6aa6fec0dc2f35d30fe27573) changed only the README and CI triggers. StorageBar main was `39d96c0`. Refresh both revisions before import. The table proposes ownership. The existing repo retains each working component until its replacement passes.

| Source at `a305671` | Destination and proposed rollback owner | Proof before switching |
| --- | --- | --- |
| `Shared/Sources/BonsaiKit` and `Shared/Tests` | B2 Mac package maintainer. Both [Mac](https://github.com/neonwatty/codex-automation-browser/blob/a305671a2bbec65a6aa6fec0dc2f35d30fe27573/mac/Package.swift) and [iOS](https://github.com/neonwatty/codex-automation-browser/blob/a305671a2bbec65a6aa6fec0dc2f35d30fe27573/ios/project.yml) currently use `../Shared`. | Run the package tests. Compare inventory, scheduling, grouping and run outcomes in both clients. Retain the previous package and phone pin. |
| `mac/Sources/BonsaiService` readers, `ColdSQLite`, `mac/Package.resolved` and `reader/` reference | B3 Mac reader maintainer | Run [parity fixtures](https://github.com/neonwatty/codex-automation-browser/blob/a305671a2bbec65a6aa6fec0dc2f35d30fe27573/mac/parity.js) with optional thread metadata, time zone changes and closed or active databases. Expect three tasks, two runs, zero mismatches in the base fixture and no source writes. |
| `BonsaiService`, `Shadow`, launcher and web bundle | B4/B6 service operator | [Package](https://github.com/neonwatty/codex-automation-browser/blob/a305671a2bbec65a6aa6fec0dc2f35d30fe27573/mac/package-origin.sh) the Release executable and launcher with `index.html`, `app.js` and `styles.css`. Keep [web inputs](https://github.com/neonwatty/codex-automation-browser/blob/a305671a2bbec65a6aa6fec0dc2f35d30fe27573/mac/web.sh), npm lockfile, diagnostics and recovery tests. Rehearse restoring the previous Swift package. |
| `mac/Sources/Companion` and local preview | B5 Mac app maintainer | One menu, local reads with the service down and continued phone refresh after quitting the menu. Keep the previous app available. |
| `ios/project.yml`, `AutomationBrowser`, `BrowserTests`, `DirectoryTests`, preflight and TestFlight flow | B7 iOS release owner | Clean build with a pinned package, simulator tests, unsigned archive and a verified prior client for recovery. |

**Compatibility checks to run.** Use [synthetic inventory and owner fixtures](https://github.com/neonwatty/codex-automation-browser/blob/a305671a2bbec65a6aa6fec0dc2f35d30fe27573/mac/fixtures.js) against the previous and candidate Swift packages. Compare each supported client with each server.

- [ ] `GET /data` returns the same ordered inventory without prompts or summaries. The owner can read matching task and run keys from `/audit` and the chosen instructions from `/prompt/<task-key>`. Expect 403 without owner access and 404 on the local preview for the two owner routes. Verify fresh reads after a temporary 503.
- [ ] Repeat the [simulator recovery sequence](https://github.com/neonwatty/codex-automation-browser/blob/a305671a2bbec65a6aa6fec0dc2f35d30fe27573/ios/README.md) with `--owner-recovery-fixture`. Expect titles only, retained inventory on outage, restored reports, then sign-in with private views cleared. Record device results separately.
- [ ] Preserve [CI](https://github.com/neonwatty/codex-automation-browser/blob/a305671a2bbec65a6aa6fec0dc2f35d30fe27573/.github/workflows/ci.yml) through the split. Reproduce Node 22/24 checks, `npm run check:swift`, combined Debug and production Periphery audits and `Bonsai PR verification`. Keep StorageBar’s own `make check`.

**Pending.** Source declares 0.1.0 (4). The [earlier audit](https://github.com/neonwatty/codex-automation-browser/blob/a305671a2bbec65a6aa6fec0dc2f35d30fe27573/docs/roadmap.md) records internal distribution of build 2. Confirm the current and previous supported builds, rollback owners and tested revisions before claiming compatibility. The [cutover guide](https://github.com/neonwatty/codex-automation-browser/blob/a305671a2bbec65a6aa6fec0dc2f35d30fe27573/mac/CUTOVER.md) records Swift already serving production. Keep Node as a separate metadata fallback. Live routing, rollback and retirement need explicit approval. No runtime verification or transfer occurred in B0.

### B1 — Establish repository ownership and branding

- [ ] **Work** Confirm the organization handle and destination names. Inventory CI, branch rules, integrations, release identities and references in both repos. Stage the Mac repository move and the display-name change separately. Defer the iOS move to B7.
- [ ] **Done** The Mac project builds from its destination. Existing bundle identifiers, folder access, history, scanner paths and single morning job survive the transition.
- [ ] **Verify** Test a clean clone and PR checks. Rehearse an upgrade and rollback on an isolated installation. Check bookmark access, both report destinations and exactly one scheduled trigger. Retain the prior package and remote mapping.
- **Receipt** Pending. Record each approved move, its confirmed destination and the recovery route.

### B2 — Publish the shared Swift package

- [ ] **Work** After B1, expose BonsaiKit through a root Swift package manifest in the Mac repo. Move shared model tests with it. Replace the phone's relative `../Shared` dependency in a linked client PR using a pinned release. Adapt the combined index audit to the new package location and keep the legacy Mac build working through cutover.
- [ ] **Done** Both products consume compatible shared models. The phone resolves its pin without a neighboring checkout or Mac-only dependencies.
- [ ] **Verify** Run `swift test`, build each app from a clean checkout and decode the same synthetic inventory and run outcomes. Test the previous client against the new payload. Rehearse restoring the previous client revision.
- **Receipt** Pending. Record package release, client pin and fixture results.

### B3 — Bring read-only inventory to the Mac

- [ ] **Work** After B2, import the Codex inventory reader, ColdSQLite and parity fixtures. Preserve schedule identity, one-time and recurring runs, time zones and unknown states. Reuse [5G](#5g--let-agents-read-storage-status) for read-only storage status and receipts.
- [ ] **Done** The Mac can read automations locally. App and CLI agree on scan freshness, Ready, Held and recorded outcomes. A missing source reports unavailable and other views still work.
- [ ] **Verify** Compare fixture output to the existing reader with active and closed databases. Check for unexpected writes or new database sidecars. Break the schema and simulate missing receipt data. Confirm status reads cause zero mutations.
- **Receipt** Pending. Record the reader PR, comparison with 5G and the last working reader revision.

### B4 — Package the authenticated Swift service

- [ ] **Work** After B3, bring over BonsaiService, the standalone Shadow executable, diagnostics and access checks. Carry the web sources, locked build tools, reference tests and rollback packaging with the service.
- [ ] **Done** A clean Mac checkout produces a runnable package with `index.html`, `app.js` and `styles.css`. The authenticated service enforces owner access. The local preview keeps owner-only reports and prompts private.
- [ ] **Verify** Start on an isolated port. Compare authorized `/data`, `/audit` and `/prompt/<key>` fixture responses. Deny signed-out and expired requests. Test missing assets, an occupied port and a restart. Restore the previous Swift package and repeat the read.
- **Receipt** Pending. Record the package revision, parity results and rollback proof.

### B5 — Consolidate the menu bar

- [ ] **Work** After B4, integrate local automation status and drill-down into StorageBar. Keep the sandboxed UI, scan worker and authenticated background service separate. Preserve the cleanup dot and existing Review workflow.
- [ ] **Done** One menu shows both areas. A first launch without an iPhone or service supports local workflows. Quitting the menu leaves an independently running phone service reachable.
- [ ] **Verify** Run the Release fixture walkthrough. Stop the service, refresh local inventory and run a fixture scan. Deny the sandboxed app access to automation data. Expect an unavailable status while storage review works. Restore access and confirm recovery. Restart the service, quit the UI and refresh from the test client. Relaunch and verify one menu icon and one scan trigger.
- **Receipt** Pending. Record the standalone and connected walkthroughs and prior app build.

### B6 — Prove compatibility and switch the server

- [ ] **Work** After B5, compare the existing production Swift service with the repackaged Swift service using the current and previous supported clients. Rehearse recovery before requesting a production switch. Follow the [cutover procedure](https://github.com/neonwatty/codex-automation-browser/blob/609be42b73a7a1917276fa87b60bd6cdc51f5ae9/mac/CUTOVER.md).
- [ ] **Done** An authorized device can refresh projects, schedules and run reports across the switch. A rejected session clears private data. A service outage leaves local Mac maintenance available.
- [ ] **Verify** Exercise sign-in, expiry, offline recovery, sleep and restart. Roll back to the previous Swift service and verify fresh reads. Check the Node fallback separately for metadata only. On any live regression use the approved rollback and recheck both clients.
- **Receipt** Pending. Record staging and live results separately, with the active version, recovery result and remaining observation window.

### B7 — Finish the iOS split

- [ ] **Work** After B6, move the existing client repo to its approved destination. Preserve signing identity, OAuth callback and build sequence. Give each repo independent lint, tests, release builds and dead-code checks before retiring duplicate Mac sources.
- [ ] **Done** An isolated iOS checkout builds against the pinned package. The Mac builds without the phone checkout. Each repo checks its own production code and cross-version fixtures.
- [ ] **Verify** Run both clean CI pipelines, the unsigned iOS archive, simulator refresh and a fixture server compatibility test. Check that an unused production declaration fails each audit. Verify recovery from the last combined revision before removing obsolete targets.
- **Receipt** Pending. Record both repo URLs, passing revisions, release baseline and component ownership.

## Milestone D — Connect the experiences

**Scope and dependencies.** Use the B6 authenticated service and B7 client. Start with a read-only storage summary. Plan each later feature as its own reviewed slice after validating the preceding workflow.

- [ ] **Work** Show scan age, available space, Ready and Held counts and verified history on iPhone. Keep local paths and command arguments on the Mac.
- [ ] **Done** The phone matches the Mac for the same observation, marks stale or unavailable data clearly and clears private data on sign-out.
- [ ] **Verify** Compare fresh, incomplete and offline fixtures on both platforms. Test an older server without storage support. Existing automation views must still load.
- **Receipt** Pending. Evaluate opt-in notifications and automation-aware holds after this read-only milestone. Remote approval needs a separate design and owner decision, with Phase 12 replay protection, per-target rechecks and verified receipts.
