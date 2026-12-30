# Scan Scope in StorageBar

Start at the [local QA handoff](remaining-plan.md#local-qa-preparation). Keep the standalone app usable before Bonsai. The report bookmark, test projects, cleanup approvals and scan configuration have separate purposes.

### Phase 1 — Manage the existing scanner inventory

**Scope and dependencies**

Use the [scanner's existing configuration](scanner.md) for both manual and scheduled plans. Offer a native settings window in the normal app and an isolated preview in local QA. No full disk crawler, background job changes, live deployment or cleanup authority.

**Work checklist**

- [x] Edit repositories, their allowed Git worktree roots, protected folders and Docker inventory.
- [x] Preserve other settings and refuse conflicting or unsafe changes. Explain read scope and when changes take effect.
- [x] Make the editor discoverable from the report window and status menu. Separate practice data from the real configuration.

**Definition of done**

- [x] Edits persist after reopening and only affect future inventories. Cancelling leaves the source intact.
- [x] The user can narrow or clear the inventory without changing permissions, editing JSON or starting a scan.

**Verification**

- [x] With synthetic paths, test round trips, malformed settings, unsafe destinations, lock contention and stale drafts.
- [x] Check manual and scheduled inventories against isolated Git and Docker fixtures. Verify protected and out-of-scope worktrees cannot supply candidates.
- [x] Run `make project` and verify that the regular app embeds the editor with the existing sandbox entitlements on the main app. Compare the original configuration without publishing machine details.
- [x] Track final `make check`, signed QA walkthrough, independent review, required checks and landed revision in [PR #45](https://github.com/neonwatty/storage-bar/pull/45).

### How to use Scan Scope

In the regular app, choose **Scan Scope…** from **Daily Reports** or the status menu while viewing reports. Use **Add Repository…** to choose the top folder of a trusted Git repository. Decide which linked worktrees to include.

| Include | What happens on each scan |
| --- | --- |
| All linked worktrees | Include new worktrees anywhere Git registers them for this repository. This is the default for newly added projects. |
| Worktrees in selected folders | Include worktrees at or below the listed folders. Existing projects keep this mode on upgrade. An empty list includes none. |
| Individual worktrees | Include only checked paths. A new path starts unchecked. |

Uncheck a worktree in all or folder mode to exclude that exact path across modes. Check it again to clear the exclusion. In individual mode, unchecking removes the path from the selection. Selection, folder and exclusion lists are remembered separately. A path reused by a different branch keeps the same rule. Forget a missing path under **Saved paths no longer registered**. Use a protected folder for a restriction that also covers descendants.

**Refresh Worktrees** asks Git for current registrations without discarding your draft. The summary counts linked registrations within the draft scope. It omits the main checkout and counts protected paths as excluded. Git can keep a stale registration until it is removed. Locked, prunable or otherwise unsafe checkouts may be in scope and still held. The scanner checks activity and eligibility separately. Neither this list nor a scope change approves cleanup.

**Save Scope** applies to the next manual and daily inventories. Both ask Git again when they run. No background watcher is needed. Removing a row leaves the folder on disk. **Cancel** discards your draft. Previous reports remain until refreshed.

Protect a worktree or an ancestor to skip its detailed inventory. A protected folder inside a worktree holds that worktree and its generated folders for cleanup, even though the scanner can still read it. Remove a repository to stop listing its checkouts. System-wide disk capacity stays visible even with no repositories and Docker disabled. With repositories selected, the scanner also checks open file paths and Codex activity. Docker inventory is separate. Turning it off skips bind-mount evidence and can prevent cleanup rechecks. Saving never runs a scan or grants approval.

The editor is a separate, non-sandboxed Mac helper embedded in the regular app. It uses the existing private `maintenance.json`, the scanner’s inventory lock and the current account’s fixed paths. It accepts no location from a launch argument. Existing settings and scanner setup are required, including private configuration and lock directories. The editor preserves unrelated keys and rotates existing v1 policy revisions. Legacy report-only settings retain their format. A changed file requires a reload. Keep other manual editors closed while saving. The report bookmark only grants read access to reports. The [QA walkthrough](local-qa.md#practice-scan-scope) uses a practice file and no live helper.

### Receipt

Base and recovery point [#44](https://github.com/neonwatty/storage-bar/pull/44) at `c000685`. Focused Swift tests passed for settings persistence and conflicting edits. Both scanner entry points passed isolated coverage checks. A cross-check using editor output confirmed that a nested protection also holds sibling generated outputs within that worktree. The initial build at `5b207bb` passed 357 scanner, 204 Debug and six standalone Release tests but failed Periphery on two unused properties. Independent review identified null policy fields, trailing folder slashes and a lost publication ref after removing and re-adding a project in one draft. The fixes include regression tests. Focused Swift tests and lint passed. [PR #45](https://github.com/neonwatty/storage-bar/pull/45) carries the exact final revision, builds, signed practice checks, review and macOS CI. Deployment and live acceptance remain with the owner.

At `1793a92`, local checks passed 357 scanner tests, 207 Debug tests, six standalone Release tests, lint, builds and Periphery. The signed QA walkthrough verified save, reopen, cancel and both test projects remaining available. A second review found that Swift could combine equivalent Unicode spellings of scanner paths. The follow-up uses exact UTF-8 identities for rows, edits and serialization. Its regression fixture checks that both protections survive an unrelated edit. See the PR for the rerun on the final head.

### Phase 2 — Follow linked worktrees automatically

**Scope and dependencies**

Build on [#45](https://github.com/neonwatty/storage-bar/pull/45) at `d4443ad`. Couple the editor and the scanner configuration in one change. Keep existing folder rules and explicit protections intact. Use only disposable fixtures. Defer installation, real scans and Bonsai.

**Work checklist**

- [x] Default newly added repositories to all linked worktrees. Offer folder and individual selection, persistent per-repository exclusions and a refreshable summary.
- [x] Resolve registrations on each manual and scheduled scan. Preserve activity checks, guarded paths, approval checks and narrow legacy configurations.
- [x] Demonstrate the behavior in isolated QA and prevent incompatible settings from reaching an older scanner.

**Definition of done**

- [x] After saving once, a new linked worktree appears on the next scan without editing the rule. A removed one disappears from discovery. Exclusions survive repeated scans.
- [x] Existing configurations stay scoped to their folders. A primary, protected or explicitly excluded checkout cannot become a cleanup candidate.

**Verification**

- [x] Run fixture tests with real temporary Git worktrees added and removed after selection. Check both scan paths, explicit exclusions, narrower modes, active work outside old roots and malformed inputs.
- [x] Run Swift tests for discovery, exact path identity, save/reopen and compatibility. Verify the signed QA exercise, including a simulated registration while a draft is open.
- [x] Track `make check`, diff inspection, independent review and required macOS CI on the exact revision in [PR #46](https://github.com/neonwatty/storage-bar/pull/46).

**Receipt**

Focused Swift and scanner checks passed, including Git registrations outside prior folders, a pinned chat in a newly covered path, stale checkout replacement and removal. A trailing-space path failed the first fixture and passed after preserving Git path whitespace. The app refuses new rules if the installed scanner package lacks the [required capability](scanner.md#linked-worktree-scope). See the PR receipt for exact revisions, final checks and independent review. Production rollout remains separate.

At `31c1aa1`, the signed practice copy went from three discovered and two included to four discovered and three included. An exclusion survived saving, reopening and simulating that path again. The initial run passed 362 scanner tests, 216 Debug tests and six standalone Release tests. Periphery flagged an unread disclosure binding, now used for the disclosure help. Independent review identified duplicate repository rules, a replaced primary checkout and swapped linked checkouts. All three failed before repair and passed afterward in disposable fixtures. [PR #46](https://github.com/neonwatty/storage-bar/pull/46) tracks the final rerun and merge evidence.

At `025ae96`, a temporary Swift editor and both scanner entry points agreed on additions, removals and a saved exclusion. The second independent review identified a stale folder registration belonging to a different project and inconsistent handling of a trailing space during verification. Both cases failed before the fix. All three modes now check checkout ownership, and verification uses the same exact paths as discovery. The focused rerun passed 21 tests.

At `317f485`, the signed walkthrough passed all three modes. The full scanner suite found a regression when a linked checkout had no index. That condition now holds just the affected checkout. The existing regression passed on rerun, and a new fixture checked both entry points with a worktree registered using `--no-checkout`. Unrelated candidates remained available.

At `b7afc11`, the 368 scanner tests passed. Independent review then identified another valid intermediate state, a linked branch with no commits. A temporary Git fixture reproduced an incomplete inventory. Both manual and scheduled scans now hold only that registration until its first commit and include it automatically afterward. All ten focused scope tests passed after the fix.
