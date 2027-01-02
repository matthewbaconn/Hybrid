# iPhone 1.2 · Apple screens and motion

Static review of `origin/claude/project-thread-0fjlof` at `c9f7921f4de2dd68b26a109f565c6c5712dc7e4d`. The runner checked out a different revision. Git could not write FETCH_HEAD, so I read the local remote-tracking copies of the base, the picture notes and the Antigravity review. Remote freshness is unverified. Line numbers below belong to the iPhone revision. Swift filenames are relative to `ios/App/App/` unless specified.

These are iPhone-only fixes. Keep the same controls, order, functions and Mileset colors. Simulator checks cover state and layout. Use a real iPhone for frame timing, VoiceOver and vibration. No runtime effects were measured.

## Findings in order of likely impact

1. **Coach can pull someone away from an older answer.** Any added or changed row triggers scrolling, even when the reader is far above the bottom. Focusing the composer also schedules a trip down. Capture whether the reader was following the latest message before updating. Otherwise preserve the first visible message and its offset unless the reader sends something. Simulator — scroll up while waiting for a reply. `MilesetChatPage.swift:83–104,123`

2. **Coming back online can replace a form mid-edit.** The timed retry waits for typing, sheets and active sessions. The online event independently loads the account and calls render without those checks, and a changed pane replaces its entire contents. Route both retries through one pending request and recheck editing and account state before applying the result. Simulator — reconnect with a draft and keyboard open. `index.html:6074–6089,8379,18119–18128`

3. **Back can reveal an empty background after switching tabs.** A tab saves only the last two snapshots but retains the full page trail. After those copies are consumed, the next edge drag builds a background and dimmer with no destination content. Keep the preview for each restorable entry or rebuild the missing destination before exposing it. Simulator — go three levels deep on web-backed pages, change tabs and return, then drag back successively. `index.html:8558–8573,21239–21247,22311–22313,22322–22331`

4. **Changing tabs loses the scroll position inside Apple pages.** Tab memory records window scroll. A native page scrolls its own table, and closing the native stack discards the page that held that position. Save the top row ID and offset with the existing tab entry and restore after the native snapshot settles, honoring the existing form exclusions and tab reselect reset. Simulator — leave a long Settings list halfway down and return. `index.html:21134–21146,22318–22331`, `MilesetPagesPlugin.swift:42–66,137–149`

5. **Dragging an exercise several places rebuilds the list at every step.** One native move becomes a series of arrow clicks, each redrawing the editor. The row ID also contains its position, so moved rows look new and can trigger a whole-table fade. Apply the move once in the iPhone bridge and use stable per-exercise IDs, including for duplicate names. iPhone — drag from first to last. `index.html:10114–10115,21054,21106`, `MilesetSheetPlugin.swift:332–340,568–573`

6. **A second drag can jump during a sheet’s return.** The handler disables the transition before sampling its current transform. The previous return also clears transitions after 260 ms regardless of whether a new gesture has started. Capture the displayed position and dimming first, cancel the old cleanup and let only the current gesture finish. iPhone — release below the dismissal threshold and immediately grab again. `index.html:8122–8135,8154–8160`

7. **Forward navigation copies the outgoing page twice before the slide starts.** Both snapshot paths copy the current pane, strip actions and process maps and bars. Prepare one inert copy and retain it for Back after the animation, including interrupted transitions. iPhone — profile a push from a long page with a map. `index.html:21239–21245,21255–21265,21288–21294`

8. **Reduced Motion still gets a full-width edge-swipe finish.** The usual navigation path checks the preference, but completing or abandoning a drag uses timed travel in both directions and locks input until the timer expires. Keep direct tracking and settle immediately under Reduce Motion, completing the same Back action once. Simulator — try both outcomes with the preference on. `index.html:8606–8625,21205–21206,21288–21292`

9. **Refresh holds the page down through unrelated waits.** After getting the account, the handler awaits device-service sync and then weather before its final render and release. Present the fresh account and release the pull when ready, keeping both follow-up updates and applying their results without disturbing the reading position. iPhone — compare release with slow follow-up responses. `index.html:8642–8649,8664–8669`

10. **A cold Settings visit can start with missing icons.** On a cache miss the mapper sends an empty symbol. When conversion finishes it schedules a sheet update only, unlike the full-color image path that also updates pages. Schedule a coalesced page update for newly decoded icons while the page is still active. Simulator — compare first open with reopening. `index.html:13622–13626,20871,20917,20965,21084,21130`

11. **Typing into an Apple page repeatedly processes the entire hidden form.** Each input event immediately remaps the page or sheet, checks computed display styles and serializes the result before checking equality. Observed mutations can schedule another pass. Coalesce updates and send only changed values for ordinary typing, flushing before submit, selection or dismissal. iPhone — profile sustained typing on a long form. `index.html:20924–20925,21084–21090,21097,21111–21114,21133–21139,21152–21155`

12. **Time trained loses a week for VoiceOver.** The mapper supplies eight weekly totals. The chart exposes only the last seven nonempty readings and has a touch-only scrubber. Expose every week in order, including weeks without a reading, with adjustable access to the same selection. iPhone — compare speech with an eight-week chart. `index.html:20998`, `MilesetSheetPlugin.swift:979–996`

13. **Native confirmations can stack over each other.** Each flash adds another label at the same keyboard-relative location with its own fade and announcement. Reuse one banner per presenter and cancel its previous dismissal when the message changes. Simulator — trigger two different confirmations within three seconds. `MilesetSheetPlugin.swift:245–256,345`

14. **Undo can disappear before it is used.** The shared toast clears all children even when a second, unrelated status replaces an active Undo. Preserve its action and expiry and queue the informational message when necessary. Simulator — show an ordinary confirmation during the Undo interval. `index.html:18939–18946`

15. **Toast placement repeatedly forces layout.** Each pass hides the toast, probes 27 positions, restores visibility and can change the bottom offset before measuring again. Placement runs immediately and twice more. Gather nearby control rectangles in a single read phase, compute the clear position and write once per geometry change. iPhone — measure a confirmation above several buttons. `index.html:18946,18951–18967`

16. **Native meal and workout segments have two vibration sources.** UIKit fires selection feedback, then the bridge clicks the underlying button. The global selection handler accepts synthetic clicks and its timestamp guard has no record of UIKit’s pulse. Mark already-handled selections in the bridge, preserving success and error feedback. iPhone — verify the actual pulse on a changed segment. `MilesetSheetPlugin.swift:712–715`, `index.html:20493,20496–20504,20532–20534,21057,21109–21112`

17. **Done depends on how a field gets focus.** The web keyboard accessory switches on pointer down. Programmatic focus and keyboard traversal can leave the previous field’s setting in place. Synchronize on focus changes too, keeping the early pointer handling for the first frame. Simulator — move from text to a numeric field without tapping it. `index.html:23672–23675`

18. **The native password eye has a narrow target.** The right view is 40 points wide. Give it a 44-point hit area with the same centered glyph and text clearance. Simulator — tap near both edges. `MilesetSheetPlugin.swift:658–660`

19. **The plus menu shrinks labels as text size grows.** Tiles force one line and permit half-size lettering despite using scaled fonts. Let titles wrap and size the existing tiles from their content at accessibility sizes. Simulator — check the longest labels at the largest size. `MilesetMenuPage.swift:147–159`

20. **Widget labels use fixed text sizes.** Workout names and supporting details have fixed fonts, tight line limits and shrinking. Use relative text styles and fit the existing text within each family using wrapping where space permits. Simulator — compare long workout names at default and accessibility sizes. `ios/App/MilesetWidget/MilesetWidget.swift:187–210,231–234,261–269,279–280`

21. **Reduce Transparency misses the shared toast.** The native flag changes navigation variables while the toast uses a separate blur and translucent fill. Apply the same flag to the iPhone toast with an opaque Mileset surface in both appearances. Simulator — toggle over a photo. `MilesetViewController.swift:134–143`, `index.html:91,4739,5161–5163`

22. **Equal-length edits can leave a native row at the old height.** The visible-row path uses character counts to decide whether to remeasure. Equally long strings can wrap differently. Invalidate the affected row when wrapping content changes and keep the visible anchor through layout. Simulator — compare narrow and wide letters with large text. `MilesetSheetPlugin.swift:315–323`

23. **The first-use guide mixes layout reads and writes on every scroll.** It moves the highlight before measuring the caption, then writes the caption position. Read both rectangles together and update both positions once per frame without changing the guide. iPhone — trace scrolling while a tip is visible. `index.html:11289–11295,11307`

## Uncertain until tested

- **Launch and refresh of a saved plan, simulator.** The saved and fresh paths both call workout restoration, one on a delay. Check a suspended session as the account arrives. If presentation repeats, share one restoration task per launch. `index.html:6050–6055,23638–23645,23652–23653`, `MilesetViewController.swift:88–100`
- **Appearance while presented, simulator.** Alerts, sheets and update screens copy the presenting style, while later changes target the controller and window. Switch system appearance while each is open. If colors stay behind, inherit or refresh the presented style. `MilesetAskPlugin.swift:72`, `MilesetSheetPlugin.swift:41`, `MilesetUpdatePlugin.swift:37`, `MilesetViewController.swift:208–216`
- **Photo preview, iPhone.** A cell converts base64 to an image while drawing and a static string retains the last source. Profile repeated large previews and dismissal. If costly, prepare a display-sized image off the main thread and scope the cache to the presentation. `MilesetSheetPlugin.swift:577–583,819–825`, `index.html:21061`

## Corrections to the Antigravity review

- **1** overstates the chart loss. Only five detail keys enter the mapper. Weekly average and sleep stages bypass it, and Time trained has an explicit native chart. There is also a dedicated day-row handler. `index.html:20867,20921,20996–20998`
- **2** misses the generic non-primary button and anchor rule. Both calendar anchors match and retain click forwarding. `index.html:20179–20180,20976,21153`
- **3 and 8** misstate page eligibility. The pattern accepts set-health, FAQ and the open workout form, subject to the content checks. `index.html:21121–21126`
- **6** describes only initialization. A pointer handler restores the accessory for number pads and notes. `index.html:23672–23675`
- **13** assumes lowercase meal keys. The actual array already contains Breakfast, Lunch, Dinner and Snack. `index.html:9083,9719`

## What I checked

- **App shell and system screens** — `AppDelegate.swift`, `SceneDelegate.swift`, `MilesetViewController.swift`, `MilesetAppleAuthPlugin.swift`, `MilesetGoogleAuthPlugin.swift`, `MilesetAskPlugin.swift`, `MilesetBarPlugin.swift`, `MilesetPagesPlugin.swift`, `MilesetSheetPlugin.swift`, `MilesetMenuPage.swift`, `MilesetChatPage.swift`, `MilesetPayPage.swift`, `MilesetUpdatePlugin.swift`.
- **Service and workout boundaries** — `MilesetHealthKitPlugin.swift`, `MilesetMapPlugin.swift`, `MilesetRunPlugin.swift`, `MilesetSleepSync.swift`, `MilesetStoreKitPlugin.swift`, `MilesetWatchPlugin.swift`, `MilesetWatchWorkouts.swift`, `MilesetWidgetPlugin.swift`, `ios/App/MilesetWidget/MilesetWidget.swift`. No separate production watch screen found. Checked presentation, callbacks, observer and task lifetimes, timers, captures and main-thread work. No confirmed retain cycle. The unlock observer belongs to a process-lifetime singleton (`MilesetSleepSync.swift:16–36`).
- **Native UI** — page and sheet mapping, missing content and actions, Apple control choices, loading and duplicate presentation, row identity, scroll anchoring, touch bounds, Dynamic Type, VoiceOver, Reduce Motion, Reduce Transparency, light and dark appearance, widget sizes.
- **Shared index.html paths** — launch cover, splash and first second, cached and fresh account, tab switching and reselect, push and pop, Back previews, edge drag and cancellation, pull and release, slide-up drag, velocity, interruption and dismissal, toasts and Undo, scroll and touch layout, small actions and pane replacement, picture dimensions and decoding, keyboard types, Done and field coverage, haptic routing and suppression, theme changes, offline retry, reconnect, background and foreground sync. Searched targeted ranges only. Individual screen styling was outside this pass.
