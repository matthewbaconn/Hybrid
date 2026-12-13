# Mileset native iPhone layout checks

Use a dedicated Xcode simulator and a Release simulator build. The route suite installs a copy with synthetic member data and runs the app's own renderers in WKWebView. It keeps Capacitor active. The touch suite uses the same fixture and XCTest input.

From the repo root, pick an iPhone simulator from `xcrun simctl list devices available` and put its identifier in `SIMULATOR_ID`.

```sh
npm run ios:sync
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination "id=$SIMULATOR_ID" -derivedDataPath /tmp/mileset-layout-build CODE_SIGNING_ALLOWED=NO build
APP=/tmp/mileset-layout-build/Build/Products/Release-iphonesimulator/App.app
node tests/ios_layout_matrix.mjs "$APP" /tmp/mileset-layout-results "$SIMULATOR_ID"
```

The matrix accepts multiple simulator identifiers. It runs at standard and largest accessibility text size by default. It checks the actual viewport, vertical scroll, fixed tab bar, sheets, nested scrolling, signed-out screens, and setup screens. Each device and text-size combination writes a JSON result and returns a failing exit status for a regression.

For touch and keyboard verification, use the iPhone 14 Plus simulator, set text size to one step above the default, and ensure the software keyboard is enabled.

```sh
xcrun simctl bootstatus "$SIMULATOR_ID" -b
node tests/ios_layout_matrix.mjs --gesture-app "$APP" /tmp/mileset-layout-gestures/App.app
xcrun simctl install "$SIMULATOR_ID" /tmp/mileset-layout-gestures/App.app
xcrun simctl ui "$SIMULATOR_ID" content_size extra-large
xcodebuild -project tests/native-ios/Gestures.xcodeproj -scheme Gestures \
  -destination "id=$SIMULATOR_ID" -parallel-testing-enabled NO test
```

Keep physical-device evidence separate. Replay the recorded swipes on an iPhone 14 Plus with standard and larger text, both Display Zoom settings, and its software keyboard. The simulator suite uses synthetic data and does not perform purchases, auth provider calls, or member writes.
