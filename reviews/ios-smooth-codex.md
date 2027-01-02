# Mileset 1.2 · iPhone smoothness

**Report only. Keep in draft and out of the ship gate.** Reviewed `claude/project-thread-0fjlof` at `a935cb24`. Ranked by likely impact. All evidence comes from reading code. Times below are programmed values. I didn't measure device performance or see these screens running.

Every fix is for the iPhone app only. Keep the website, colors, placement and features unchanged. None needs a paid service.

## 1. Opening Today can take longer than getting the plan

Even when the plan is ready, the logo waits until 850 ms from launch before starting its half-second exit. If the network is slow, the app waits until 1.1 seconds to try an eligible saved plan. Without one, the logo can stay until the four-second fallback, followed by loading placeholders.

**Native expectation.** Show usable content as soon as it's ready. **Fix.** Try the saved plan immediately alongside the fresh request, keeping the existing account and Strava safeguards. Start the logo exit as soon as content is ready and show the existing loading view promptly when there's no usable copy.

Read in code · High confidence · Medium work · `index.html:942–943, 5999–6006, 18054, 23371–23386`

## 2. Today can shift under a finger when fresh data arrives

After opening a saved plan, the app remembers the scroll distance, loads the fresh account and redraws. Even one change to the screen's generated text or layout replaces the entire visible pane. If a card above the reader grows, restoring the same distance leaves a different line under their finger.

**Native expectation.** The card being read stays put while other cards update. **Fix.** Update changed cards in place and preserve the first visible card and its position on screen. Hold layout changes above it until scrolling and momentum stop.

Read in code · Medium confidence · Large work · `index.html:6009–6019, 18039–18049, 18100–18101, 23386`

## 3. Pulling to refresh Today can leave the page hanging down

The refresh waits for the account, then a connected Strava sync, then the forecast if enabled. The page stays pulled down until that chain finishes. Even a slow forecast can delay the final redraw and release.

**Native expectation.** The page settles once the main content is ready. **Fix.** Show the account update and release the pull promptly. Finish sync and weather updates in the background, updating their cards and preserving error feedback.

Read in code · High confidence · Medium work · `index.html:8584–8596, 8609–8615`

## 4. A sideways swipe can tug the whole page down

At the top of a page, refresh checks downward travel alone. A mostly sideways swipe outside the excluded areas can move the page and block normal scrolling even with very little downward drift. Crossing the refresh point repeatedly on one pull also requests repeated taps of vibration.

**Native expectation.** One gesture controls one direction, with a clear signal when refresh is armed. **Fix.** Wait for a clear downward lead before moving the page, then keep that direction for the gesture. Give one vibration per pull and reset on release or cancellation.

Read in code · High confidence · Small work · `index.html:8580–8585, 8600–8614`

## 5. Switching tabs can undo the first scroll

Returning to a tab such as Food restores its saved position immediately and again on the next frame. The second scroll can override a new gesture or run after another tab has opened. On a first visit, cards also animate in one after another.

**Native expectation.** The destination appears together at the saved spot and responds immediately. **Fix.** Restore once when the destination is laid out, cancelling any pending correction on touch or tab change. Skip the stagger on tab switches.

Read in code · Medium confidence · Small work · `index.html:1041, 22054–22067`

## 6. Swipe Back can finish after the finger has stopped

On a detail screen, flick right more than 40 pixels but less than a third of the width, pause, then lift. Back can still complete because the last movement speed never expires. Crossing a third of the width also gives a vibration even if the member reverses and stays.

**Native expectation.** A pause takes the speed out of the gesture. **Fix.** Ignore stale speed samples on release, as the slide-ups already do. Give the completion vibration only when Back commits.

Read in code · High confidence · Small work · `index.html:8095, 8544–8553, 8560–8575`

## 7. An interrupted drag can close Comments or change the Plan week

The shared slide-up and week strip both treat a cancelled touch as a normal lift. If the drag has passed the cutoff when iOS interrupts it, a sheet can close with a vibration or the week can advance.

**Native expectation.** An interrupted gesture returns to its starting state. **Fix.** Give cancellation its own path that restores the sheet and backdrop or the current week, clears drag state and skips completion feedback.

Read in code · High confidence · Small work · `index.html:8072–8075, 8092–8113, 22096–22104`

## 8. Comments can stay squeezed while the keyboard drops

The sheet uses the keyboard's announced height before it opens. On closing, while the field still has focus, that height can keep the sheet short until the keyboard has fully disappeared. The last bit of space can then open all at once.

**Native expectation.** The reply box follows the keyboard both ways. **Fix.** Start releasing the height limit when dismissal begins and follow the visible area as it grows. Keep the existing final correction and restore the limit if dismissal is cancelled.

Read in code · Medium confidence · Medium work · `index.html:10607–10609, 14363–14373, 14378–14392`

## 9. A comment can vibrate on the next screen

Send disables the button immediately, but the success vibration waits for the server. It fires before checking whether the same conversation is still open, so a member who already left can feel an unexplained tap elsewhere.

**Native expectation.** Feedback belongs to the action still on screen. **Fix.** Keep the background count update, then check that the same sheet is open before playing the success vibration.

Read in code · High confidence · Small work · `index.html:10620–10624`
