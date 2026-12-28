# StorageBar roadmap

## Bonsai for Mac

StorageBar is becoming the home of **Bonsai for Mac**. The menu bar should answer two questions at a glance. What can I clean up? Which scheduled runs need attention? Keep details in Review, with a record of what actually happened in History. Core workflows run on the Mac even when an iPhone has never been connected.

Today the live app reads dated reports and runs a report-only **Scan Now**. The morning job and manual scanner share one inventory lock. Use **Sample Data** to walk through selection, cleanup, History and Settings. [Scan receipts](scan-now-plan.md) · [Native sample](fixture-ux-plan.md)

## Where the code will live

| Proposed repository | Responsibilities |
| --- | --- |
| `bonsai-mac` (this repository) | One native menu bar app, storage planner and worker, local Codex reader, CLI, authenticated Swift server and versioned BonsaiKit Swift package |
| `bonsai-ios` (from [Codex Automation Browser](https://github.com/neonwatty/codex-automation-browser)) | Optional phone client, sign-in, navigation, device tests and release pipeline. Pin BonsaiKit and support compatible server versions. |

In the planned workflow, agents can inspect a report and propose a selection through the CLI. The owner approves an exact batch. The Mac rechecks each item and records its outcome. The phone starts with read-only access.

## Delivery order

| Milestone | Exit condition |
| --- | --- |
| A · [Storage foundation](remaining-plan.md#phase-3--review-and-approve-one-exact-batch) | Phases 1–2 shipped and Phase 3 verifies sample approvals. Next, prove execution on disposable fixtures on two Macs, then verify one approved cache removal in Phase 5. |
| B · [Mac and server migration](remaining-plan.md#milestone-b--bring-bonsai-to-the-mac) | The Mac works independently. The existing iPhone client can still read its data. Each repo builds on its own. |
| C · [More cleanup types and controls](remaining-plan.md#phase-6--add-linked-worktree-cleanup) | Phases 6–12 cover worktrees, containers, images, settings, the daily job and approved CLI execution. Read-only CLI status comes earlier in B. |
| D · [Connected experiences](remaining-plan.md#milestone-d--connect-the-experiences) | Start with storage health on iPhone. Evaluate notifications and remote approval separately. |

Plan the migration alongside A. Changing ownership, rebranding the installed app and switching production traffic each need their own decision. Phase 4 can proceed independently of the migration.

[Living checklists and receipts](remaining-plan.md#autonomous-run) · [Test guide](testing.md)
