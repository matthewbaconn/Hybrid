#!/bin/bash
# The real iPhone app on a simulated iPhone, signed out: opened, closed, opened, updated, opened, deleted, installed, opened. The server here is the
# real api/first_open.mjs with a made-up database. Expect one first open before the delete and one more after it. Run it in a throwaway clone: it edits the built app.
cd "$(dirname "$0")/../.." || exit 1; O=tools/first-open-sim/out; mkdir -p $O; : > $O/server.log; H=ios/App/App/public/index.html
npm run ios:sync > $O/sync.log 2>&1 || { tail -20 $O/sync.log; exit 1; }
sed -i '' 's#https://hybrid-api.hybridapp.workers.dev#http://localhost:9911#g' $H; grep -c "localhost:9911" $H
P=ios/App/App/Info.plist; /usr/libexec/PlistBuddy -c "Delete :NSAppTransportSecurity" $P 2>/dev/null; /usr/libexec/PlistBuddy -c "Add :NSAppTransportSecurity dict" -c "Add :NSAppTransportSecurity:NSAllowsLocalNetworking bool true" -c "Add :NSAppTransportSecurity:NSAllowsArbitraryLoads bool true" $P
node tools/first-open-sim/server.mjs >> $O/server.log 2>&1 & S=$!
IOS=$(xcrun simctl list runtimes -j | python3 -c "import json,re,sys;print([r['identifier'] for r in json.load(sys.stdin)['runtimes'] if r.get('isAvailable') and r['platform']=='iOS'][-1])")
D=$(xcrun simctl create FirstOpen "${PHONE:-iPhone 17}" "$IOS") || exit 1; trap 'kill $S; xcrun simctl delete $D' EXIT; xcrun simctl boot $D
xcodebuild build -project ios/App/App.xcodeproj -scheme App -configuration Debug -destination "id=$D" -derivedDataPath dd CODE_SIGNING_ALLOWED=NO > $O/build.log 2>&1 || { grep error: $O/build.log | sort -u | head; exit 1; }
A=$(find dd/Build/Products -name App.app | head -1); xcrun simctl bootstatus $D > /dev/null; B=com.milesetapp.app
say(){ echo "STEP $1" | tee -a $O/server.log; }; open_(){ say "$1"; xcrun simctl launch --terminate-running-process $D $B > /dev/null; sleep "${2:-20}"; xcrun simctl terminate $D $B; sleep 3; }
xcrun simctl install $D "$A"; open_ "first open" 50; open_ "second open"; xcrun simctl shutdown $D; xcrun simctl boot $D; xcrun simctl bootstatus $D > /dev/null; open_ "after the phone restarts" 40
xcrun simctl install $D "$A"; open_ "after an update"; xcrun simctl uninstall $D $B; xcrun simctl install $D "$A"; open_ "deleted and installed again" 40
echo ----; cat $O/server.log; [ "$(grep -c '^PUSH' $O/server.log)" = 2 ] && [ "$(sed -n '/deleted and installed/,$p' $O/server.log | grep -c '^PUSH')" = 1 ] && echo "PASS: one first open per install" || { echo "FAIL"; exit 1; }
