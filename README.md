# StorageBar

StorageBar is a native macOS menu bar utility for reviewing cleanup opportunities across build caches, Git worktrees, and Docker containers and images.

The first draft uses Quick Review and reads the latest completed daily report from a folder you choose. [The roadmap](docs/roadmap.md) describes the live cleanup integration.

## Run the app

```sh
make release
open .build/release/Build/Products/Release/StorageBar.app
```

Click **Choose Report Folder…** and select the folder where the daily scanner saves its dated JSON reports. StorageBar remembers the folder with read-only access. It checks for fresh reports while open, and **Reload** reads the folder on demand. With the managed daily folder selected, **Scan Now** runs the installed report-only planner and publishes a separate manual snapshot. If part of the scan fails, the last complete report remains visible with the scan issues.

The daily report is read-only in the app. Use **Sample Data** in the menu bar to try scanning, cleanup, receipts, and settings with fixtures. To open an isolated sample session directly, run:

```sh
open -n .build/release/Build/Products/Release/StorageBar.app --args --sample
```

Use the **Sample Data** picker to start a scenario. Each scenario resets the sample inventory and history. Sample rule and schedule edits last for the session.

## Development

Use macOS 15 or newer and an Xcode toolchain with Swift 6 and `xcrun swift-format`. The hosted quality job runs on macOS 26. No signing credentials are required for the local checks.

```sh
make check
make open
```

`make check` installs checksum-pinned XcodeGen, SwiftLint, and Periphery, checks formatting and lint, runs Swift tests, and builds and scans a clean Release configuration for unused code. `make open` generates and opens the Xcode project. Edit `project.yml` to change its configuration.

See [AGENTS.md](AGENTS.md) for repository rules and [the test guide](docs/testing.md) for local and second-Mac verification.
