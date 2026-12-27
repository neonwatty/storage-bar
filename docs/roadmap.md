# StorageBar roadmap

## Approved first draft

The native Mac sample covers Review, Cleanup, History, and Settings. Review starts with Ready and Held and lets the owner approve an exact batch. History shows a result for each item. Settings shows idle thresholds, protections, and the next scan. [Native sample walkthrough and verification](fixture-ux-plan.md).

The live app can read dated reports and run a read-only Scan Now. The daily scanner retains its morning schedule. [Scan Now phases and receipts](scan-now-plan.md).

## Next milestones

- Land the report-backed Review and coordinate manual and daily scans.
- Connect exact-batch approval. Prove rechecks, execution, and durable receipts with disposable fixtures on a second Mac.
- Enable cache, worktree, and Docker adapters in stages. Require owner approval for the first live trial of each.
- Connect the existing Settings layout to policy and scheduling. Give CLI callers the same review and approval workflow.

[Autonomous run, living PR checklists, and verification receipts](remaining-plan.md#autonomous-run) · [Test guide](testing.md)
