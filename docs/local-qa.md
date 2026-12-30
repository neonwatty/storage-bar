# StorageBar QA on this Mac

Allow 30–60 minutes. Open **StorageBar QA** from the private handoff. Keep it in its original folder. Look for the **QA** label and the **Sample Data** and **Test Projects** buttons. Stop if you see a folder picker, a permission prompt or a **Test Projects** cleanup path outside this QA installation.

**Sample Data** simulates decisions and schedules. **Test Projects** can permanently remove two generated build folders in this installation. You can finish the walkthrough without removing either one. The everyday app, daily jobs and Docker are outside this exercise.

## Walkthrough

1. **Start with two projects.** Expect two ready items and a dot on the drive icon beside **Menu**. Click **Check Bookmark**. Expect **Bookmark saved** on the first check and **Bookmark verified** when you repeat it. This uses one synthetic report inside the app.
2. **Check the Mac menu bar.** Click the drive in the Mac menu bar. Check for **Quit StorageBar QA** before using it. Choose **Review Cleanup…**. Run **Scan Now** and immediately reopen the menu. Look for a single scan, with repeat scanning disabled while busy. If the drive is hidden or belongs to another app, leave it alone, record that and use **Menu** in the window for the rest.
3. **Try both appearances.** Pick **Light** and **Dark** in the window. Try the narrowest width and read both paths. Check labels, the selection sheet and a receipt. Use **System** to follow the Mac again.
4. **Explore the simulation.** Select **Sample Data** in the top row, then open the **Sample Data** menu below. Try **Nothing to clean**, **OrbStack offline** and **Scan out of date**. Expect no dot and no cleanup action in those states. **Scan Now** on the stale example restores four ready items. Check the physical drive icon again. Choose **Removal fails**. While **Simulation only** is visible, press **Clean 4 items**. Expect three simulated removals and one failure.
5. **Check saved settings.** In sample **Settings**, change the daily time. In **Test Projects → Settings**, protect one generated path under **Keep**, save and scan. Expect one fewer candidate. Undo the protection, save and scan to restore both. Sample scheduling never registers a job.
6. **Optional disposable cleanup.** In **Test Projects**, confirm both displayed paths match the private handoff. Choose **Edit Selection…**, skip `.next` and press **Done**. Only `second project/.next-local` should remain selected. **Clean 1 item** authorizes that removal immediately. To test cancellation, press **Cancel** during the first five seconds, before the recheck. Expect **Not run** if stopped in time. Otherwise check the receipt before continuing. A completed removal leaves the skipped sibling intact.
7. **Reopen.** Quit using **Menu → Quit StorageBar QA** and reopen the same app. Check **History**, **Check Bookmark**, the sample time and the remaining project count. A scan must never repeat a removal.

## Practice Scan Scope

Open [Scan Scope…](scan-scope.md#how-to-use-scan-scope) beside **Check Bookmark** or in **Menu**. Look for **QA Practice**. The practice copy uses synthetic registrations and never queries your projects.

1. In a fresh copy, Notes shows **All linked worktrees** with three discovered, two included and one protected. Press **Simulate New Worktree**. Expect four discovered and three included without changing or saving the rule.
2. Uncheck the new path and choose **Save Practice**. Close and reopen, then simulate the same path again. It should still be excluded. Check it and save to restore the original rule. The simulation resets when the window closes.
3. Try **Worktrees in selected folders** and **Add Worktree Folder…**. Only paths inside those folders can be checked. Try **Individual worktrees** and check just one entry. **Cancel** should discard your edits.
4. Use **Add Repository…** to add Calendar. Confirm it starts with **All linked worktrees**. Cancel and verify the disposable test projects are unchanged.

## Reset and report

Choose **Ready** in the sample menu to reset the scenario. Restore any changed sample rules in **Settings**. To start with fresh projects, use a [newly staged QA copy](testing.md#isolated-local-qa-app). Keep the previous folder and History intact. Never replace a removed output by hand or reuse an approval.

Record the source, appearance, steps, expected result and what you saw. Keep paths and screenshots private. The physical menu click, external folder access, physical sleep and elapsed seven-day and thirty-day checks remain separate from automated evidence. Stop here before any live trial or Bonsai work.
