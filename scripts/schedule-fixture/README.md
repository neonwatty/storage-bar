# One isolated daily job

Use only on the authorized test Mac, in its signed-in GUI session with the system zone set to America/Phoenix. The driver can register a real temporary job. CI type-checks the driver and runs a synthetic registry. The app contains neither.

Build from the reviewed checkout with the scanner's pinned Node version and dependencies. Use a new private directory and physical copies of the reviewed files. Keep this directory intact until the job is verified off. There is no login persistence.

```sh
set -eu
umask 077
npm --prefix Scanner run build
id=$(uuidgen | tr '[:upper:]' '[:lower:]')
base="/private/tmp/StorageBarSchedule-$id"
mkdir -m 700 "$base"
mkdir "$base/Scanner"
cp "$(command -v node)" "$base/node"
cp Scanner/daily.mjs "$base/Scanner/"
cp -R Scanner/dist "$base/Scanner/"
"$base/node" "$base/Scanner/daily.mjs" --help
xcrun swiftc -swift-version 6 -warnings-as-errors Scheduling/*.swift \
  scripts/schedule-fixture/Driver/*.swift scripts/schedule-fixture/main.swift -o "$base/driver"
fixture() { "$base/driver" "$id" "$@"; }
fixture prepare
fixture read
```

Expect `09:30-off`. The driver creates a single calendar plist, an empty home, private reports and locks, and a fixed configuration with no repositories or Docker access. It clears the job environment and invokes only the copied daily reporter. The label is `com.storagebar.fixture.<uuid>`. No path or label arguments are accepted.

For an authorized registration rehearsal, keep the UUID and original plist checksum in the private receipt. Each edit requires the state just read. When observing a real occurrence, replace every 10:15 below with an upcoming Phoenix time distinct from the 09:30 baseline and 11:00 failure target. The reported next instant is in UTC.

```sh
fixture set 09:30-off 09:30-on
fixture set 09:30-on 10:15-on
fixture set 10:15-on 10:15-off
fixture set 10:15-off 10:15-on
fixture fail-load 10:15-on 11:00-on
fixture read
```

After the expected report arrives, confirm the fixture is idle and still enabled at the chosen time. Restore and disable the same job.

```sh
fixture read
fixture set 10:15-on 09:30-on
fixture read
fixture set 09:30-on 09:30-off
fixture read
```

Expect `restored` and `10:15-on` after the injected load failure. Compare the original checksum after restoring 09:30. Verify the final read says `09:30-off` with no next trigger. Retain the test receipt privately.

The driver checks the saved bytes and the active job's path, arguments and calendar. Before loading or unloading the fixture the editor acquires the scanner’s inventory lock and checks the job again. A running scan, missing or empty runtime or module, incompatible lock directory, changed print format or mismatched state stops these edits. The file checks cover access, type and presence. The help command above checks module loading. Only a completed run verifies publication. A trigger that arrives after the edit wins the lock can be superseded before inventory begins. Wait for an active scan to finish and read again. If verification still fails, retain the directory, inspect only the test label and reconcile its registration before any further edits. Never use a new identity to work around a failed rollback.
