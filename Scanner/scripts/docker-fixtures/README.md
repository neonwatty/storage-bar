# Disposable OrbStack fixtures

This development tool belongs to [Phase 7 preparation](../../../docs/remaining-plan.md#7-preparation--create-docker-test-resources). It ships outside the scanner package. CI uses an in-memory engine and disposable files. The CLI is for explicitly authorized tests on the designated MacBook Air with OrbStack already running.

Use the scanner's pinned Node version, install from the lockfile and run `npm --prefix Scanner run build`. Keep each run in a fresh, physical 0700 directory outside the checkout under a common 0700 parent. The parent holds the fixture inventory lock. Serialize all other use of the test engine.

Put a 0600 `expected.json` in the run directory with four string fields from the independently verified private preflight.

| Field        | Expected value                                                  |
| ------------ | --------------------------------------------------------------- |
| `hostname`   | Node `os.hostname()` on the designated MacBook Air              |
| `engineId`   | Exact OrbStack Docker engine ID                                 |
| `cliHash`    | Lowercase SHA-256 hex of the Docker CLI binary                  |
| `configHash` | Lowercase SHA-256 hex of the original Docker configuration file |

Use the physical absolute run path and replace `ACTION` with one operation at a time.

```sh
node Scanner/scripts/docker-fixtures.mjs --macbook-air --context orbstack "$run" ACTION
```

1. Run `preflight` once. Expect an empty engine, default networks and unchanged Docker Desktop routing. A private CLI context points only to the verified local socket. No credentials are copied. Keep the private context, pins and append-only `manifest.jsonl` with the run. Each line contains a `record` and its checksum. Inspect the last record for the inventory, pending intent, completed scanner comparisons and any hold.
2. Use `setup` to pull the pinned Linux arm64 BusyBox image, tag it and leave two labeled containers exited. Each opts in at creation with `maintenance.disposable=true`. Use `inspect` for an unchanged inventory and `restart` once to verify a later stop for the first container. The scan uses the actual clock. Fresh stops and new unreferenced images must be held. Elapsed-time trials and controlled-clock replay belong to separate checks.
3. Use `teardown` to retire only unchanged test objects. Expect a closed run with zero images and containers. A failed inspection, a changed host or a running or unrecognized object holds the run. Preserve the journal. Never change the host to force a pass. When testing app-driven cleanup instead, use `verify-empty` after all app receipts to check the baseline without removing anything.
4. In a separate fresh run, use `preflight`, `controls`, `reference`, then `teardown`. Controls pull the same pin, add a second tag and run a container without the disposable label. A second image imports the verified root layer from a run-owned in-memory archive without building. Check the shared layer IDs and the change from unreferenced to referenced when the new container exits.
5. In another fresh run use `interrupt` in place of `setup`. It deliberately exits unsuccessfully after the first create succeeds, before recording its ID. Use `recover` to compare the pending operation with direct inspection. This never dispatches a change. Inspect the recorded result before using `resume` for unfinished steps or `teardown` for rollback. The summary’s `nextStep` names the next operation, including during teardown. An unchanged inventory leaves the step unfinished. An unresolved mismatch prohibits both. If reconciliation confirmed the last effect, use `inspect` to complete verification.

Record the hashes, command results and physical observations privately. A failed pull leaves the pull walkthrough open. If an image appears without a recorded successful pull, recovery holds it. An untagged public image cannot be adopted across invocations even with the same digest and a prior success. If interrupted before tagging or after the last tag is dropped, preserve the manifest and hold any remaining bare image for independent inspection. A recovered setup or controls sequence needs a successful `inspect` before `restart` or `reference`. Never count a fixture teardown as proof of app-driven removal.

## Paired read-only scan

After an approved Air setup and inspection, export a binding on that host. Use the checkout copy of this tool and the same private directory. Keep these files outside Git. Each binding records a private run and seals the exact initial inventory and host pins into a separately signed worker.

```sh
umask 077
node Scanner/scripts/docker-binding.mjs --macbook-air --context orbstack "$dir" fresh > "$private/fresh.json"
node Scanner/scripts/docker-binding.mjs --macbook-air --context orbstack "$dir" seven-days > "$private/seven-days.json"
```

Transfer the bindings privately to the build Mac. Build the dedicated variant, then stage once per binding. Each engine staging run rebuilds the scanner from this checkout so an older bridge cannot silently ignore the fixture provider. Run these steps serially.

```sh
make project
npm --prefix Scanner ci
xcodebuild -quiet -project StorageBar.xcodeproj -scheme StorageBar \
  -destination "platform=macOS,arch=$(uname -m)" -configuration Release \
  -derivedDataPath .build/engine SWIFT_ACTIVE_COMPILATION_CONDITIONS=STORAGEBAR_ENGINE_TEST build
scripts/stage-cache-pilot --engine-test "$private/fresh.json"
scripts/stage-cache-pilot --engine-test "$private/seven-days.json"
```

Keep each returned app with its sibling PilotState folder. Transfer each pair to a fresh private directory on the Air. Compare registration, app, worker, Node and binding checksums to the source. Verify the nested signatures. From each directory run the following commands.

```sh
codesign --verify --deep --strict StorageBar.app
test ! -e StorageBar.app/Contents/Helpers
./StorageBar.app/Contents/MacOS/StorageBar --check-test-scan
```

Expect two containers, zero eligible and one image for fresh stops. Expect two eligible after the simulated seven-day interval. Both clocks advance with wall time. Verify each private observation against the manifest and direct inspection. There should be no used claim. Keep the clock offset, simulated results and real elapsed-time proof separate. Use the fixture teardown procedure after inspection.

The staged engine copy excludes the managed daily scan helper. Confirm that neither the window nor the menu offers Daily Reports. A scheduled report must never refresh the test review. The ordinary status CLI rejects future observations. Compare shifted scans directly with the private test evidence until the fixture-aware reader lands.

The signed app and scanner both read the same embedded binding. A client cannot choose a clock or send a replacement inventory. The ordinary build omits the test entry point and packaged bindings. This scan-only rehearsal does not approve any operation.

## Private container review

Only the separately signed engine-test worker loads the bound provider. Generate its binding after a verified `setup`, before a restart or removal. Its fingerprint covers the original inventory, host pins and selected clock offset. Regenerate bindings created before the offset was included. The seven-day offset exercises the threshold without changing Docker timestamps or the host clock. Keep these observations separate from elapsed-time evidence.

Private reports identify containers by their full ID in `target`, with `containerName` for display and the exact stop in `finishedAt`. Only eligible rows carry `containerIdentity`. The worker requires a fresh, ordered selection and a matching single-use claim. It records each intended removal and verifies exact absence on the same engine. A changed stop stays held for this binding, including after another scan.

If an attempt is unverified, preserve the evidence and inspect the pending intent. The fixture tool's `recover` action compares the engine with the journal without repeating the removal. A new attempt requires another scan and approval. Use `teardown` separately for the remaining unchanged fixture inventory, including the image. Never count that teardown as a reviewed removal.

## Private image review

[Phase 9a](../../../docs/remaining-plan.md#9a--bind-removal-to-the-image-and-its-tags) adds the private worker. Its in-memory engine tests exercise the same inventory, observation journal and single-use approvals as container review. Run these checks from the repository root after installing scanner dependencies.

```sh
npm --prefix Scanner run build
node --test 'Scanner/test/docker-image-*.test.mjs'
```

The setup case holds both fresh stops, advances seven days, then removes each separately. The first complete scan without references starts the new image interval. Daily observations through day 29 and checks immediately before and at 30 days establish the boundary. The controls case adds a reference after review. The images case keeps a shared-layer sibling intact. No Docker access or elapsed-time claim is involved.

### Signed app walkthrough

Build both parts from the same revision with the [9b interface](../../../docs/remaining-plan.md#9b--review-image-effects-and-receipts). The signed test app takes its offset from a fresh matching worker scan. Earlier fixed-offset builds reject the advanced report. Keep each case in a fresh private run and reserve the test engine exclusively throughout.

- Use `setup` for the pulled image and two stopped containers.
- Use `controls` for a referenced multi-tag base and an unreferenced sibling. Adding `reference` after a sibling review must prevent that removal.
- Use `images` for the same multi-tag base and sibling without either container. Review one image at a time. Verify the other image, its tags and the shared layer survive.

Generate the binding once after setup and before any controlled scans. Keep it in the private run. Stage the dedicated pair with that binding. Keep the same app and registration throughout the walkthrough.

```sh
umask 077
node Scanner/scripts/docker-binding.mjs --macbook-air --context orbstack "$run" image-history > "$run/binding.json"
```

1. **Scan Now** records an independent dated observation at offset zero. The authenticated report's `fixtureFingerprint` must match the sealed binding's fingerprint. Its `fixtureOffset` is added to the actual time in milliseconds. The host clock and engine timestamps stay unchanged.
2. To advance the private clock and save one fresh inventory, run the operator command below. Supply an absolute offset, strictly larger than the previous offset, at most 45 days. No app request can advance it. For `setup`, use `604800000` for seven days, scan again, then review and remove each stopped container separately. The image must remain held until both are gone.
3. Start the image interval with the first complete zero-reference scan. Advance one day per operator invocation through day 29. For each desired observation, subtract the actual current time from the desired controlled time. Check just before day 30 with enough margin for the scan, then at the threshold. Confirm the observed times in the results. Use **Scan Now** before approving. Do not move the offset between review and execution.
4. Preserve all `observation-YYYY-MM-DD-UUID.json` files and the manifest. The scanner reconstructs the interval using complete, consecutively dated Phoenix observations, including same-day references. Missing evidence, a gap over 36 hours, a non-advancing time or changed engine cannot extend it. This replay does not establish real elapsed time.

```sh
node Scanner/scripts/docker-observe.mjs --macbook-air --context orbstack "$run" "$offset_ms"
```

A qualified row binds the full image ID, tags, repository digests, layers, engine, run, binding fingerprint, empty container references and observed start. The reclaim estimate is unknown. The worker rechecks each reference before its exact non-forced removal with `--no-prune`. It verifies the ID and every reference are absent and compares all survivors. An explicit force conflict with a verified unchanged inventory is held. A partial result or lost response stays unverified. Preserve the journal and use `recover` only to inspect unresolved effects. A bare public digest left after interruption stays held. Never resume a reviewed removal or count an operator scan as an approval.
