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

## Proposed delivery order

Finish the standalone storage workflow first. Start the migration inventory in parallel so service and repository decisions can wait. The [six runs](remaining-plan.md#longer-autonomous-runs) keep the existing phase IDs.

| Milestone | Exit condition |
| --- | --- |
| A · [Storage foundation](remaining-plan.md#phase-5--enable-real-cache-cleanup) | Pilot a single Next.js cache, then prove repeatable approved batches, dependency cleanup, History and read-only agent access. |
| C · [Complete storage](remaining-plan.md#milestone-c--expand-deterministic-cleanup) | Worktrees, containers, images, rules, the daily job and approved CLI execution pass [release acceptance](remaining-plan.md#storage-release-acceptance) on two Macs. An explicitly approved limited release can advance to B with deferred actions disabled and their trials open. |
| B · [Mac and server migration](remaining-plan.md#milestone-b--bring-bonsai-to-the-mac) | One menu shows storage and automation runs. The existing Swift service moves with a tested fallback. Both repos build independently and existing iPhone clients stay compatible. |
| D · [Connected experiences](remaining-plan.md#milestone-d--connect-the-experiences) | Show read-only storage health on iPhone. Evaluate notifications and remote approval separately. |

A run can cover multiple reviewed PRs. Changing repository ownership, installing or rebranding the app, and switching production traffic each need their own decision.

[Living checklists and receipts](remaining-plan.md#autonomous-run) · [Test guide](testing.md)
