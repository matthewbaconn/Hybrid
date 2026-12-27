# The top of the app on a simulated iPhone
iOS 27 blurs the top ~105px of a Home Screen web app that was added with the `black-translucent` status bar. No browser test can show it, so this does.
- `OLD=<folder of the old app> tools/top-edge-sim/run.sh` adds the old and the new app to a simulated Home Screen and takes pictures of every tab, dark and light, plus an old icon running the new code.
- `tools/top-edge-sim/native.sh` does Today in the iPhone app itself (throwaway clone only: it edits the built page).
- Needs a Mac with Xcode 27 and xcodegen (iOS 26.5's simulator doesn't show the blur). On GitHub: a temporary workflow on `runs-on: xcode-27` with `PRINT=1`, which puts the pictures in the log.
