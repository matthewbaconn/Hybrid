# C-01: how the coach's Add card could look

Pictures at 393x852, iPhone app (WebKit), light and dark. Option B is built as the default on `claude/build11-coach`.

- **Option A** (`option-a-*.png`): one red-arrow button, "Add Strength · full body · 45 min to today"; one tap adds it, then a ✓ line with Undo.
  Fewest taps, but nothing on screen says the rest of the day stays.
- **Option B, built** (`option-b-*.png`): a small card, "Add to today", the workout with its icon and length, "Everything already planned today stays", Not now / Confirm.
  Same look as the coach's "Your new week" card, so adding and changing your week feel the same; Not now turns it back into the Option A button.
- **Option C** (`option-c-*.png`): one compact row with the workout, a short line, Not now and a small Add button.
  Smallest, but the text wraps at iPhone width and the buttons are smaller than the rest of the coach.

After Confirm, every option shows the same ✓ "Added … to today" line with Undo (`docs/build11-fixes/C-01/after-confirmed-*.png`).
