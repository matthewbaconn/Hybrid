#!/bin/bash
# See README.md. Usage: run.sh [results folder]
cd "$(dirname "$0")" && mkdir -p build && OUT=${1:-$PWD/build/out} && mkdir -p "$OUT"
node gen.mjs > App/items.json && xcodegen -q || exit 1
last(){ xcrun simctl list "$1" -j | python3 -c "import json,sys;d=json.load(sys.stdin)['$1'];d=[x for x in d if $2];print(d[-1]['identifier'])"; }
IOS=$(last runtimes "x.get('isAvailable') and x['platform']=='iOS'"); WOS=$(last runtimes "x.get('isAvailable') and x['platform']=='watchOS'")
PT=$(xcrun simctl list runtimes -j | python3 -c "import json,sys;print([t['identifier'] for r in json.load(sys.stdin)['runtimes'] if r['identifier']=='$IOS' for t in r['supportedDeviceTypes'] if 'Pro' in t['name'] and 'Max' not in t['name'] and t['productFamily']=='iPhone'][-1])")
WT=$(xcrun simctl list runtimes -j | python3 -c "import json,sys;print([t['identifier'] for r in json.load(sys.stdin)['runtimes'] if r['identifier']=='$WOS' for t in r['supportedDeviceTypes']][-1])")
echo "phone $IOS $PT · watch $WOS $WT"
P=$(xcrun simctl create MilesetWatchTestPhone "$PT" "$IOS") && W=$(xcrun simctl create MilesetWatchTestWatch "$WT" "$WOS") || exit 1
trap 'xcrun simctl delete $P $W' EXIT
xcrun simctl pair "$W" "$P"; xcrun simctl boot "$P"; xcrun simctl boot "$W"; xcrun simctl bootstatus "$P" >/dev/null; xcrun simctl bootstatus "$W" >/dev/null
xcrun simctl list pairs
xcodebuild test -project WatchTest.xcodeproj -scheme WatchTest -destination "id=$P" -resultBundlePath "$OUT/r.xcresult" -derivedDataPath build/dd > "$OUT/log.txt" 2>&1; R=$?
grep -E "RESULT|error:|XCTAssert|Test Case|TEST " "$OUT/log.txt" | cut -c1-1500
echo "watch apps:"; xcrun simctl listapps "$W" | grep -E "CFBundleIdentifier" | sort -u
xcrun simctl io "$W" screenshot "$OUT/watch-home.png"
xcrun simctl launch "$W" com.apple.SessionTrackerApp && sleep 12; xcrun simctl io "$W" screenshot "$OUT/watch-workout.png"
xcrun xcresulttool export attachments --path "$OUT/r.xcresult" --output-path "$OUT/shots"
exit $R
