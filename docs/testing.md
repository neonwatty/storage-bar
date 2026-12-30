# Testing StorageBar

| Check | Command |
| --- | --- |
| Formatting and strict lint | `make lint` |
| Debug tests | `make test` |
| Optimized report reader tests | `make report-test` |
| Isolated QA Release build | `make qa-release` |
| Clean Release build | `make release` |
| Isolated routine Release build | `make routine-release` |
| Release index dead-code audit | `make dead-code` |
| Full local and CI gate | `make check` |

Xcode builds a Release index and Periphery uses it to check for unused code. Investigate each result before removing code. Add focused fixture tests for behavior changes. Fixture tests cover the dot, worktree overlap, partial cleanup, report freshness, and dated file selection. Confirm the newest malformed report produces an error instead of silently reading an older file.

## Release report checks

Run `make report-test` to exercise the six daily report and snapshot cases in Release. The standalone test bundle compiles the same reader sources as the app. The normal Debug tests still import the app and run these cases as part of the full suite. Both commands run under `make check`.

The [local QA rehearsal](remaining-plan.md#local-qa-preparation) reproduced the signing-team mismatch when loading an instrumented test bundle into the hardened Release app. The standalone tests need no app host. They cover stale, incomplete, malformed and unsupported input, report selection and counts. Verify the installed app and its signatures separately during upgrade testing.

## Isolated local QA app

Use a clean checkout on the authorized development Mac. Use the Node in `Scanner/.nvmrc` and an unused, private build location. Keep the entire output directory together. Never install a bare build from DerivedData.

```sh
npm --prefix Scanner ci
make check
app=$(scripts/stage-local-qa)
root=$(dirname "$app")
(cd "$root" && cat qa.txt && shasum -a 256 --check files.sha256)
codesign --verify --strict --deep "$app"
```

1. Confirm the expected revision and new test identifier. The app contains the policy fixture worker and no live report launcher. Record the file list digest and keep the paired registration private. The [local QA plan](remaining-plan.md#local-qa-preparation) tracks verification separately from live acceptance.
2. On a fresh test pair, preserve the registration outside its directory and launch the app. Expect **Cache review unavailable** even after **Scan Now**. Confirm both synthetic outputs remain and no claim exists. Quit, restore the original registration with its mode intact and verify the manifest again. Never repoint a live registration.
3. Open the staged **StorageBar QA** app. Expect **Test Projects** with two generated folders. Check the complete paths against the staged binding before any approved removal. Use **Check Bookmark** to save a read-only bookmark for a synthetic report in this app’s container. Quit, reopen and verify the bookmark again. This exercises app-owned data. External folder permission is a separate check.
4. Open the sample and change the simulated daily time. Quit and reopen. Check the sample time again. No job runs from these controls. Rehearse an actual trigger separately with the [private driver](../scripts/schedule-fixture/README.md).
5. Keep this app and its state as the baseline for the upgrade rehearsal. To start with new targets, stage a new pair from a clean checkout. Never reset a claim, refill a consumed folder or reuse another installation’s registration.

### Unified walkthrough

For hands-on checks, follow the [manual QA guide](local-qa.md).

Use **Sample Data** to simulate a ready, empty, stale or offline review. The **Menu** button uses the same actions and drive indicator as the status item. Test the actual menu bar separately. Switch between **Light** and **Dark** inside the window. Return to **Test Projects** for the two staged outputs.

Check both test paths against their independent backups before confirming any removal. This build pauses five seconds before each disposable project recheck to give you time to press **Cancel**. Verify **Not run** and compare both folders. Use a fresh review to test a changed output or skip one sibling. Compare History with the exact paths, receipt and spent claim after relaunch. [QA2–QA4](remaining-plan.md#local-qa-preparation) track the signed walkthrough and upgrade results.

## Sample approval

The [synthetic plan](../App/Preview/SamplePlan.json) is shared by Swift and the scanner's review tests. It includes display labels and an image row projected from Docker history. The sample clock starts at the fixture observation. Adjusting the example thresholds only changes the sample.

1. Launch an isolated Release build with separate preferences and connect a temporary synthetic daily folder. Open **Try Sample**. The `--sample` launch supports a sample-only walkthrough and hides the return action.
2. Choose **Edit Selection**, **Caches Only** and **Skip** for the unrelated `.next` cache. Expect two caches, one container and one image. Approve the four items once. Check the simulated receipt and the two remaining items.
3. Select **Scan out of date** and confirm that **Scan Now** restores review. Return to **Daily Report** and verify the original file checksum and read-only controls.
4. Run `make check` for scanner parity, concurrent clicks, replay and rejection cases. The recorder stores attempts in memory. It never runs the report's commands.

Inspect the approval ID, event and fixed reason code in unified logging. A successful click produces `created` and `consumed` with the same ID. A duplicate produces `rejected` with reason `duplicate`.

```sh
log show --last 10m --style compact --predicate 'subsystem == "me.neonwatty.storagebar" AND category == "Approval"'
```

## Disposable cache execution

Use an isolated copy of the Release app with its own sandbox. Launch it with `open -n /path/to/StorageBar.app --args --disposable`. Only this mode runs the fixture adapter. It never connects to the daily folder or invokes the live scanner. The normal Sample Data walkthrough remains simulated.

1. Look for **Test Caches** and two items. The app creates one empty `.next` and one empty `.next-local` in separate private directories under its Application Support folder in `StorageBar/Disposable`. Inspect these independently, including hidden entries. The report's paths and size estimates are synthetic. No files are needed inside the folders.
2. Choose **Scan Now**. **Edit Selection** can skip either cache. **Clean 2 items** approves just these directories. **Cancel** stops before the next attempt. Inspect the receipt, compare each directory with the observed result and reopen History after relaunch. Available space is a volume reading at the time shown. It can change for unrelated reasons.
3. In a fresh isolated sandbox, interrupt only the test process after the first recorded removal. Relaunch with the same flag. Expect a preserved removal, an interrupted item marked **Not run**, and a new approval before the second effect. An interruption during an unconfirmed attempt yields **Unverified**. Recovery never runs a removal.
4. Use `make check` for replacement, permissions, changed rules, missing inventory, lock contention and false-success coverage. For a fresh pair, use a separate test sandbox. A scan does not repopulate a consumed inventory.

## Disposable Git projects

**Test Projects** uses the scanner to inspect and remove populated caches in two generated Git worktrees. The launcher accepts an isolated test app executable. It creates its own temporary home, local Git project and synthetic activity, process and Docker inventories. It only accepts the two cache identities it created. It has no option for a user project, external report or custom command. The normal app launch still reads daily reports without cleanup authority.

Build on a development Mac with the pinned Node version. Use a separate build location if the Release product is currently running. The following creates a locally signed test copy with its own app sandbox.

```sh
npm --prefix Scanner ci
make check
scratch=$(mktemp -d /private/tmp/StorageBarTest.XXXXXXXX)
app="$scratch/StorageBar Test.app"
ditto .build/release/Build/Products/Release/StorageBar.app "$app"
plutil -replace CFBundleIdentifier -string "me.neonwatty.storagebar.fixture$(uuidgen)" "$app/Contents/Info.plist"
codesign --force --sign - --options runtime --entitlements StorageBar.entitlements "$app"
node Scanner/scripts/rehearse-caches.mjs "$app/Contents/MacOS/StorageBar"
```

1. Expect two caches and a dot. **Scan Now** refreshes the scanner inventory. Under **Edit Selection**, skip one cache and click **Clean 1 item**. Expect **Removed** and one remaining opportunity. Inspect both test checkouts at the printed temporary fixture location while the app is open. Only the selected directory should be absent. Tracked files must remain.
2. Update the remaining fixture’s generated file after review and click **Clean 1 item**. Expect **Held**, the new contents intact and a refreshed review without a cleanup button. Compare the estimated size with the separate available-space readings.
3. Quit and rerun the last command using the same test copy. Each launch creates new disposable projects. History retains both earlier outcomes in the isolated sandbox. The worker retires its own temporary projects on exit.
4. For the two-item case, leave both included and click **Clean 2 items**. Verify the receipt, the absence of both outputs, unchanged source files and a cleared dot. The automated suites also cover cancellation, lost responses, interruption, duplicate approval and expiry.

The test launcher is a development tool. Before any live pilot, review the production worker connection, its approval boundary and installation separately. A report, menu bar scan or timer has no authority to start the adapter.

## Private worker rehearsal

This exercises the embedded XPC service, the scanner and the approval journal together. Use a private build directory and the pinned Node version. The script copies the Release app, gives the copy its own identity and packages the disposable scanner inside its worker.

```sh
npm --prefix Scanner ci
make check
app=$(scripts/stage-worker-rehearsal)
open -n "$app" --args --worker-projects
```

1. Expect **Test Projects** and two ready caches. Confirm the new `storage-apply-*` directory under the system temporary directory belongs to this test. Check its `plan.json`, both tracked `app.js` files and both `generated` files. If more than one fixture could match, stop before editing.
2. After Review loads, change only `second project/.next-local/generated` in that fixture. Click **Clean 2 items** once. Expect **1 removed · 1 held** and a refreshed Review with one held item.
3. Before quitting, check those same paths. The first `fixture/.next` should be absent. The changed file should retain the edit. Both `app.js` files should still contain `tracked`. Compare the paths with the test sandbox's `StorageBar/CacheProjects/Receipts` record.
4. Quit the test copy. Its worker retires the temporary projects. Relaunch the same copy with the last command. Expect the previous receipt in **History** and two fresh caches in Review. A previous approval must never run on those projects.

The regular build has no worker scanner payload. Its normal launch remains on Daily Reports. The [worker boundary](scanner.md#private-cache-worker) describes what must be reviewed before a live installation.

## Single-cache rehearsal

Use an isolated build directory with the pinned Node runtime. Each invocation stages a separate sandbox with an ad hoc signature, a private test registration and synthetic projects. The worker creates fresh projects on connection. Never connect a real report folder to these copies.

```sh
npm --prefix Scanner ci
make check
app=$(scripts/stage-cache-pilot)
open -n "$app"
```

1. Open **Review Cache…**. Check for **Test Projects**, two Next.js folders and no selection. Verify the temporary paths, original plan, two disposable outputs and tracked source files as in the [worker rehearsal](#private-worker-rehearsal). Choose the first cache. Check its exact path, estimated size, idle evidence and permanent effect. **Back** must return without removing anything.
2. Choose the first cache again and click **Remove Cache** once. Expect **Removed** and **Rescanned**. Before quitting, check the original directory and staging are absent, the second cache remains and both tracked files are unchanged. Compare the path with the only entry in the test sandbox’s `StorageBar/CachePilot/Receipts` and verify the adjacent test state has one `cache-pilot.used` file.
3. Quit and open the same copy again. The sheet should show a saved result with no new confirmation. The new disposable projects must stay intact. Check the same receipt ID and no second cleanup button.
4. Stage a fresh copy. Select the second cache. Change only its synthetic `generated` file after review. Click **Remove Cache**. Expect **Held**, a consumed attempt and the edit intact. Check both original directories before quitting.
5. Stage another test copy and withhold only its temporary `PilotState/cache-pilot.pin` before opening it. Expect **Cache review unavailable**, no claim and access to Daily Reports. The ordinary Release should have no pilot entry point.

The [installation gate](scanner.md#proposed-installation-and-rollback) is separate. Keep live paths, code hashes and receipts outside the repo.

## Everyday cache rehearsal

Use the pinned Node runtime in an isolated build directory. Start from `make check`. Never connect real projects or the report archive to a rehearsal.

```sh
app=$(scripts/stage-cache-pilot --batch-test)
codesign --verify --deep --strict "$app"
open -n "$app"
```

1. Confirm **Test Projects** and two caches. Open **Edit Selection** and compare the paths with the temporary plan. Verify generated contents and tracked source as in the [worker rehearsal](#private-worker-rehearsal). Skip the second folder.
2. Choose **Clean 1 item**. Verify one result in History, one claim, only the first output missing and the second still available after rescan. Compare the estimate and volume readings separately.
3. Review the remaining path again. Approve it and check both original paths, tracked files, claims and receipts. Expect **Nothing to clean**. Quit this copy, reopen the same app and confirm History still contains both entries. The worker creates new test projects on launch. Neither prior approval should run again.
4. In a new rehearsal edit only the generated test file in the second folder after review. Approve just that folder. Expect a hold, the edited bytes intact and the other cache untouched. Use the automated cancellation, disconnected worker and daily refresh tests for deterministic timing. A passive refresh must never replace a skipped or changed path with a selected one.

For [agent status and receipt parity](scanner.md#read-routine-status), pass the physical path to this test app’s private snapshot. Read **status** before the first click and after each completed rescan. Expect two, one and zero Ready items. Look up both UUIDs with **receipt**. Compare exact paths and outcomes with History. File contents and modification times must stay unchanged across the reads.

## Linked checkout rehearsal

Start with the same checks as the batch rehearsal. Use `scripts/stage-cache-pilot --worktree-test` for a private signed pair. Verify its unique test identity, registration and **Test Projects** label. Only the fixture worker prepares the two linked checkouts. A report or request cannot opt an ordinary build in.

1. Compare **Edit Selection** and the private **status** result with the generated plan. Expect two whole checkouts. Count each included cache once. Record both original paths, branch tips, tracked bytes and `git worktree list --porcelain` from the primary. Copy the disposable projects outside the checkout and compare their contents before approving.
2. Skip one checkout. Choose **Caches Only** on the other. Confirm the single path is a generated directory. Clean just that directory. Check History, the CLI receipt, the missing cache and the unchanged branch, checkout, source and skipped sibling.
3. With a fresh test copy, switch **Caches Only** back to **Use Worktree** and skip the second checkout. Clean the one named checkout. Confirm the original path and registration are gone and no recovery area remains. Verify the local branch tip, primary and sibling independently. Quit and relaunch the same copy. Confirm History retained the exact outcome without dispatching another action.
4. In another rehearsal, change a tracked file in the selected checkout after review. Expect a hold. Verify its contents, Git registration and skipped sibling directly. Uncertainty must stop the batch. Preserve staged data and receipts if inspection is inconclusive.

The worker intentionally keeps this rehearsal’s private home after shutdown for independent inspection. Relaunch creates new disposable checkouts. Compare the receipt with the original paths. Leave everyday projects and the installed worker untouched.

## Dependency rehearsal

Use `scripts/stage-cache-pilot --dependency-test` in place of `--batch-test` above. Only this rehearsal prepares local npm inputs at staging time. The worker consumes the embedded files without npm access. Confirm **Test Projects**. Check both paths against the temporary plan. Before clicking, copy the disposable dependency folder, Next.js output, source, manifest, archive and lockfile to a private directory outside the checkout. Compare the copies byte for byte.

1. In **Edit Selection** skip the sibling Next.js folder. Review the reinstall notice, exact dependency path and single-item count. Clean only the test dependencies. Confirm one receipt and an absent `node_modules`. Check the surviving source, archive, manifest, lock and skipped Next.js files against their original bytes.
2. While the app remains open, restore only the disposable project using a private npm cache and `npm ci --offline --ignore-scripts --no-audit --no-fund`. Compare the restored files. Verify that `require('./node_modules/example/cache/build.js')` returns 42 in this fixture. **Scan Now** should hold both folders after recent worktree activity.

## Read-only proposal rehearsal

Start with a separately signed [linked checkout rehearsal](#linked-checkout-rehearsal). Use only its private status snapshot. Before reading, record the directory entries, file identities, times and checksums for its snapshot, journal, claim directory, fixture policy, schedule and synthetic target contents. Record any absent files.

1. Use [status and propose](scanner.md#propose-a-selection) with the physical snapshot path. Compare Ready counts with Quick Review. Check the UUID, scanner fingerprint, candidate order and worktree coverage against the private observation. Copy full paths from `review.candidates`.
2. Propose one whole checkout, then only its generated output. Compare the separate selections with **Edit Selection**, **Skip** and **Caches Only**. Confirm that neither command changes the app selection. Never click **Clean** in this read-only check.
3. Try a parent and its child together and try two targets in reverse order. Expect exit 2 with no selection. Compare every recorded file and directory with the starting state. Only after this comparison, use the app’s **Scan Now**. Confirm the old UUID now yields `observationChanged`.
4. `make scanner-check` covers clock boundaries, missing, incomplete and malformed snapshots, partial receipts, unknown approvals, covered paths, container IDs and exact image references. `make test` checks app projection, offline recovery and simulated selection. Engine fixture clocks require an explicit snapshot file. These checks never need to connect to a real engine.

## Requested cleanup rehearsal

Stage a fresh [everyday cache rehearsal](#everyday-cache-rehearsal) with `scripts/stage-cache-pilot --batch-test`. Verify its isolated identity and signatures. Open Quick Review and use the physical path to the test app’s `status.json`. Keep all observations, targets and receipts private.

1. Read `status` and `propose` for just the second candidate. Confirm schema 6, the current observation UUID and both displayed paths. Record the two disposable outputs and tracked files, journal and claim directory.
2. Start [request](scanner.md#request-an-in-app-review) for the same single candidate. Expect **Requested cleanup** with the requested path. The app must still have both items selected. Verify no effect, claim or journal entry. **Edit Selection** to skip the first item. When the selection matches, click **Clean 1 item** once before expiry. Compare the displayed paths and outcomes with **History**. Match the returned ID and results to the journal and `receipt`. Expect one new claim, one receipt, only the second output absent and unchanged source files.
3. Reissue the request with the old observation. Expect refusal. Relaunch the same copy and confirm the receipt is still readable and the new projects stay untouched.
4. On fresh fixtures, leave a request unanswered until expiry, then try **Scan Now** while another request waits. Both must refuse without a claim or effect. For a competing caller, submit two requests and approve one selection once. Expect at most one linked result and one removal. Check the journal and independent file evidence.
5. `make scanner-check` exercises the CLI and pipe against synthetic snapshots. `make test` checks native request validation, competing decisions, changed rules, replay, and recovery after the first recorded effect. In this test the second item never started. It remains **Not run** and needs a fresh scan and approval. If an attempt started without a recorded result, expect **Unverified** instead. Reconcile its effects before considering another batch.

## Read-only routine Release package

The [Phase 12d candidate](remaining-plan.md#12d--package-the-routine-worker-for-release) uses the production report menu, review content, decoder, signed XPC transport and scanner. It accepts one operation, a fresh scan of an empty private directory. The available-space reading comes from the containing volume. This cannot establish the health of everyday storage. Git, Codex, process and engine inventory are disabled. All cleanup adapters, the live manual launcher, settings writes and schedules are absent.

Start from a clean checkout on an authorized development Mac with the Node version in `Scanner/.nvmrc`. The staging script rebuilds the app and scanner, checks the runtime signature and its `node` identifier before building, and stages a new ad hoc pair under `.build`. It takes no arguments and never launches or installs anything. It checks the same clean revision before building, after both builds and before writing the pin. The copied runtime must match the original signature hash before registration. A changed revision, local changes (including untracked files outside ignored paths) or a failed Git check stops staging. Use only the path printed on success.

The [scanner tests](../Scanner/test/routine-scan.test.mjs) exercise these checks in temporary repositories with stubbed builds and signing. They also verify the exact set of packaged scanner files and confirm that a second packaging attempt leaves the original scanner intact and usable.

```sh
npm --prefix Scanner ci
make check
app=$(scripts/stage-routine-release)
root=$(dirname "$app")
worker="$app/Contents/XPCServices/StorageBarRoutineWorker.xpc"
check="$app/Contents/MacOS/StorageBarRoutine"
codesign --verify --deep --strict "$app"
codesign --verify --strict "$worker/Contents/Helpers/node"
(cd "$root" && cat release.txt && shasum -a 256 --check files.sha256)
"$check" --check-routine-scan
```

1. Require `tree=clean` and the expected revision. Record the SHA-256 of `files.sha256` privately before transfer. Inspect the app, worker and runtime with `codesign --display --verbose=4`. The app’s identifier ends in `.routine` followed by 32 lowercase hexadecimal characters. The worker adds `.routineworker`. The [scanner allowlist](../Scanner/scripts/package-routine.mjs) contains the reporting modules and a scan-only bridge. No test data, offsets, pilot bridge, cleanup session or interactive CLI is packaged.
2. Check `StorageBarRoutine.<suffix>`, `RoutineState` and the empty `Inventory` are owned by the current user with mode 0700. The sibling `RoutineState/routine.pin` is one regular file with mode 0600. It contains `storagebar-routine-read-only-v1` and the app, worker and runtime CDHashes in that order, separated by single spaces and terminated by one newline. Never repoint an existing registration. The worker verifies these values at startup of each scanner and before forwarding a request.
3. The command above should print a recent timestamp, empty inventory and disabled cleanup. Expect exit 2 and no scan for extra arguments, including `--now`, `--sample` or `apply`. With GUI testing authorized, use `open -n "$app"`. Check **Private inventory · Read-only**, **Nothing to clean**, and **Scan Now** from Review and the menu. The app should offer no approval or folder selection. Quit and relaunch.
4. For failure testing, use another freshly staged pair. Preserve its pin outside `RoutineState` and try a pilot pin, a different pair’s pin and a missing pin in turn. Expect exit 1 and **Scan unavailable**. Restore the original pin with its original mode. Repeat with an unexpected file in the disposable inventory. Verify the file remains. Swift and scanner tests cover wrong peer requirements, test flags, redirected paths, extra request fields and forged execution requests.
5. For recovery, keep the prior verified directory intact, including any synthetic History and claims used for comparison. Quit the failed copy and repeat the checks against the prior app. Compare the prior files and journal byte for byte. No journal is created or migrated by this package. The manifest records that no routine package has rolled out. For each test upgrade, record the exact prior signed build and its manifest digest in the private receipt. Keep that pair available for recovery.
6. For a second authorized Mac, copy the **whole** staged directory to an unused private destination, retaining its basename, modes and contents. Check the external digest of `files.sha256` before checking its entries. Verify the signatures, ownership, architecture and registration again. Run the same command and GUI checks. If a destination conflicts or acceptance cannot run, retain the prior installation and record the gap.

Keep the everyday app and morning job untouched. Live registration, a production signature, adapter trials and rollout require separate decisions.

## Second-Mac acceptance

Use an authorized Mac and record its macOS and Xcode versions and the exact app revision in a private receipt. Run `make check`, launch the built app, and exercise the menu bar affordance, quit and relaunch. Use the Release app to select a folder of synthetic dated reports, then quit and relaunch to confirm the bookmark works. Verify an empty report, a candidate report, and stale, incomplete, or unavailable input. Add manual scan concurrency testing when the scan service is connected. Check light and dark appearance.

When testing review or cleanup, use an isolated fixture root and disposable resources. Confirm that cancellation and a target that changes after review preserve the fixture. Record the observed files or object state separately from the app's success message. Live storage, agent writes, login items, and signing require the matching test scope. Keep connection details and live evidence out of Git.
