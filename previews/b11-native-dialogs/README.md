# Build 11+: Native iOS Alerts, Action Sheets, Wheel Pickers & Pull to Refresh

## Before / After Screenshots
Simulated at iPhone 15 Pro (`393×852 @2x`, Playwright WebKit with iOS safe areas) using mocked test member data:

1. **Native iOS Alerts (`UIAlertController.Style.alert`):** `shots/01-alerts-before-after.png`
2. **Native iOS Action Sheets (`UIAlertController.Style.actionSheet`):** `shots/02-actionsheet-before-after.png`
3. **Native iOS Wheel Pickers (`UIDatePicker` `.wheels`):** `shots/03-pickers-before-after.png`
4. **Native iOS Pull to Refresh (`UIRefreshControl` + light haptic):** `shots/04-pullrefresh-before-after.png`

## Runtime Gating
- **iPhone app (`isNativeIOS` with `MilesetNativeUI` plugin):** Uses native UIKit `UIAlertController`, `UIDatePicker`, and `UIRefreshControl` (enabled on Today, Plan, Food, Progress, Activities).
- **Web app (`!isNativeIOS`):** Keeps its exact existing behavior unchanged.
- **Build number:** Unchanged (`11` on `claude/build11-final`).

## Regenerate & Verify
```bash
node previews/b11-native-dialogs/generate.mjs
node tests/ios_native_dialogs.mjs
```
