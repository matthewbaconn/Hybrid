#!/bin/bash
# Real swipes on the iPhone app in a simulator: PAGES=<a built www folder> PHONE="iPhone 17" TH=dark tools/feel-sim/run.sh. Run it in a throwaway clone: it edits the built web page.
# out/: feel.mp4 and feel.json (where the page, the sheet and the finger were on every frame). PRINT=1 puts both in the log as text. KEEP=1 uses the app built by the run before (give PAGES then).
cd "$(dirname "$0")" || exit 1; R=$(cd ../.. && pwd); rm -rf out; mkdir out
IOS=$(xcrun simctl list runtimes -j | python3 -c "import json,re,sys;print([r['identifier'] for r in json.load(sys.stdin)['runtimes'] if r.get('isAvailable') and r['platform']=='iOS' and re.search(r'iOS-\d+-\d+\$',r['identifier'])][-1])")
for i in 1 2 3 4; do D=$(xcrun simctl create FeelTest "${PHONE:-iPhone 17}" "$IOS") && break; sleep 20; done; [ -n "$D" ] || exit 1; trap 'xcrun simctl delete $D' EXIT; echo "phone $PHONE $IOS"; xcrun simctl boot $D
[ -n "$KEEP" ] && [ -d $R/dd/Build/Products ] && echo BUILD kept > out/app.log || (cd $R && npm run ios:sync > /dev/null 2>&1 && xcodebuild build -project ios/App/App.xcodeproj -scheme App -configuration Debug -destination "id=$D" -derivedDataPath dd CODE_SIGNING_ALLOWED=NO > tools/feel-sim/out/app.log 2>&1) || { grep error: out/app.log | sort -u | head; exit 1; }
grep -E "MilesetWidget.*warning|BUILD" out/app.log | sort -u | head
A=$(find $R/dd/Build/Products -name App.app | head -1); [ -n "$PAGES" ] && cp -R "$PAGES"/. "$A/public/"; node inject.mjs "$A/public/index.html" "${TH:-dark}" || exit 1
[ -n "$KEEP" ] && [ -d ddt ] || { xcodegen -q && xcodebuild build-for-testing -project FeelTest.xcodeproj -scheme FeelTest -destination "id=$D" -derivedDataPath ddt > out/build.log 2>&1; } || { grep error: out/build.log | sort -u; exit 1; }
xcrun simctl bootstatus $D > /dev/null; xcrun simctl status_bar $D override --time 9:41 --batteryState charged --batteryLevel 100 > /dev/null 2>&1; xcrun simctl ui $D appearance ${TH:-dark}; xcrun simctl install $D "$A"; xcrun simctl launch $D com.milesetapp.app > /dev/null; sleep 40; xcrun simctl terminate $D com.milesetapp.app
xcrun simctl io $D recordVideo --codec h264 --force out/feel.mp4 > /dev/null 2>&1 & V=$!; sleep 2; date +"video from %s"
xcodebuild test-without-building -project FeelTest.xcodeproj -scheme FeelTest -destination "id=$D" -derivedDataPath ddt -parallel-testing-enabled NO > out/test.log 2>&1; echo "test exit $?"; grep -E "^RESULT|error:" out/test.log | cut -c1-200
kill -INT $V; wait $V; cp "$(xcrun simctl get_app_container $D com.milesetapp.app data)/Documents/feel.json" out/; ls -la out
[ -n "$PRINT" ] || exit 0
avconvert -s out/feel.mp4 -o out/small.mov -p Preset960x540 --replace > /dev/null 2>&1; [ -s out/small.mov ] || cp out/feel.mp4 out/small.mov; gzip -k out/feel.json
for f in small.mov feel.json.gz; do base64 -i out/$f | tr -d '\n' | fold -w 30000 | sed "s/^/DATA $f /"; echo; done
