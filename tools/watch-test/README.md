# Watch test (Dec 21, 2026)

Checks `ios/App/App/MilesetWatchWorkouts.swift` against Apple's WorkoutKit without a real watch: a small test app
builds one workout of every kind from the real plan engine, asks Apple's own code whether each one is allowed, schedules
them, schedules them again (nothing may double), changes the week, and opens Apple's preview of each.

On a Mac with Xcode 16 or later and `brew install xcodegen`: `tools/watch-test/run.sh [folder for the results]`.
It makes its own iPhone and Apple Watch simulator pair and removes them after. It never touches the Mileset app or a member's data.

What a simulator can't show: the workout arriving on a real watch, the taps and beeps between steps, heart rate and pace
alerts, and the pool length question before a swim. Those need a real Apple Watch.
