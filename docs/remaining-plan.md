# StorageBar delivery plan

**Outcome.** Quick Review shows what can be cleaned, lets the owner approve a specific batch, and keeps a durable receipt. The daily scan and Scan Now feed the same planner. App and CLI callers use the same policy and verification.

**Current checkpoint** Phases 1–4 and [PRs #6–8](#phase-5--enable-real-cache-cleanup) merged. [PR #9](https://github.com/neonwatty/storage-bar/pull/9) passed independent review and [macOS quality](https://github.com/neonwatty/storage-bar/actions/runs/52401072100) at `a585832` and merged at `39d96c0`. [PR #10](https://github.com/neonwatty/storage-bar/pull/10) merged the longer plan at `3c32f6f`. The pilot rehearsal used disposable projects. The ordinary app and morning job remain report-only. [5C.3](#5c3--pilot-one-real-cache) records the remaining live work.

[Mac-first roadmap](roadmap.md) · [Approval gates](#when-the-run-can-continue) · [PR receipts](#checklist-for-every-pr) · [Approved UX](fixture-ux-plan.md)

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

**Next engineering scope** Start with the linked-worktree proof in [Phase 6](#phase-6--add-linked-worktree-cleanup). Verify the Docker image observation chain before trusting a carried start date. Keep the migration at [source comparison](#b0--check-the-migration-inputs) until the supported phone builds and rollback owners are confirmed.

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

Use the [autonomous-work handoff](../.agents/skills/autonomous-work/handoff-checklist.md) to record the approved stop point and repository actions privately.

### Start or resume

- [x] Record the owner's decision and link, covered phases and repos, permitted external effects, and stop point. Separate repository delivery, test-machine access, installation changes, and cleanup authority.
- [x] Check the worktree, changes already in progress, current branch, base and head revisions, and required tools. Use the pinned tools and recorded toolchain versions for each repo. Preserve unrelated changes.
- [x] For authorized PR delivery, verify the destination, base branch, access, required checks, and review rules. StorageBar targets `main` and owns the app and scanner.
- [x] Establish the recovery point and verify the fixtures are disposable and isolated from live report folders, Git roots, Docker engines, and schedules.
- [ ] On resume, check the last receipt against current Git, CI, the build under test, the installed state if applicable, and any unfinished effects. Refresh only the evidence invalidated by a change. Reconcile an uncertain outcome before retrying it.

### Checklist for every PR

Copy this checklist into the phase receipt when a PR starts. Each phase below has its own work checklist, definition of done, failure cases, and receipt. When a phase needs separate scanner and app PRs, record both under the phase. The app can use a synthetic scanner contract during review. Delivery follows dependency order.

- [ ] Record one deliverable, its dependencies, and which phase acceptance checks this PR owns. Name the recovery point and any external action it needs.
- [ ] Implement and verify the normal workflow and strongest relevant failure on fixtures. Keep the app usable at the phase boundary and rerun the affected sample walkthrough.
- [ ] Run `make check` for the app and scanner. Use `make scanner-check` for a focused scanner run. Record commands, expected and observed results, and the exact revision.
- [ ] Get independent review. Resolve material findings, then confirm required CI on the exact PR head. Repeat verification affected by later changes.
- [ ] Check the PR diff and included commits for unrelated changes and private evidence before publishing. Push, open, or merge within the recorded repository authorization. Record the PR and confirm its resulting state. A PR with local proof and pending review or CI stays open in the checklist.
- [ ] Record each authorized test installation or live check separately. Leave an explicit next action and any outstanding gate. Close the phase only after its definition of done and applicable gates are proven.

Use `Pending`, `In progress`, `Blocked`, or `Done` for each active PR. Each receipt records the repo, base, tested head, PR, expected and observed results, review and CI on that head, evidence references, recovery point, and next action with an owner. Keep machine identifiers, live reports, paths, object IDs, and approval details in the private record.

### PR receipt template

```markdown
#### Phase <N> · <repo and PR>

- **State** Pending
- **Base and tested head** <refs and commit SHA>
- **Dependency and recovery point** <last verified commit or installation state>
- **Verification** <command or walkthrough, expected result, observed result, evidence>
- **Independent review and CI** <review reference, required checks, exact head>
- **Authorized external effects** <verified result and safe private receipt reference, if applicable>
- **Blocker and next action** <specific gate or remaining step, owner>
```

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

- [ ] **5C.3a · Package** Verify the merged tree and CI. Rebuild privately from the reviewed revision. Record component hashes, effective rules, the current app and [rollback path](scanner.md#proposed-installation-and-rollback). The disposable build has a different identity. Rehearse the candidate pairing and rollback with synthetic data on an authorized isolated installation.
- [ ] **5C.3b · Preview** With approval for the named local installation, registration and read-only checks, verify the installed code matches the reviewed candidate. Confirm folder access, Scan Now publication in the unified log, the unchanged morning job and matching policy. Present a private preview of the exact folder, estimate, idle evidence and permanent effect. If none qualifies, leave the live trial open and continue independent work.
- [ ] **5C.3c · One action** Obtain explicit approval for that folder. Immediately recheck it in the original review session. Preserve the outcome and claim even if held or interrupted. Reconcile uncertainty before any further attempt.

**Definition of done**

- [ ] The installed worker accepts only its paired app and the exact single-use approval. Daily Reports remains usable if the worker is unavailable.
- [ ] The chosen folder and its staging area are absent. Tracked files and skipped items remain intact. The receipt, direct inspection and same-session rescan agree. Record free space separately from the estimate.

**Verification**

- [ ] Follow the [single-cache rehearsal](testing.md#single-cache-rehearsal). Test mismatched peers, missing registration, a changed policy and replay after relaunch. All must prevent removal. Verify one scan trigger and an intact report archive.
- [ ] Compare the reviewed and final identities, path state, receipt and next inventory. If the checkout, evidence or selection changed, record the hold. No automatic retry or claim reset.

**If the pilot stops** Before dispatch, a missing candidate can wait for a later read-only scan. After a recorded attempt, even a hold spends the pilot. A new click cannot reopen it. Preserve the claim and journal. Reconcile the outcome, then either defer live enablement or seek approval for a separately registered pilot with its own history, followed by a new preview and exact target decision.

**Receipt** In progress. The [merged tree](https://github.com/neonwatty/storage-bar/actions/runs/52413710086) passed CI. A clean package from `39d96c0` passed local `make check`, nested signature, sandbox, registration and component comparisons. The previous build passed signature verification. The exact candidate still needs an authorized isolated installation and rollback rehearsal. No live installation or removal.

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

**PR checklist**

- [ ] StorageBar scanner PR 6a owns the registered-worktree policy and exact Git removal and verification.
- [ ] StorageBar PR 6b binds the planner action and Caches Only choice to approval and History.

**Autonomous boundary.** Use disposable Git repositories through verification. The first live checkout needs its own approval. The approved action removes only the registered checkout and its covered generated files. Preserve the branch.

**Work checklist**

- [ ] Preserve the installed seven-day idle threshold. Recheck Git registration, worktree identity, published state, changes, and activity independently of age. Retain the holds that can apply to contained caches.
- [ ] Verify that the approved path and Git registration are gone and that the branch is still available.

**Definition of done**

- [ ] An eligible linked worktree can be removed through its precise Git operation. A worktree that changes after review is held.
- [ ] A worktree approval covers its included caches once. **Caches Only** keeps the worktree and limits the action to the selected generated directories.

**Verification**

- [ ] Run the app and scanner checks. Use a disposable repository with clean and dirty linked worktrees, an unpublished commit, and a locked checkout. Verify the age boundary and the **Caches Only** path. Change a checkout after approval, then compare its path and `git worktree list --porcelain` with the receipt.

**Receipt.** Planned. Live enablement depends on fixture evidence and owner-approved targets.

## Phase 7 — Add stopped-container cleanup

**Scope and dependencies.** Apply the verified batch flow to individually approved disposable containers on the identified OrbStack engine. Document how to opt in at creation with `maintenance.disposable=true`. Leave existing containers unchanged.

**PR checklist**

- [ ] StorageBar scanner PR 7a owns the stopped-container adapter and same-engine verification.
- [ ] StorageBar PR 7b connects the verified adapter to Review and History.

**Autonomous boundary.** Run fixtures on an isolated test engine. The first live pilot names only the approved container IDs and engine. Volumes and running containers stay outside scope.

**Work checklist**

- [ ] Require the existing disposable label, no mounts and no restart policy. Show the hold reason for unmarked containers. Check the exact container ID, exited state, planner eligibility and elapsed time since its latest `State.FinishedAt` on the same engine. Preserve stop-time precision or round the stop time forward so a resource cannot qualify before the boundary.
- [ ] Verify the ID is absent from that engine after the operation.

**Definition of done**

- [ ] Eligible stopped containers can be removed by exact ID. A restart, attached data, or engine change holds that item.
- [ ] The receipt reports verified targets and current holds individually.

**Verification**

- [ ] Run the app and scanner checks. Test a Docker timestamp just inside the threshold with nanosecond precision, the exact threshold, a future timestamp, and a missing timestamp. Only the exact threshold qualifies among these cases. On an isolated engine restart one of two approved stopped fixtures and confirm the other is the only removal. Check a wrong engine and a mounted fixture.

**Receipt.** Existing fixture checks passed at millisecond precision. The installed sub-millisecond boundary failure is reproduced. The precision fix, isolated engine verification, and owner-approved pilot are pending.

## Phase 8 — Prove Docker image eligibility

**Scope and dependencies.** This read-only work can start alongside 5D. Use durable daily observations from the same engine and the planner's effective image policy. Publish eligible and held entries through the read-only report.

**PR checklist**

- [ ] StorageBar scanner PR 8a owns dated same-engine image observations and policy proof.
- [ ] Use StorageBar PR 8b only if the app needs a change to display the reason or unknown size.

**Autonomous boundary.** Use replayed reports for policy decisions. Any authorized observation on a live engine is read-only. Image removal remains gated on Phase 9.

**Work checklist**

- [ ] Record stable image identity, first qualifying observation, references and continuity gaps. Reuse earlier dated evidence only when all required fields and continuity can be verified.
- [ ] Show the planner's eligibility reason and any unknown reclaim estimate in image details. Keep images out of approved cleanup batches until Phase 9.

**Definition of done**

- [ ] An image becomes ready only after the required history of being unreferenced on the same engine. A reference from a stopped container, an observation gap that breaks policy, or an engine change holds it.

**Verification**

- [ ] Run the scanner checks one tick before, at, and after the 30-day review boundary. Confirm a single observation, a stopped-container reference, an engine change, and a broken history cannot inherit earlier time. Open the report in the app and verify the reason is visible.

- [x] **Preliminary replay** Check elapsed-time boundaries and broken observation sequences with synthetic images. Keep live observations and removal outside this PR.
- [ ] **Before enablement** Verify the entire dated chain independently of the carried start time. Reject a claim older than the available evidence.

**Receipt.** Tests at `440d4b4` passed isolated `make check` with 95 scanner and 89 Swift tests. Replays covered 30 days ±1 ms, the 36-hour gap boundary, missing images, stopped containers and engine changes. A separate synthetic probe exposed a gap. A single prior row first seen yesterday could carry a 30-day start time into review. Treat that signal as unproven until 8a checks the chain. No live Docker access or action.

## Phase 9 — Add verified image cleanup

**Scope and dependencies.** Use proven Phase 8 entries. Bind each approval to the current engine, exact image identity, and agreed tag effects.

**PR checklist**

- [ ] StorageBar scanner PR 9a owns image identity, tag and reference rechecks, and independent inspection.
- [ ] StorageBar PR 9b connects eligible image actions with the established batch and receipt flow.

**Autonomous boundary.** Require Phase 8 evidence and isolated-engine verification before presenting exact IDs and tag effects for the first live trial.

**Work checklist**

- [ ] Recheck image references, identity, and tag changes immediately before removal.
- [ ] Verify removal of the image itself and represent uncertainty in recovered space.

**Definition of done**

- [ ] An eligible image can be removed through an exact-target operation. A newly referenced, retagged, or replaced image is held.
- [ ] Verification distinguishes an absent image from a changed tag or a still-present image.

**Verification**

- [ ] Run the app and scanner checks. Use disposable images sharing a layer, a multi-tag fixture, and a stopped-container reference. Add a reference or change a tag after approval and verify the hold. Compare the reported result with direct image inspection.

**Receipt.** Planned. Live enablement depends on image history evidence, isolated engine verification, and owner approval.

## Phase 10 — Edit cleanup rules in Settings

**Scope and dependencies.** Wire the fixture Settings layout to the planner's effective rules. Use the same policy interface for built-in thresholds and supported protections.

**PR checklist**

- [ ] StorageBar scanner PR 10a owns the effective-policy interface, validation, and versioning if the existing interface needs changes.
- [ ] StorageBar PR 10b wires the approved Settings layout to policy, rescan, and affected approvals.

**Autonomous boundary.** Use a fixture policy store for writes and recovery tests. Changing the installed policy requires authorization for the named settings and a record of the previous values.

**Work checklist**

- [ ] Display effective policy, supported item protections, and editable thresholds with the planner’s validation. Surface the cache activity classes and the worktree threshold constraint. Preserve the installed seven-day worktree value when consolidating the machine override into the settings source. Expose image timing as adjustable only once the planner supports changing it.
- [ ] Show **Scan to apply rules** after an edit and offer **Scan Now**. Invalidate affected approvals when the effective policy changes.

**Definition of done**

- [ ] An accepted rule edit affects the next report and makes affected approvals stale. Invalid input leaves the previous policy in force. The owner can see the effective values the scanner uses.

**Verification**

- [ ] Run the app and scanner checks. Change a threshold and a protection in fixtures, then compare the effective policy and eligibility after both a manual and a dated scan. Verify that final recheck uses those same values. Try a cache threshold below the planner minimum, a worktree threshold below its required floor, and a policy change during review.

**Receipt.** Flagging a rule edit and moving an item to Held after a rescan passed in Sample Data at `4ddb15a`. Connecting and validating durable planner policy is pending.

## Phase 11 — Manage the daily scan schedule

**Scope and dependencies.** Edit the existing daily job through a supported scheduler interface after the shared lock is deployed.

**PR checklist**

- [ ] StorageBar scanner PR 11a owns the scheduler interface and rollback behavior if the existing interface needs changes.
- [ ] StorageBar PR 11b wires the existing controls to the job preview and verified scheduler state.

**Autonomous boundary.** Prove edits on an isolated test installation. Leave the installed morning job running until a live schedule change is authorized. Update only the existing job and verify the resulting trigger.

**Work checklist**

- [ ] Wire **Scan daily**, **Time**, and **Next scan** to the installed job. Show the effective timezone and last successful scan.
- [ ] Update the existing job and provide the previous schedule for recovery. Use the installed morning time as the initial value.

**Definition of done**

- [ ] An accepted schedule edit yields one daily trigger at the selected time in the displayed timezone. The app reports what happened when the Mac was asleep or a scan was missed. The previous schedule can be restored.

**Verification**

- [ ] On an authorized test installation, change the scan time, turn daily scans off and on, and verify the next run after relaunch. Confirm one active trigger and one daily report when enabled. Verify wake and missed-run status. Restore the original schedule and verify the installed state again.

**Receipt.** The existing morning scan is working. Sample controls and next-run preview passed at `4ddb15a`. App control of the installed schedule and recovery verification are pending.

## Phase 12 — Share the workflow with CLI callers

**Scope and dependencies.** Use the existing planner commands and the approved-batch contract. Cover each adapter as it becomes available for app cleanup.

**PR checklist**

- [ ] Build on 5G read-only status and receipt lookup. Scanner PR 12a adds proposals and exact-batch execution through the shared approval service.
- [ ] Use StorageBar PR 12b if app changes are required for shared approval or receipt parity.

**Autonomous boundary.** Test simultaneous app and CLI use with fixtures. Scheduled or agent-driven execution still requires a fresh, exact owner-approved batch.

**Work checklist**

- [ ] Verify the 5G status and receipt contract across every enabled adapter, including stale scans and partial outcomes.
- [ ] Support read-only check-ins and proposals from a scheduled agent. Show the exact selection in the app for owner approval. No dedicated agent button is required.
- [ ] Route approved execution through the same authority and verification used by the app. Migrate the existing interactive `apply` path to that same effective policy, approval and journal, or obtain approval to retire it. Never leave an alternative path that skips the recheck.

**Definition of done**

- [ ] A CLI caller can prepare and inspect a batch. Execution validates one explicit approval for the exact targets and returns the same receipt as the app.

**Verification**

- [ ] Run the app and scanner checks. On fixtures, compare app and CLI output against the same report. Try the legacy command with a machine override, a stale batch, a mismatched approval and simultaneous execution from both entry points. Confirm the legacy command either follows the shared rules or refuses with no effect. Verify one recorded effect per approved target.

**Receipt.** Planned. The installed CLI provides plan, review, recheck, and verify, plus its existing interactive cache apply path. Unified app and CLI approval and receipt parity are pending.

## Storage release acceptance

**Scope and dependencies** Full storage completion requires 5C.3, 5D–5G and Phases 6–12. Keep the release candidate usable without a phone or service. Treat the release checklist and any fixes as separate PRs.

**Limited release** The owner can explicitly defer a cleanup type and advance to B after the remaining scope passes release acceptance. Keep deferred actions disabled in the app and CLI, document the limitation and leave the corresponding work and live trial open. Record a limited release separately from full storage completion.

- [ ] **Work** Rehearse install, upgrade and rollback on isolated Mac installations. Preserve bookmarks, prior receipts, policy, scanner paths and the existing morning job. Test the same release candidate on the development Mac and an authorized second Mac. Record each live trial separately.
- [ ] **Done** From one menu the owner can scan, see Ready and Held, adjust rules, approve an exact batch and reopen History. The CLI returns the same outcomes. Each enabled cleanup type has a verified live trial. Exactly one morning trigger runs when enabled. Scans alone never remove anything.
- [ ] **Verify** Run `make check` and the [second-Mac walkthrough](testing.md#second-mac-acceptance). Exercise a mixed selection with covered caches, skipped items, a changed checkout, an offline engine and an interrupted attempt. Verify no double counting or repeated effects. Compare terminal, app and independent disk, Git and Docker inspection. Restore the previous build and check reports and history.
- [ ] **Release decision** Review outstanding holds, supported adapters and rollback evidence. Obtain approval for the named rollout. Verify the installed version, first manual report and next scheduled report. Keep any unobserved scheduled run pending.
- **Receipt** Pending. Record versions, per-adapter trial outcomes, both Mac results, the recovery build and any disabled capability. The owner decides rollout scope.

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
