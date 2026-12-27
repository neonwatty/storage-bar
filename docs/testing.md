# Testing StorageBar

| Check | Command |
| --- | --- |
| Formatting and strict lint | `make lint` |
| Debug tests | `make test` |
| Clean Release build | `make release` |
| Release index dead-code audit | `make dead-code` |
| Full local and CI gate | `make check` |

Xcode builds a Release index and Periphery uses it to check for unused code. Investigate each result before removing code. Add focused fixture tests for behavior changes. Fixture tests cover the dot, worktree overlap, partial cleanup, report freshness, and dated file selection. Confirm the newest malformed report produces an error instead of silently reading an older file.

## Second-Mac acceptance

Use an authorized Mac and record its macOS and Xcode versions and the exact app revision in a private receipt. Run `make check`, launch the built app, and exercise the menu bar affordance, quit and relaunch. Use the Release app to select a folder of synthetic dated reports, then quit and relaunch to confirm the bookmark works. Verify an empty report, a candidate report, and stale, incomplete, or unavailable input. Add manual scan concurrency testing when the scan service is connected. Check light and dark appearance and keyboard navigation.

When testing review or cleanup, use an isolated fixture root and disposable resources. Confirm that cancellation and a target that changes after review preserve the fixture. Record the observed files or object state separately from the app's success message. Live storage, agent writes, login items, and signing require the matching test scope. Keep connection details and live evidence out of Git.
