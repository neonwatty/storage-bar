# Testing StorageBar

| Check | Command |
| --- | --- |
| Formatting and strict lint | `make lint` |
| Debug tests | `make test` |
| Clean Release build | `make release` |
| Release index dead-code audit | `make dead-code` |
| Full local and CI gate | `make check` |

Xcode builds a Release index and Periphery uses it to check for unused code. Investigate each result before removing code. Add focused fixture tests for behavior changes. The starter checks when the dot appears, whether the drive symbol is available, and whether the label communicates the count.

## Second-Mac acceptance

Use an authorized Mac and record its macOS and Xcode versions and the exact app revision in a private receipt. Run `make check`, launch the built app, and exercise the menu bar affordance, quit and relaunch. After the prototype connects to reports, use synthetic data to verify an empty scan, an eligible scan, stale or unavailable input, and that manual analysis coalesces with an active scan. Check light and dark appearance and keyboard navigation.

When testing review or cleanup, use an isolated fixture root and disposable resources. Confirm that cancellation and a target that changes after review preserve the fixture. Record the observed files or object state separately from the app's success message. Live storage, agent writes, login items, and signing require the matching test scope. Keep connection details and live evidence out of Git.
