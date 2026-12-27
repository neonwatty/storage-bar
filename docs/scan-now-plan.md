# Scan Now

**Outcome.** From StorageBar, request a fresh read-only inventory and see its result without waiting for the next scheduled report. Keep Reload Report as an independent disk read.

**Scope and sequence.** Use the installed planner as the only inventory engine. The existing daily job creates one immutable dated report per Phoenix day. Its launcher exits when today's report exists, so starting that job again cannot produce a current scan. A manual scan publishes a separate result and uses the latest dated report as history input. The app's existing folder grant stays read-only.

## Phase 1 — Publish a manual scan

**Scope and dependencies.** Embed a per-user, on-demand helper with one fixed operation. It runs the installed planner in report mode and publishes a manual result separate from the dated reports. A local lock gives simultaneous manual invocations one owner.

**Work checklist**

- [x] Package the helper and define the manual status and result contract.
- [x] Publish using an atomic file replacement and retain the last report on failure.
- [x] Exercise the runner on disposable fixtures.

**Definition of done**

- [x] The helper runs the planner's fixed report command with only dated history and publishes a validated result.
- [x] A second manual invocation during a run joins the existing work without starting a second planner.
- [x] A failed run leaves the last result accessible and preserves dated reports.

**Verification**

- [x] Run `make check`. Fixture runs verify command scope, success publication, failed or malformed output, and competing manual calls.
- [x] Inspect the Release bundle and verify the helper runs with ordinary user privileges.

**Receipt**

- Local phase commit `b063a55`. PR review and hosted CI pending.
- Host inspection confirms the scheduled job publishes each date once. Local `make check` passed, including fixture checks for a joined request, failed output, dated history, and preserving the previous result.
- Scheduled work does not acquire the new manual lock. Phase 3 covers cross-entry-point serialization.

## Phase 2 — Connect the native Scan Now action

**Scope and dependencies.** Use the Phase 1 helper from the sandboxed app. Offer the action for the connected scanner report folder. Surface scan progress, a new observation, and a failed or incomplete result in Quick Review.

**Work checklist**

- [x] Add Scan Now and disable repeated requests during an active request.
- [x] Read manual results alongside dated reports and keep the last complete report when the newest observation is incomplete.
- [x] Exercise the native review action in Release and inspect the persisted result.

**Definition of done**

- [x] Scan Now starts a fresh report through the helper on the owner Mac, while Reload Report only reads saved data.
- [x] During a scan, Quick Review keeps the previous report visible. Completion and failure update the status honestly.
- [x] Verify full Git coverage after the owner authorizes Desktop folder access for StorageBar.

**Verification**

- [x] Run `make check`. Tests verify report precedence, invalid result handling, and state when a scan is in progress.
- [x] From the Release app, request one live read-only scan. Confirm the returned observation is fresh and the dated report and LaunchAgent configuration retain their original checksums. Record aggregate evidence only.

**Receipt**

- Release app on the owner Mac started a real report-only scan at 2:50 p.m. Phoenix time on Dec 27, 2026. The native control showed progress and was disabled during the request.
- The manual result reported 628 held containers and three unavailable Git inventories. macOS attribution logs confirmed that Desktop folder access was awaiting permission for StorageBar. The result is incomplete, and Quick Review keeps the last complete report visible.
- Checksums of today's dated report and the existing LaunchAgent configuration matched before and after the scan.
- Final Release build reopened on the last complete report and showed **Scan incomplete** and **View Scan Issues**. Local `make check` passed.
- After the owner granted Desktop access, Release build `a6a58fa` started a new scan at 3:40 p.m. Phoenix time on Dec 27, 2026. It completed in about 4 minutes 52 seconds, covered all three configured Git repositories, and recorded zero inventory issues. The app showed 90 cache candidates and an estimated 119.8 GB. The dated report and LaunchAgent still matched their baseline checksums.
- The Held count on screen updated to 985. One parent accessibility value still exposed the previous count and needs a focused follow-up. PR review and hosted CI remain pending.

## Phase 3 — Serialize manual and scheduled scans

**Scope and dependencies.** Both entry points acquire the same lock through the scanner's supported interface. Verify against the scanner project and the installed job before deployment.

**Work checklist**

- [ ] Integrate a shared scanner-side lock with the scheduled entry point.
- [ ] Run both entry points concurrently in fixtures before updating the existing installation.

**Definition of done**

- [ ] A simultaneous manual request and daily trigger run one inventory at a time, and the daily trigger still retains its dated report and normal schedule.

**Verification**

- [ ] Start the two entry points against disposable reports and verify their order, report outputs, and recovery after either exits.

**Receipt**

- Pending scanner-side integration and fixture proof.
