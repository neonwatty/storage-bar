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
node Scanner/dist/maintenance/cli.js plan --config "$scratch_dir/maintenance.json" --json
node Scanner/daily.mjs --config "$scratch_dir/maintenance.json" --report-dir "$scratch_dir/daily"
```

## Diagnostics

The scheduled scanner currently prints a short run summary. The manual helper reads stdout for the report and discards stderr. Phase 2 introduces lifecycle logs for request, lock wait, lock acquisition, and completion. Its checklist includes finding a fixture run in the macOS system log and in the scheduled job’s private stderr file. Later approval and cleanup phases can use the same run IDs to connect those actions to their receipts. [Phase 2 logging checklist](remaining-plan.md#phase-2--coordinate-manual-and-scheduled-scans).

## Rollout

The current app calls the installed `storage-maintenance` command and reads the existing report archive. The next authorized scanner rollout can supply that command and the scheduled runner from this checkout. Confirm both entry points use the same effective config, including the seven-day worktree setting, before switching the live job. Carry forward the report history and keep a rollback point for the previous executables and job settings. [Phase 2 delivery checklist](remaining-plan.md#phase-2--coordinate-manual-and-scheduled-scans).
