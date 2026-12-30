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
- [ ] Run `make project` and `make check` on the signed QA and regular targets. Compare the original configuration without publishing machine details.

### How to use Scan Scope

In the regular app, choose **Scan Scope…** from **Daily Reports** or the status menu while viewing reports. Select a trusted Git repository, then add the folders containing its linked worktrees. Each repository starts with no worktree folders. An empty list still lets Git list registered checkouts. The primary checkout stays held. Removing a row changes the draft and leaves the folder on disk. Use **Save Scope** for future manual and daily scans, or **Cancel** to discard your draft. Earlier reports remain until refreshed.

Protect a worktree or an ancestor to skip its detailed inventory. A protected folder inside a worktree holds that worktree and its generated folders for cleanup, even though the scanner can still read it. Remove a repository to stop listing its checkouts. System-wide disk capacity stays visible even with no repositories and Docker disabled. With repositories selected, the scanner also checks open file paths and Codex activity. Docker inventory is separate. Turning it off skips bind-mount evidence and can prevent cleanup rechecks. Saving never runs a scan or grants approval.

The editor is a separate, non-sandboxed Mac helper embedded in the regular app. It uses the existing private `maintenance.json`, the scanner’s inventory lock and the current account’s fixed paths. It accepts no location from a launch argument. Existing settings and scanner setup are required, including private configuration and lock directories. The editor preserves unrelated keys and rotates existing v1 policy revisions. Legacy report-only settings retain their format. A changed file requires a reload. Keep other manual editors closed while saving. The report bookmark only grants read access to reports. The [QA walkthrough](local-qa.md#practice-scan-scope) uses a practice file and no live helper.

### Receipt

Base and recovery point [#44](https://github.com/neonwatty/storage-bar/pull/44) at `c000685`. Focused Swift tests passed for settings persistence and conflicting edits. Both scanner entry points passed isolated coverage checks. A cross-check using editor output confirmed that a nested protection also holds sibling generated outputs within that worktree. See the PR receipt for final builds, signed practice checks, independent review and macOS CI. Deployment and live acceptance remain with the owner.
