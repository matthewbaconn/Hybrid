# Today and Plan on iPhone 1.2

I traced taps, gestures, DOM replacements, account writes and foreground callbacks at `94250c9f` on `claude/project-thread-0fjlof`. These are code findings. Actual frame timing, vibration and VoiceOver speech still need a phone. All fixes below are scoped to iPhone and keep the current layout and colors.

I checked the frame review at `45cd5356` and the picture exclusions on `claude/project-thread-7oxk0g`. GitHub had no ref for `feature/ios-level-today-plan`, so overlap with that report remains unchecked.

### 1. Plan · Update my plan, then Undo after ticking a workout — big

After today's workout, change the plan and undo the change. Update clears completion keys from today onward on both phone and server. The “Changed back” path restores only the profile, leaving the old workout unchecked even after sync.

Keep the affected marks with the previous plan until Undo expires. On Undo restore the profile and replay the matching manual marks through the existing ordered saves, preserving intervening changes and reconciling automatic matches before confirming.

`index.html:16689–16696,16721–16726,17255–17260` · `api/worker.js:5035–5039`

### 2. Plan · Move or skip with no signal — medium

The day changes immediately. The first failed network send queues the edit and writes the offline notice into the same status element as the six-second Undo. Clearing its contents removes the button just when someone might want to correct the drop.

While Undo is active, append the offline message to its status text and keep the button, callback and original deadline. Verify both Move and Skip on the first disconnected save.

`index.html:5955–5962,6482–6484,13574–13576,14668–14670,19002–19009`

### 3. Today · Change an answer while Save is spinning — small

Save copies five answers and disables only itself. The choices still accept taps, vibrate and show a new pressed state. When the original request finishes, it clears the edited form and computes readiness from the earlier answers. A stalled check-in can wait 90 seconds before entering the offline queue.

Disable all five groups' buttons while busy and guard the selection handler too. Re-enable them with the submitted values intact on rejection and leave Edit available after success.

`index.html:5990,6804–6806,14138–14140,20556,23108–23120`

### 4. Today · Tap the readiness score, then Edit — small

For a manual score, the named recovery dialog gets focus and contains a copy of the saved check-in. Edit redraws Today behind that separately mounted dialog. The old number and Edit button remain in front of the form.

When Edit originates inside the recovery dialog, dismiss it, populate the draft and render once. After dismissal bring the existing check-in into view and focus its first selected answer without a second scroll.

`index.html:6791–6795,12026–12033,12676,22889–22895,23109`

### 5. Plan · Undo a move on a slow connection — medium

Move, Skip and Undo each send a complete profile without waiting for the preceding online write. A late move can overwrite the reversal. If the reversal itself gets rejected, the phone still shows “Put back” followed by an error and leaves the reversed schedule on screen.

Serialize these profile writes per account, keeping local redraws immediate and preserving offline queue order. On rejection reconcile against the last accepted profile plus any later edits, then update the affected days and status together.

`index.html:6454–6457,6473–6488,13509–13514,13574–13576,14668–14670,19034–19036`

### 6. Today · Open a saved morning, then receive fresh watch data — medium

Eligible accounts can see saved data after 1.1 seconds. If a fresh response replaces the check-in with watch readings while someone is reading the workout below, the app replaces the pane and restores the old pixel offset. The workout moves by the difference in card heights. The offline fallback can keep showing the saved view until service returns.

Before applying fresh data capture the first visible workout by date and session key and its distance from the viewport top. Restore that distance after render if the same workout and tab remain, falling back to the saved offset otherwise.

`index.html:6071–6089,6790,12676–12685,18182–18191,23716–23721`

### 7. Today · Answer the five morning questions with VoiceOver — medium

The groups have names and each button exposes its pressed state. Each changed answer also replaces the entire pane, removing the focused button before the next swipe. Once all answers are in, Save repeats the replacement for its busy state.

Update the selected class and pressed state in just the affected group. Patch the alert and busy controls in place, keeping focus until the result replaces the form, then focus the score summary.

`index.html:6803–6806,18182–18191,23108–23120`

### 8. Plan · Swipe twice quickly or reverse the month opening — medium

Week travel rejects new touches until animation finish, then renders and fades content from invisible while restoring the same scroll offset. Month expansion measures both views after insertion, animates height and ignores toggles until a separate 290 ms timer fires. A quick reversal can disappear even though the calendar button gives selection feedback.

Keep the active animations, sample their displayed position on re-grab and cancel the previous completion. Continue from there, committing only the final destination on finish, preserving calendar focus and skipping the second fade during consecutive swipes. Give one selection tick per accepted change.

`index.html:13278–13300,20556–20563,22404–22431,23393`

### 9. Plan · Swipe through the week with VoiceOver — small

The week strip clips the previous and next weeks visually. Their dated buttons remain in accessibility order, so the first day reached can belong to the preceding week. Opening the month also temporarily leaves both calendars mounted.

Make every inactive strip inert and hidden from accessibility, and do the same for the inactive calendar during expansion. Switch exposure at commit and restore focus to the corresponding weekday or calendar toggle.

`index.html:4397,13223–13228,13278–13292,22405–22408`

### 10. Plan · Hold a workout and drag near the bottom bar — medium

Touch moves and edge scrolling both position the copy, then read row rectangles and change highlight classes and text. This can force layout after earlier writes. Scrolling advances seven pixels per frame, so a higher frame rate carries the target past the finger faster.

Read eligible row bounds in document coordinates once after pickup and refresh them on size changes. In one animation frame loop use elapsed time for scrolling, hit-test against the current scroll offset, then write the copy and highlight together. Keep the selection tick tied to entering a different target.

`index.html:14949–14968,14979–14985`

### 11. Today · Tick the second workout on a double day — small

Done saves locally, redraws the pane and gives success feedback before the account write completes. The next frame animates the first completed checkmark anywhere in the app. If the first workout is already done, that old tick can draw again instead of the new one.

Carry the completion key onto its article and select the checkmark within that key in the active Today pane. Skip the animation if that completion has already been reversed or the member left Today.

`index.html:12189–12196,18191,22648–22654`

### 12. Today · Return the next morning after leaving the plan editor open — small

The date is fixed at load. Foreground checks deliberately defer reload while editing. Back clears the editor and renders the old date without retrying the check, so yesterday can remain Today until another focus event or the five-minute poll.

Remember a deferred date change and run the existing guarded check when the editor closes or finishes saving, before enabling yesterday's workout actions. Preserve the draft while the editor is open and wait for outstanding saves.

`index.html:5509,8527,8537–8539,16691–16696,17261–17266`
