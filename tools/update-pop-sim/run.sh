#!/bin/bash
# The pop-up after an app update, in the real iPhone app in a simulator with a made-up member: tools/update-pop-sim/run.sh. Needs a Mac with Xcode and xcodegen.
# Run it in a throwaway clone: it edits the built web page. out/: pictures (light, dark, large text, a small phone) and a clip.
cd "$(dirname "$0")" || exit 1; R=$(cd ../.. && pwd); rm -rf out; mkdir out; O=$PWD/out; X=0
IOS=$(xcrun simctl list runtimes -j | python3 -c "import json,re,sys;print([r['identifier'] for r in json.load(sys.stdin)['runtimes'] if r.get('isAvailable') and r['platform']=='iOS' and re.search(r'iOS-\d+-\d+\$',r['identifier'])][-1])"); echo "$IOS"
(cd "$R" && npm run ios:sync > "$O/sync.log" 2>&1 && xcodebuild build -project ios/App/App.xcodeproj -scheme App -configuration Debug -destination "generic/platform=iOS Simulator" -derivedDataPath dd CODE_SIGNING_ALLOWED=NO > "$O/app.log" 2>&1) || { tail -5 out/sync.log; grep error: out/app.log | sort -u | tee out/error.txt; exit 1; }
grep -E "MilesetUpdatePlugin.*warning" out/app.log | sort -u; A=$(find "$R/dd/Build/Products" -name App.app | head -1); cp "$A/public/index.html" page.html
xcodegen -q && xcodebuild build-for-testing -project PopTest.xcodeproj -scheme PopTest -destination "generic/platform=iOS Simulator" -derivedDataPath ddt > out/build.log 2>&1 || { grep error: out/build.log | sort -u | tee out/error.txt; exit 1; }
go(){ # name, phone, light|dark, text size
  D=$(xcrun simctl create PopTest "$2" "$IOS") || { X=1; return; }; xcrun simctl boot $D; xcrun simctl bootstatus $D > /dev/null
  xcrun simctl status_bar $D override --time 9:41 --batteryState discharging --batteryLevel 100 --cellularMode active --cellularBars 4 --wifiBars 3; xcrun simctl ui $D appearance $3; xcrun simctl ui $D content_size $4
  cp page.html "$A/public/index.html"; node ../feel-sim/inject.mjs "$A/public/index.html" $3; python3 - "$A/public/index.html" <<'P'
import sys; p = sys.argv[1]; s = open(p).read(); a = s.index("</script>"); m = s[:a]
for x, y in (('"hy-nonew": "1", "hy-new": "9999"', '"hy-new": localStorage.getItem("hy-new") || "2026-12-31"'), ('addEventListener("load", async', 'addEventListener("no-scenes", async')): assert x in m, x; m = m.replace(x, y)
open(p, "w").write(m + s[a:])
P
  xcrun simctl install $D "$A"; xcrun simctl io $D recordVideo --codec h264 --force "out/$1.mov" > /dev/null 2>&1 & V=$!
  TEST_RUNNER_OUT="$O/$1" xcodebuild test-without-building -project PopTest.xcodeproj -scheme PopTest -destination "id=$D" -derivedDataPath ddt -parallel-testing-enabled NO > "out/$1.log" 2>&1 || X=1
  kill -INT $V; wait $V; xcrun simctl spawn $D log show --last 6m --style compact --predicate 'process == "App"' 2>/dev/null | grep -E "MilesetUpdate|JS Eval|\[error\]|rror:" | cut -c1-400 | tail -60 > "out/$1-app.txt"; echo "== $1"; grep -E "^RESULT|error:" "out/$1.log" | cut -c1-200 | tee -a out/results.txt; xcrun simctl delete $D; }
go light "iPhone 17" light large; [ $X = 0 ] || exit 1; go dark "iPhone 17" dark large; go text "iPhone 17" light accessibility-large; go small "iPhone SE (3rd generation)" dark large
rm -f page.html; ls out; exit $X
