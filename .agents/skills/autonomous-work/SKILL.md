---
name: autonomous-work
description: Carry approved StorageBar work from scope through implementation, verification, and authorized delivery. Use when the owner opts into autonomous mode or names this skill. Planning or editing this skill alone does not start a run.
---

# Autonomous work in StorageBar

## Establish the boundary

Read [AGENTS.md](../../../AGENTS.md), [the roadmap](../../../docs/roadmap.md), and [the test guide](../../../docs/testing.md). Record the goal, exact owner decision, branch, ordered work, proof, recovery point, and stop condition. Check repository state, local tools, and required access before implementation. If publishing, verify the destination, branch rules, and triggered jobs.

Present the access results and planned PR sequence, including what each PR proves. Call out any missing approvals for external effects or testing on another machine. Keep routine, reversible choices moving within scope. Use the [handoff checklist](handoff-checklist.md) in a private run record. Do not publish machine identifiers, personal paths, live reports, or credentials.

## Implement and verify

- Complete one reviewable slice at a time. Use focused Swift Testing with disposable fixtures. Test the strongest realistic failure as well as the normal workflow.
- Follow SwiftUI Pro for UI changes. Regenerate the project after target changes and run `make check` for formatting, lint, Debug tests, Release build and Periphery. Record exact revisions and output.
- For authorized hands-on testing, follow the [test guide](../../../docs/testing.md). Use the built app and compare results with saved evidence. Recheck anything invalidated by a change.
- Get independent review before delivering a PR. Resolve material findings and check the required CI at the exact head. Follow approval scope for pushes, merges, test installs, and distribution. Confirm the resulting state after each authorized effect.

## Keep cleanup authority explicit

Scanning, proposed batches, and scheduling are read-only unless the approved scope explicitly says otherwise. Real cleanup requires owner approval of exact targets and effects, a fresh check, and a per-target receipt. If state or the authorized target set changed, preserve any completed results and hold the affected items. A retry needs fresh evidence and any approval the prior attempt consumed.

Stop at the approved boundary. Leave useful evidence, the next action, and any genuine blocker. Before resuming, reconcile Git, the build under test, remote state, and incomplete effects.
