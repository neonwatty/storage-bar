# StorageBar fixture walkthrough

The owner approved the first-draft native Mac experience as the baseline for live integration. The walkthrough uses the existing review window, sample data, and plum accent. The sample session is isolated from the daily report, scan worker, filesystem cleanup, and scheduler. [Delivery phases](remaining-plan.md).

## Phase 1 — Complete the sample review loop

**Scope and dependencies.** Extend the existing Quick Review sample. Provide an isolated launch option for the walkthrough.

**Work checklist**

- [x] Connect the sample menu and badge to fixture status.
- [x] Show ready and held groups, selection edits, and simulated Scan Now.
- [x] Demonstrate blocked, empty, and recovering scans.

**Definition of done**

- [x] The reviewer can launch directly into Sample Data, scan, and see the badge and summary update.
- [x] A stale or incomplete scan cannot authorize cleanup. Retry has an understandable path back to a fresh report.

**Verification**

- [x] Launch with `--sample` and exercise Ready, Nothing to clean, Scan out of date, and OrbStack offline using the sample picker. Confirm the sample path starts no live scan watcher.

**Receipt.** Passed on the local Release build from this prototype revision. A Mac accessibility walkthrough exercised the four initial scenarios, confirmed the stale and offline recovery paths, and checked editing and including the resulting batch. Capturing the status item in Ready and Scan out of date confirmed the visible dot changes with eligibility. The fixture-only launch skips the live report watcher. Owner UX sign-off is recorded. Independent PR review and hosted CI are pending.

## Phase 2 — Connect results, History, and Settings

**Scope and dependencies.** The ready batch from Phase 1 drives simulated cleanup. Settings change only the sample policy.

**Work checklist**

- [x] Show progress and the receipt for the exact approved selection.
- [x] Keep multiple receipts reachable from History and exercise partial results.
- [x] Make per-type eligibility, one protection example, and daily timing editable in Settings.

**Definition of done**

- [x] The reviewer can skip or include items, choose Caches Only, clean the displayed batch, and inspect the result again from History.
- [x] A kept or newly ineligible item moves to Held after a simulated scan. Settings clearly show the next sample scan.

**Verification**

- [x] Run `make check`. In the sample app, walk through mixed outcomes, offline recovery, an interrupted batch, and changing a rule before rescanning.
- [x] Exercise the menu and native screens locally. Record any steps still pending owner review.

**Receipt.** `make check` passed with 18 tests, a Release build, and no unused code. The built app showed one removed and three not run on interruption and three removed and one held when the checkout became active. Both results reopened through History. Changing the Atlas protection moved the worktree to Held after a sample scan. Toggling the simulated daily scan hid and restored the next scan. Sample session data resets on relaunch. Owner UX sign-off is recorded. Independent PR review and hosted CI are pending.
