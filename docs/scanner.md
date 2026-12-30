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

## Linked worktree scope

Each repository may specify `worktreeMode` as `all`, `folders` or `selected`. Omitting the mode retains the original folder policy. In folder mode a missing `worktreeRoots` defaults to the repository directory and an empty array includes nothing. `selectedWorktrees` and `excludedWorktrees` are optional arrays of exact absolute paths. Exclusions override inclusion in all modes. The primary checkout and protected paths always stay held. See [Scan Scope](scan-scope.md#how-to-use-scan-scope) for the editor.

The manual and scheduled planners discover Git registrations afresh. The configuration fingerprint tracks the rules independently of the current list. Live chat activity for the report covers the discovered linked paths that pass scope and Git guard checks. Final idle checks include the reviewed path and any private staging paths.

**Release compatibility** Roll out the same scanner package to both launchers before enabling new rules. The editor checks for `worktreeScopeVersion` 1 in the package resolved from the manual launcher before saving. It cannot verify the separate live job. Confirm the scheduled launcher uses that same revision during installation. A legacy package can still read ordinary folder rules without the additional keys. Before reverting to an older scanner, restore its matching configuration. No installation or job changes are part of this feature.

## Dependency proof

A fresh scan may qualify an ignored `node_modules` only when both normal idle and activity checks pass and the scanner can account for every file. The first supported layout is a standalone npm project with 1–16 direct unscoped dependencies, an npm v3 lock and tracked local `file:package.tgz` archives in the project root. The manifest, lock and archive bytes must match the Git index and HEAD. The scanner checks archive integrity, package identities, the installation marker and the entire installed tree. The archive reader accepts a bounded subset of ordinary npm pack files. It never extracts files, runs npm or executes project code.

Registry packages, workspaces, other package managers, scripts, transitive dependencies, links, extra files and unsupported archive layouts stay held. The enclosing worktree also stays held. A separate eligible Next.js folder can still be reviewed. After an approved removal, the owner can restore the verified fixture with `npm ci --offline --ignore-scripts`. The app never reinstalls packages.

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

## Stopped containers

In the scanner built from this checkout, `finishedAt` for an exited container preserves Docker’s UTC `State.FinishedAt` through nine fractional digits. `lastActivityAt` remains a millisecond display value. Eligibility requires the full configured number of 24-hour days. A stop just one nanosecond inside the limit stays held until the first eligible clock tick. A new stop invalidates a reviewed candidate even if it displays the same millisecond.

Opt in at creation with `--label maintenance.disposable=true`. A missing or malformed stop, a mount or a restart policy prevents removal. The read-only rule grants no removal authority. The [installed scanner](#rollout) still truncates the timestamp.

## Read-only Docker image review

These checks apply to the scanner built from this checkout. The [installed version](#rollout) used by **Scan Now** and the morning job still trusts carried dates and can label an image for removal. Do not use its output to approve cleanup.

The checkout scanner checks consecutive Phoenix daily reports for the same OrbStack engine and full image ID. Each observation must advance by at most 36 hours. An image qualifies for review after 30 elapsed days of observations with no container reference. Stopped containers count. A missing day, incomplete inventory, changed engine, missing image or new reference breaks the interval. Older records that omit the image ID for a container cannot prove that interval.

The built manual and daily entry points reconstruct the interval from each report’s own timestamp and inventory. Saved dates and decisions cannot establish eligibility. A saved review can lose a candidate when independent proof changes. It cannot promote a hold or claim an earlier start than the saved scan. The scanner emits an image row with `action: "review"`, the observed reason and a null size estimate. Image review cannot produce an execution command.

After building above, run `node Scanner/dist/maintenance/cli.js review --report "$report_file" --bucket image` with the dated archive available. For a manual plan, keep its daily reports beside the file or set `STORAGEBAR_SCAN_REPORT_DIRECTORY` to the archive. A detached report alone cannot establish the interval. If evidence for a saved candidate changes, verification of the whole image bucket stops. An explicit target still requires supporting evidence for that image. The synthetic Sample Data walkthrough remains a simulation.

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

The checkout's interactive `apply` command sends a [request for in-app review](#request-an-in-app-review) to a signed routine rehearsal on the real clock. The installed tool retains its previous behavior until a separate rollout. Keep **Quick Review** open. Use the test app’s private `status.json` and a candidate from the same observation.

```sh
node Scanner/dist/maintenance/cli.js apply --report "$absolute_file" --target "$second"
```

Specify one exact generated folder or omit `--target` to request all eligible generated folders in app order. A worktree itself, container or image cannot enter this request. The command requires an interactive terminal. Only **Clean** in the app can approve the selection. It returns the same receipt as `request` for a matching decision. A missing reply requires checking History before another attempt.

An explicit `--config` checks the effective policy, including built-in protections and roots relative to the worker’s home directory. For a signed rehearsal, use the verified disposable home and its policy from the same fixture. A different home can change the policy even when the file is identical. Keep the override local to this invocation. Never derive it from a caller’s request.

```sh
HOME="$fixture_home" node Scanner/dist/maintenance/cli.js apply --report "$absolute_file" --config "$policy" --target "$second"
```

To constrain the same request with a scanner plan, replace `--report "$absolute_file"` with `--report "$plan" --snapshot "$absolute_file"`. The scan time, effective policy, engine and ordered selection must match. An independently generated plan generally has a different scan time. Empty, repeated, stale and unknown selections cannot broaden the request. The app still checks its own evidence before executing.

The app integration uses an ordered subset of the original report. Each step consumes one target, takes the inventory lock and checks fresh planner evidence. A removal changes the checkout, so another cache there can require a new scan. Each attempt moves the reviewed directory into a private sibling folder before checking its identity and contents again. It removes only inspected entries and checks for absence at both paths. If a build recreates the original path, that replacement stays intact. An uncertain result stops subsequent actions. Preserve any remaining `.storagebar-*` staging folder for reconciliation before retrying.

## Private cache worker

The menu bar app connects to an embedded XPC service for the [worker rehearsal](testing.md#private-worker-rehearsal). The regular scan helper and scheduled command have no route into this service. A scan can open a connection. A removal can only use the connection that produced the reviewed report.

Each peer checks the other's code signature against the expected bundle and pins the binary's code directory hash on the connection. The service also checks the user and protocol version before starting its private scanner. The test package has an isolated bundle ID, a fixed runtime and a worker that creates its own temporary projects. The client cannot supply a command, config file, report or external project.

The scanner session reads one explicit effective config, keeps the complete report in memory and issues a new token on every successful scan. A new scan retires the prior token. The journal records the approved batch and each started attempt before dispatch. The scanner checks the token, selection, approval ID and next index before calling the same locked cache adapter as interactive review. A lost response leaves an unverified attempt. The next scan can reconnect without retrying cleanup.

## Single-cache pilot

**Review Cache…** starts a fresh inventory through the private worker. The pilot reloads the machine policy at scan and recheck, including the seven-day worktree override. Other eligibility checks still apply. Only a single eligible `.next` or `.next-local` directory can be selected. The owner sees the exact path, estimate, idle days and activity type before clicking **Remove Cache**. The daily report, scheduled job, agents and Scan Now have no cleanup authority.

The regular Release has no packaged scanner or pilot flag. A [staged copy](testing.md#single-cache-rehearsal) has a signed opt-in. The worker verifies the app, XPC service and bundled Node runtime against a separate private registration before starting Node and again before each request. The worker signature covers the scanner files. It uses a fixed bootstrap, account, executable and policy source. Registration binds one local build. It does not authorize a target or protect against an administrator replacing the installation and its trust record together.

The app journals the approval before dispatch. The worker saves a digest of the exact outgoing request in an exclusive, single-use file. The scanner rechecks the worker, registration, digest and effective policy before staging. A held or uncertain attempt consumes the pilot too. Keep the journal and claim for inspection. Never reset a claim as part of recovery.

A later scan in the same session can confirm removal only for the same approval, policy, Docker engine, project and checkout identity. The scanner also checks the original path directly and rules out pending staging. **Saved result** identifies an earlier worker response when a fresh session cannot confirm it. **Unverified** requires inspection. Neither result offers a retry.

### Proposed installation and rollback

1. Start with a reviewed revision, passing checks and the disposable rehearsal. Stage the candidate separately with `scripts/stage-cache-pilot --candidate`. This creates a private, ad hoc signed package and proposed registration in a temporary folder. The candidate has no test projects or scanner CLI. It cannot enable the pilot from that location. Keep local hashes private.
2. Before installation, record the exact build, component hashes, current app and rollback copy. Confirm the proposed destination is free and preserve existing state. Obtain owner approval for the local identity, installation, registration and read-only test. An upgrade or change in signing identity needs a new decision.
3. Only within that approval, quit the prior app and install the verified package at `~/Applications/StorageBar.app`. The worker expects `cache-pilot.pin` in the private StorageBar state directory. Verify the installed signatures and registration against the reviewed copy. Do not alter the installed report commands, machine policy or LaunchAgent. Stop if different permissions are needed.
4. Check Daily Reports and the read-only preview. Record the exact path, estimate and effect privately for separate owner approval. A new selection or changed evidence requires review.
5. To roll back, let any active attempt finish, quit the pilot, withdraw its registration and reopen the previous build. Preserve the journal, `cache-pilot.used` and any staging directory. Recheck the report workflow. Rolling back the app cannot restore removed files.

## Repeatable batches on test projects

`scripts/stage-cache-pilot --batch-test` gives a disposable copy a separate signed flag and registration. The pilot keeps its single attempt. The routine worker claims the approval ID once, before the first step, with a digest covering the scanner token and complete ordered selection. Every later step must match that same scanner session, approval ID, token, selection and next index. The claim must still match at recheck. Rescanning invalidates the previous cursor.

The app checks for new journal entries under the lock before starting a batch. An interrupted attempt stays unverified and the same target remains held for reconciliation. After a successful batch a fresh scan and approval can select other items. Neither a report refresh nor reconnecting the worker retries a removal. Routine results refer to the worker’s immediate filesystem checks. A later inventory by itself cannot establish removal.

## Read routine status

The routine app publishes a private snapshot of its latest review under `StorageBar/CacheBatches` inside its sandbox. These commands use the built scanner from this checkout. The installed report scanner and scheduled job do not publish this snapshot.

```sh
node Scanner/dist/maintenance/cli.js status
node Scanner/dist/maintenance/cli.js receipt --id "$receipt_id"
node Scanner/dist/maintenance/cli.js propose --observation "$observation_id" --target "$first" --target "$second"
```

For an isolated rehearsal append `--snapshot "$absolute_file"` to each command. Use the physical path of the test app’s `status.json`. Keep the results private. They contain full paths, engine and object IDs, and hold reasons.

**Status schema 5** includes the observation time, free bytes, Ready and Held counts, targets, estimates, idle days, hold reasons and `receiptIDs`. A fresh `review` adds the local `observationID`, scanner `policyFingerprint`, `engine` and ordered `candidates`. Ready counts each whole checkout once. Candidates also include the individual outputs available through **Caches Only**. Both lists describe eligibility. Skipping a row in the app does not change the snapshot.

**Receipt lookup** uses a UUID from `receiptIDs`. It preserves the ordered per-target outcomes, details and worktree coverage or Docker references. An unverified result requires reconciliation. The app handles interrupted attempts when it reopens. A read alone cannot complete recovery. Snapshots from versions 1–4 still support status and receipt reads.

### Propose a selection

Use the UUID from `review.observationID` and repeat `--target` for the desired subsequence of `review.candidates`, preserving order. Use exact paths or full Docker IDs. A fresh scan replaces the observation even if the paths are unchanged. Choose a whole worktree or individual outputs beneath it. Select an image by itself.

**Proposal schema 1** returns `status: "proposed"`, `observationID`, `observedAt`, `policyFingerprint`, `engine` and ordered `selection`. The fingerprint identifies the scanner’s effective config at this observation. Each selected candidate includes an `expectedEffect`.

| Expected effect | Scope |
| --- | --- |
| `removeGeneratedOutput` | Remove the selected generated folder. |
| `removeDependenciesRequireReinstall` | Remove the dependency directory. Reinstall before building. |
| `removeLinkedCheckoutKeepBranch` | Remove the linked checkout and registration. Keep the branch. The `covered` array lists contained outputs already included. |
| `removeStoppedContainerKeepImage` | Remove the named stopped container by ID. Keep the image. |
| `removeImageAndReferences` | Remove the image with its exact `tags` and repository `digests`. Shared layers make reclaimed space uncertain. |

Signed engine rehearsals project `fixtureOffsetMilliseconds` for their synthetic clock. Only explicit snapshot reads of engine fixtures accept this field. On relaunch, before a successful scan, prior engine receipts may be up to the fixture’s 45-day limit ahead of the Mac clock. This exception applies only to offline fixture history. The CLI offers no clock override. A projected offset is descriptive fixture data and proves nothing about a signature.

- Exit 0 means fresh status, a found receipt or a proposed selection.
- Exit 1 means invalid arguments.
- Exit 2 means stale, unavailable or refused. After 24 hours Ready is empty and the CLI omits review choices. A missing, invalid or incomplete snapshot differs from a fresh empty review. A failed scan or active batch suppresses inventory. Completed receipts remain readable without fresh inventory. Proposals require schema 5 or 6. A changed UUID, duplicate, unknown, held, reordered or overlapping target, or an image mixed with another selection yields no proposal.

These three commands only read the snapshot and print JSON. They never contact a worker, scan targets, claim approval, change selection or write the journal. File checks cannot establish trust against a same-user rewrite. Compare the proposal with **Quick Review** and use **Edit Selection** in the app.

### Request an in-app review

Only [signed routine rehearsals](testing.md#requested-cleanup-rehearsal) publish schema 6. It retains the schema 5 inventory and allows a separate `requestID` on a linked receipt. The CLI requires an explicit fixture snapshot. Ordinary releases, pilot scans, Sample Data and daily reports have no request reader.

```sh
node Scanner/dist/maintenance/cli.js request --snapshot "$absolute_file" --observation "$observation_id" --target "$first"
```

Use the same ordered targets as `propose`. Keep Quick Review open. The app shows one pending suggestion, leaves the current selection alone and uses the existing **Edit Selection** controls. The owner checks the exact selected paths or IDs, effects and coverage before choosing **Clean**. Only that click creates a new app approval. For images, inspect the references in **Review Image** before confirming. A different selection still needs its own decision and gives the waiting caller no matching receipt.

The running fixture opens `review.fifo` in its private snapshot directory. Each request is one JSON array terminated by a newline, at most 512 bytes. In order, its fields are protocol version 1, request UUID, Unix expiry in milliseconds, SHA-256 of the exact published snapshot bytes, ordered zero-based candidate indices and corresponding expected effect names. No executable text, worker credential or approval crosses the pipe. The app checks the digest against its own publication and builds the suggested items from its in-memory review. A changed observation, policy, engine, identity, coverage or reference set invalidates the request. The existing worker rechecks the approved batch and uses the same single-use claim. Only the app updates History.

The CLI waits up to two minutes, bounded by scan expiry. Exit 0 returns the same JSON as `receipt --id` for a new matching receipt. Check each outcome for holds, partial completion or uncertainty. Exit 1 means invalid arguments. Exit 2 means the request did not yield a matching receipt. A timeout or lost reply cannot rule out an owner-authorized attempt. Inspect History before retrying. Relaunch recovers the original receipt without dispatching an unfinished item. A request UUID only links that result to the waiting CLI. It cannot authorize another attempt.

## Rollout

The current app calls the installed `storage-maintenance` command and reads the existing report archive. Both installed entry points now use the scanner from this repo at `5332ad4`. For future updates, stage a package built from the tested revision. Confirm both entry points use the same effective config, including the seven-day worktree setting, before switching the live job. Switch the manual and scheduled entry points together after both prior scan processes are idle. Carry forward the report history and keep a rollback point for both previous executables and the job settings. [Phase 2 delivery checklist](remaining-plan.md#phase-2--coordinate-manual-and-scheduled-scans).
