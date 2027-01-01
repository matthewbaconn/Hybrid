# Sleep test (Dec 28, 2026)
Runs the iPhone app's own `ios/App/App/MilesetSleepSync.swift` against a simulator's Apple Health: a small test app writes a made-up
night (7 hours, plus HRV and resting heart rate), then checks what is sent, that the same night isn't sent twice, that sleep which lands while the
app is in the background is sent, and that logging out forgets the login. It also builds the real app in Release and starts it once.
Then `tests/sleep_background.mjs` gives the payload to the real server code on a throwaway database.

Needs a Mac with Xcode 26 or later, Node 22 and xcodegen: `THROWAWAY=1 tools/sleep-test/run.sh` in a throwaway clone. No Apple account.
A simulator can't show iOS starting a closed app, or a locked iPhone. Only a real iPhone with an Apple Watch can.
