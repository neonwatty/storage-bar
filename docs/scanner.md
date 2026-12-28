# StorageBar scanner

`Scanner/` owns the inventory, dated report generation, and scanner tests. The initial snapshot uses the scanner revision verified on the Mac (`21b5163`). It carries forward report schema v2, manual scan output, and the scheduled report's Phoenix date and history rules.

## Develop in this checkout

Use the Node version in `Scanner/.nvmrc`. The scanner has no runtime npm dependencies.

```sh
npm --prefix Scanner ci
make scanner-check
make check
```

The focused check verifies formatting, lints, type-checks, builds, and runs the fixture suite. Use `npm --prefix Scanner run format` to apply formatting. The full check also verifies the Swift app.

## Generate disposable reports

Run the built entry points with an explicit fixture config. An empty repository list and `"orbStack": false` keep the fixture independent of Git inventories and Docker.

```sh
npm --prefix Scanner run build
scratch_dir=$(mktemp -d /tmp/storagebar-scan.XXXXXX)
printf '{"diskPath":"%s","repositories":[],"orbStack":false,"worktreeDays":7}\n' \
  "$scratch_dir" > "$scratch_dir/maintenance.json"
STORAGEBAR_SCAN_LOCK_DIRECTORY="$scratch_dir/locks" \
  node Scanner/dist/maintenance/cli.js plan --config "$scratch_dir/maintenance.json" --json
STORAGEBAR_SCAN_LOCK_DIRECTORY="$scratch_dir/locks" \
  node Scanner/daily.mjs --config "$scratch_dir/maintenance.json" --report-dir "$scratch_dir/daily"
```

## Diagnostics

The scanner writes lifecycle events to stderr with the prefix `storagebar-scan`. Follow a scan by run ID. Events show the request, any wait for the inventory lock, acquisition, and the outcome. Elapsed times are in milliseconds. A killed scan may leave its last recorded event without a finish; the next acquisition shows the lock has recovered. A manual scan requested with `--json` keeps its report on stdout. The manual worker logs report publication under the same run ID so inventory completion and publication can be checked separately.

With a build containing the Phase 2 Swift worker, find manual scan events in the macOS unified log. The scanner-only rollout retained the older native worker, which discards stderr.

```sh
log show --last 30m --style compact --predicate 'subsystem == "me.neonwatty.storagebar" AND category == "Scan"'
```

Find scheduled scan events in the job’s private stderr file:

```sh
# Set job_plist to the installed morning job's LaunchAgent plist.
scan_log=$(plutil -extract StandardErrorPath raw "$job_plist")
rg '^storagebar-scan ' "$scan_log"
```

The packaged scanner uses macOS advisory locking. Build it with the pinned Node distribution and its headers and the Xcode command-line tools. An inventory subprocess retains the lock until it exits, even if its scanner process is killed. Both live entry points use the default private lock directory at `~/.local/state/storagebar`. Disposable tests set `STORAGEBAR_SCAN_LOCK_DIRECTORY` to a private directory in their fixture.

## Reviewed caches

Use the [temporary Git projects](../Scanner/test/cache-fixture.mjs) in `make scanner-check` to exercise removal. These tests create private project files, chat activity and process and Docker inventories. They keep the installed command and the daily job out of the test.

The interactive `apply` command accepts a single `--target` path and the same `--config` used to plan. Omitting the target retains whole-report review. The terminal displays the selected paths and requires a new interactive confirmation. Empty, repeated and unknown targets cannot broaden the selection. A mismatch in effective policy or Docker engine holds the attempt. Regenerate plans from older builds before reviewing caches because file evidence now retains nanosecond precision.

The app integration uses an ordered subset of the original report. Each step consumes one target, takes the inventory lock and checks fresh planner evidence. A removal changes the checkout, so another cache there can require a new scan. Each attempt moves the reviewed directory into a private sibling folder before checking its identity and contents again. It removes only inspected entries and checks for absence at both paths. If a build recreates the original path, that replacement stays intact. An uncertain result stops subsequent actions. Preserve any remaining `.storagebar-*` staging folder for reconciliation before retrying.

## Private cache worker

The menu bar app connects to an embedded XPC service for the [worker rehearsal](testing.md#private-worker-rehearsal). The regular scan helper and scheduled command have no route into this service. A scan can open a connection. A removal can only use the connection that produced the reviewed report.

Each peer checks the other's code signature against the expected bundle and pins the binary's code directory hash on the connection. The service also checks the user and protocol version before starting its private scanner. The test package has an isolated bundle ID, a fixed runtime and a worker that creates its own temporary projects. The client cannot supply a command, config file, report or external project.

The scanner session reads one explicit effective config, keeps the complete report in memory and issues a new token on every successful scan. A new scan retires the prior token. The journal records the approved batch and each started attempt before dispatch. The scanner checks the token, selection, approval ID and next index before calling the same locked cache adapter as interactive review. A lost response leaves an unverified attempt. The next scan can reconnect without retrying cleanup.

**Installation gate.** The ad hoc pair only proves the two components of a test build agree. Before a live pilot, review how the installed app, worker and scanner package will be identified independently, where the effective machine policy comes from and how to roll back. The current worker accepts only rehearsal builds. Shipping a live binding requires a separate reviewed change. No new scanner CLI operation accepts unattended removal requests.

## Rollout

The current app calls the installed `storage-maintenance` command and reads the existing report archive. Both installed entry points now use the scanner from this repo at `5332ad4`. For future updates, stage a package built from the tested revision. Confirm both entry points use the same effective config, including the seven-day worktree setting, before switching the live job. Switch the manual and scheduled entry points together after both prior scan processes are idle. Carry forward the report history and keep a rollback point for both previous executables and the job settings. [Phase 2 delivery checklist](remaining-plan.md#phase-2--coordinate-manual-and-scheduled-scans).
