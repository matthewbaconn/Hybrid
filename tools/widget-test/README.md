# Widget test (Dec 25, 2026)
Builds the real iPhone app, opens it in a new simulator with a made-up member (`inject.js`, no server), adds the small and medium
widget to the Home Screen, and takes pictures in light and dark: a workout to do, done, a rest day, logged out.

Needs a Mac with Xcode 26 or later, Node 22 and xcodegen. In a throwaway clone: `THROWAWAY=1 tools/widget-test/run.sh`.
Pictures land in `tools/widget-test/out/shots`. No Apple account and no signing setup needed.
What the app sends the widget is tested without a Mac: `node tests/widget.mjs`.
Options: `PHONE="iPhone SE (3rd generation)"` picks another simulator, `LOOKS="Tinted Clear Default"` also tries those Home Screen looks and the Lock Screen.
