# StorageBar roadmap

## First prototype

- Display free space, report freshness, and eligible items by category in one popover. Show a dot on the menu bar icon for any eligible cleanup opportunity.
- Use the existing report format through a read-only adapter. Show why each held item is ineligible.
- Run analysis daily in the morning. Add **Analyze now** for a manual check and reuse an in-progress scan. Make missed scans and stale results visible.
- Show the effective rules in settings. Validate edits against the same policy the scanner and agent use. Start with build output and dependencies, whole worktrees, containers, and images.

## Approved cleanup and agent check-ins

- Use the same review window for a person acting directly and an agent proposing a batch. Ask for owner approval of every exact batch in the app.
- Recheck each target just before the effect. Hold anything that changed, and verify and record each outcome. Test these paths with disposable fixtures before connecting live cleanup.
- Give agent check-ins their own schedule and a pause control. Keep daily scan observations independent of that schedule so Docker history remains useful. Agents can read status, request analysis, or prepare a proposal. Executing cleanup requires the approved batch.
- Add narrowly scoped custom cleanup recipes after the built-in rules and verification flow are working.

## Evidence

Validate appearance, keyboard access, and errors locally first. Then test the exact reviewed build on a separate Mac with fixture reports and isolated settings. See [the test guide](testing.md).
