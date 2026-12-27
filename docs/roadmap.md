# StorageBar roadmap

## First draft

- Use the native **Quick Review** layout. Show available space and scan time in the menu bar, and a compact ready and held summary in the review window. Keep individual items behind one-click detail views.
- Read the latest dated report from a user-selected folder through a read-only, app-scoped bookmark. A fresh and complete report lights the menu bar dot when it has a removal opportunity. Keep the scanner's reasons with the report.
- Offer **Scan Now** through the bundled report-only worker. Manual duplicates join the active worker. Manual results live beside the dated daily reports, with the last complete report preserved when an inventory is incomplete.
- Run selection and cleanup only in the sample workflow during this milestone. The daily scanner retains its existing schedule.

## Next milestones

[Native sample walkthrough and verification](fixture-ux-plan.md)

[Remaining PR phases, definitions of done, and verification receipts](remaining-plan.md)

- Coordinate manual and scheduled entry points through a shared scanner lock. [Scan Now phases and receipts](scan-now-plan.md).
- Authorize one exact batch from **Clean N items**. Recheck each target immediately before removal, verify each effect, and record the receipt. Start with disposable sample targets for caches before connecting Git and Docker removal.
- Surface effective policy and the daily scan schedule in Settings when the app can read and update them through supported interfaces.
- Let tools and agents use the same planner through the CLI. Keep all cleanup subject to the same explicit approval and verification.

Validate keyboard access, appearance, and errors locally, then run the exact reviewed build on a second Mac with isolated fixtures. [Test guide](testing.md).
