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

- Local phase commit. PR review and hosted CI pending.
- Host inspection confirms the scheduled job publishes each date once. Local `make check` passed, including fixture checks for a joined request, failed output, dated history, and preserving the previous result.
- Scheduled work does not acquire the new manual lock. Phase 3 covers cross-entry-point serialization.

## Phase 2 — Connect the native Scan Now action

**Scope and dependencies.** Use the Phase 1 helper from the sandboxed app. Offer the action for the connected scanner report folder. Surface scan progress, a new observation, and a failed or incomplete result in Quick Review.

**Work checklist**

- [ ] Add Scan Now and disable repeated requests during an active request.
- [ ] Read the manual result alongside the dated reports and show the newest observation.
- [ ] Verify the exact Release app through the normal menu or review action.

**Definition of done**

- [ ] Scan Now starts a fresh report through the helper on the owner Mac, while Reload Report only reads saved data.
- [ ] During a scan, Quick Review keeps the previous report visible. Completion and failure update the status honestly.

**Verification**

- [ ] Run `make check`. Tests verify report precedence, invalid result handling, and state when a scan is in progress.
- [ ] From the Release app, request one live read-only scan. Confirm the returned observation is fresh and the dated report and LaunchAgent configuration retain their original checksums. Record aggregate evidence only.

**Receipt**

- Revision, PR, Release, and live check pending.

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
