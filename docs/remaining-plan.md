# StorageBar delivery plan

**Outcome.** Quick Review shows what can be cleaned, lets the owner approve a specific batch, and keeps a durable receipt. The daily scan and Scan Now feed the same planner. App and CLI callers use the same policy and verification.

**Current checkpoint.** The owner approved the native fixture UX as the first-draft baseline. The local Release walkthrough at `4ddb15a` verified the badge, selection, scan recovery, mixed receipts, and Settings. `make check` passed with 18 tests. [Fixture walkthrough and receipts](fixture-ux-plan.md).

The owner Mac also completed a live, read-only Scan Now with all three configured Git repositories and zero inventory issues. [Scan Now receipt](scan-now-plan.md#phase-2--connect-the-native-scan-now-action).

## UX baseline

- **Menu bar.** Show available space and the last scan or current status. The dot means a fresh, complete scan has at least one eligible cleanup opportunity. **Scan Now** and the morning scan refresh the same review workflow.
- **Review.** Lead with Ready and Held. Start with all Ready items included. Keep individual rows and hold reasons one click away. **Skip**, **Include**, **Include All**, and **Caches Only** edit the batch without adding checkboxes to the overview. A whole worktree covers its contained caches once.
- **Cleanup.** The displayed **Clean N items** button is the owner's one approval of that exact selection. Show progress, then a receipt in **History** with an outcome per item. Keep estimated size separate from observed free space.
- **Settings.** Put built-in idle thresholds, protections, and the daily scan time in one place. Show when rules need a rescan and when the next scan is due.
- **Agents.** Offer scan, review, and receipt lookup through the CLI. Cleanup uses the same exact-batch approval and verification as the app.

Keep **Sample Data** available for the walkthrough and regression checks. Simulated actions stay in the sample session. A live report can show eligible candidates for inspection. Only items with enabled adapters on a usable report can enter an approved batch. Stale or incomplete scans keep the last complete report available for inspection and offer a way to refresh it.

## Delivery gates

Each phase is a PR-sized change. Record the exact revision, PR, expected and actual verification, reviewer and CI status, and next action in its receipt. Run `make check` for StorageBar changes and `npm run check` in Engineering Managers when scanner code changes. Preserve the fixture walkthrough as each live capability lands. Keep real-machine evidence private.

Phase 4 requires an exact-build fixture run on an authorized second Mac before any app-driven live cleanup. Each first live adapter trial requires separate owner authorization for its exact targets. Changes to a live installation require authorization.

## Phase 1 — Land the report-backed review

**Scope and dependencies.** Bring the approved review layout to the read-only report path and land it with the existing Scan Now support. Use the same status and detail patterns as Sample Data.

**Work checklist**

- [ ] Align the report window with the fixture hierarchy and wording. Label report candidates according to their current action availability.
- [ ] Update the visible and accessible Held count from the same report snapshot.
- [ ] Put the read-only baseline through independent review and required CI at the current PR head.

**Definition of done**

- [ ] Quick Review opens with the correct available space, scan status, and counts. Visible and accessible Held counts agree after a reload.
- [ ] A complete report replaces the previous snapshot. An incomplete scan shows its status and retains the last complete report for inspection.
- [ ] Sample Data still reproduces the approved walkthrough. The read-only report path offers Scan Now, reload, and inspection.

**Verification**

- [ ] Run `make check`. In a Release build, walk through Ready, Held, empty, stale, and incomplete reports. Switch between two reports with different Held totals and compare the visible count with the accessibility value. Verify that Scan Now recovers from an incomplete scan when a complete snapshot arrives.
- [ ] Launch with `--sample`. Confirm the fixture badge still appears for Ready and clears for an out-of-date scan. Repeat the existing read-only Scan Now check against an authorized report folder.

**Receipt.** Live read-only Scan Now verified at `a6a58fa`; the sample walkthrough and visual badge verified at `4ddb15a`. Report layout, accessible Held refresh, independent PR review, and hosted CI are pending. [Live verification](scan-now-plan.md#phase-2--connect-the-native-scan-now-action).

## Phase 2 — Coordinate manual and scheduled scans

**Scope and dependencies.** Use the scanner as the shared lock owner. This is the remaining scanner phase in the [Scan Now plan](scan-now-plan.md#phase-3--serialize-manual-and-scheduled-scans). Make the scanner change through Engineering Managers, then verify it against StorageBar's existing request and report contract.

**Work checklist**

- [ ] Route both entry points through the same per-user inventory lock.
- [ ] Specify what each entry point publishes when it waits for the other. Preserve the dated report, history input, and scheduled cadence.
- [ ] Verify both installation versions and record the rollout and recovery steps.

**Definition of done**

- [ ] At most one inventory runs across manual and daily entry points. A repeated manual request joins the active manual scan.
- [ ] A scheduled tick arriving during a manual scan can still produce its dated report. Both entry points recover after an interrupted scan.

**Verification**

- [ ] Run `npm run check` in Engineering Managers. Start manual and daily fixture runs in both orders and inspect the recorded start and finish order. Interrupt a lock owner and verify the next request can complete.
- [ ] Run `make check`, then verify normal Scan Now and daily report discovery against the coordinated scanner. Record archive and schedule checks after an authorized installation.

**Receipt.** Planned. The existing manual lock and independent scheduled job are verified. The shared lock and live rollout are pending.

## Phase 3 — Review and approve one exact batch

**Scope and dependencies.** Attach the approved selection controls to the report planner and validate the exact-batch approval with synthetic reports and an approval-only test executor. Live reports remain inspectable until an execution adapter is enabled.

**Work checklist**

- [ ] Freeze the report, effective policy, and ordered targets at approval. Record each target's stable identity and action.
- [ ] Bind **Skip**, **Include**, **Include All**, and **Caches Only** to the planner selection. Keep the overview, detail, and **Clean N items** count in sync.
- [ ] Make approval single-use. Route changed or stale input back to a fresh review.

**Definition of done**

- [ ] Clicking **Clean N items** approves the displayed eligible selection. A worktree and its covered caches count once, and a changed selection or report requires fresh approval.
- [ ] An empty batch or a stale or incomplete report cannot be approved. Duplicate submissions cannot start a second job. A live report cannot start a test execution.

**Verification**

- [ ] Run `make check`. Exercise overlap, skipping, cache-only substitution, empty batches, changes between review and approval, and duplicate clicks. Inspect the resulting fixture batch and match its exact targets against the reviewed selection.

**Receipt.** The selection walkthrough passed at `4ddb15a`. The immutable planner batch and approval flow are pending.

## Phase 4 — Prove execution and receipts on disposable fixtures

**Scope and dependencies.** Consume the approved batch from Phase 3. Use the planner for rechecks, an isolated cache fixture for execution, and an independent check for the result.

**Work checklist**

- [ ] Recheck immediately before each action. Keep execution bound to the target identity and approved operation.
- [ ] Persist the batch and per-target attempts. Record removed, held, already gone, failed, not run, and unverified outcomes. Record the reason when cancellation or interruption leaves items not run.
- [ ] Connect the existing progress, receipt, and History views to actual fixture execution. Keep estimated cleanup size and timestamped free-space observations separate.

**Definition of done**

- [ ] Durable receipts account for every approved item. A report or process claiming success alone cannot produce a verified removal.
- [ ] An item whose identity or eligibility changes is held. A second request after interruption reconciles the result and requires a fresh approval for further actions.

**Verification**

- [ ] Run `make check`. Use disposable directories to test a successful removal, a target replaced before execution, a target already removed, a permission denial, cancellation, and a process interruption after one item. Compare the receipt with observed filesystem state and reopen History after relaunch.
- [ ] Run the exact reviewed build on an authorized second Mac. Verify folder access survives relaunch, a dated report loads, Scan Now works with fixtures, and the receipt agrees with the second Mac's filesystem. Use the [second-Mac test guide](testing.md#second-mac-acceptance) for the private run record.

**Receipt.** Progress, mixed outcomes, and receipt navigation passed in the sample at `4ddb15a`. The fixture executor, durable data, and second-Mac gate are pending.

## Phase 5 — Enable real cache cleanup

**Scope and dependencies.** Use the verified batch and receipt flow with the existing planner's generated-output rules. Finish Phase 4 before piloting live removal.

**Work checklist**

- [ ] Enable the live **Clean N items** control for eligible generated output under configured roots once the cache adapter can recheck and verify it.
- [ ] Make a report-only preview of the first live batch and get owner approval for its exact targets.

**Definition of done**

- [ ] Quick Review can safely remove eligible generated output and show a verified receipt. Files in a protected, tracked, mounted, active, or changed target cause the item to be held.
- [ ] A post-cleanup scan reflects the resulting filesystem state.

**Verification**

- [ ] Run `make check` and the scanner checks for any adapter changes. On fixtures, re-create a cache at the same path between review and execution and verify the replacement survives. Verify a symlink, tracked content, and an active checkout each hold the item.
- [ ] Under the owner's approved pilot scope, remove one small eligible cache. Inspect the exact target before and after, then confirm that the receipt and next report agree.

**Receipt.** Planned. Live approval and pilot evidence are pending.

## Phase 6 — Add linked-worktree cleanup

**Scope and dependencies.** Reuse the approved-batch and receipt flow. Target individual registered worktrees through Git and keep primary, protected, and tool-managed checkouts held under planner policy.

**Work checklist**

- [ ] Use seven idle days as the initial qualification threshold. Recheck Git registration, worktree identity, published state, changes, and activity independently of age.
- [ ] Verify that the approved path and Git registration are gone and that the branch is still available.

**Definition of done**

- [ ] An eligible linked worktree can be removed through its precise Git operation. A worktree that changes after review is held.
- [ ] A worktree approval covers its included caches once. **Caches Only** keeps the worktree and limits the action to the selected generated directories.

**Verification**

- [ ] Run the app and scanner checks. Use a disposable repository with clean and dirty linked worktrees, an unpublished commit, and a locked checkout. Verify the age boundary and the **Caches Only** path. Change a checkout after approval, then compare its path and `git worktree list --porcelain` with the receipt.

**Receipt.** Planned. Live enablement depends on fixture evidence and owner-approved targets.

## Phase 7 — Add stopped-container cleanup

**Scope and dependencies.** Apply the verified batch flow to individually approved disposable containers on the identified OrbStack engine.

**Work checklist**

- [ ] Check the exact container ID, stopped state, age, and planner eligibility on the same engine.
- [ ] Verify the ID is absent from that engine after the operation.

**Definition of done**

- [ ] Eligible stopped containers can be removed by exact ID. A restart, attached data, or engine change holds that item.
- [ ] The receipt reports verified targets and current holds individually.

**Verification**

- [ ] Run the app and scanner checks. On an isolated test engine, approve two stopped fixtures, restart one before execution, and confirm only the eligible fixture is gone. Repeat with a wrong engine and a mounted fixture, then compare direct inventory with the receipt.

**Receipt.** Planned. Isolated engine fixtures and owner-approved pilot targets are pending.

## Phase 8 — Prove Docker image eligibility

**Scope and dependencies.** Use durable daily observations from the same engine and the planner's effective image policy. Publish eligible and held entries through the read-only report.

**Work checklist**

- [ ] Record stable image identity, first qualifying observation, references, and continuity gaps.
- [ ] Show the planner's eligibility reason and any unknown reclaim estimate in image details. Keep images out of approved cleanup batches until Phase 9.

**Definition of done**

- [ ] An image becomes ready only after the required history of being unreferenced on the same engine. A reference from a stopped container, an observation gap that breaks policy, or an engine change holds it.

**Verification**

- [ ] Run the scanner checks with dated fixtures on either side of the configured boundary. Add and remove references, change the engine identity, introduce a gap, and verify each eligibility transition in the report. Open that report in the app and verify the reason is visible.

**Receipt.** Planned. Existing disk and history observations are inputs. Actionable image eligibility proof is pending.

## Phase 9 — Add verified image cleanup

**Scope and dependencies.** Use proven Phase 8 entries. Bind each approval to the current engine, exact image identity, and agreed tag effects.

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

**Work checklist**

- [ ] Display effective policy, supported item protections, and editable thresholds with validation.
- [ ] Show **Scan to apply rules** after an edit and offer **Scan Now**. Invalidate affected approvals when the effective policy changes.

**Definition of done**

- [ ] An accepted rule edit affects the next report and makes affected approvals stale. Invalid input leaves the previous policy in force. The owner can see the effective values the scanner uses.

**Verification**

- [ ] Run the app and scanner checks. Change a threshold and a protection in fixtures and compare eligibility before and after a rescan. Try an invalid threshold and a policy change during review.

**Receipt.** Flagging a rule edit and moving an item to Held after a rescan passed in Sample Data at `4ddb15a`. Connecting and validating durable planner policy is pending.

## Phase 11 — Manage the daily scan schedule

**Scope and dependencies.** Edit the existing daily job through a supported scheduler interface after the shared lock is deployed.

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

**Work checklist**

- [ ] Provide structured scan status, ready and held targets, and receipt lookup through the CLI.
- [ ] Route approved execution through the same authority and verification used by the app.

**Definition of done**

- [ ] A CLI caller can prepare and inspect a batch. Execution validates one explicit approval for the exact targets and returns the same receipt as the app.

**Verification**

- [ ] Run the app and scanner checks. On fixtures, compare app and CLI output against the same report. Try a stale batch, a mismatched approval, and simultaneous execution from both entry points. Verify one recorded effect per approved target.

**Receipt.** Planned. The installed CLI provides plan, review, recheck, and verify, plus its existing interactive cache apply path. Unified app and CLI approval and receipt parity are pending.
