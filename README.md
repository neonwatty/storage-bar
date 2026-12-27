# StorageBar

StorageBar is a native macOS menu bar utility for reviewing cleanup opportunities across build caches, Git worktrees, and Docker containers and images.

The native prototype uses sample data to show the menu bar menu, cleanup review, and receipt. It makes no changes to storage. [The roadmap](docs/roadmap.md) describes the live integration.

## Run the prototype

```sh
make test
open .build/debug/Build/Products/Debug/StorageBar.app
```

Open **Review Cleanup…** from the drive icon. Switch between **Quick Review**, **Ready / Held**, and **Categories** at the top of the window. The same selection carries across layouts. Click **Clean** to try the simulated batch or **Reset Sample** to run it again. Use **Preview State** in the menu to try an empty, stale, or changed report.

## Development

Use macOS 15 or newer and an Xcode toolchain with Swift 6 and `xcrun swift-format`. The hosted quality job runs on macOS 26. No signing credentials are required for the local checks.

```sh
make check
make open
```

`make check` installs checksum-pinned XcodeGen, SwiftLint, and Periphery, checks formatting and lint, runs Swift tests, and builds and scans a clean Release configuration for unused code. `make open` generates and opens the Xcode project. Edit `project.yml` to change its configuration.

See [AGENTS.md](AGENTS.md) for repository rules and [the test guide](docs/testing.md) for local and second-Mac verification.
