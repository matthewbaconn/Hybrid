#!/bin/bash
# Temporary: every screen of the iPhone app in a simulator with a made-up member. Runs in a throwaway clone; it edits the built page.
cd "$(dirname "$0")" || exit 1; R=$(cd ../.. && pwd); mkdir -p out; O=$PWD/out
IOS=$(xcrun simctl list runtimes -j | python3 -c "import json,re,sys;print([r['identifier'] for r in json.load(sys.stdin)['runtimes'] if r.get('isAvailable') and r['platform']=='iOS' and re.search(r'iOS-\d+-\d+\$',r['identifier'])][-1])"); echo "$IOS"
mk(){ xcrun simctl create "WL-$1" "iPhone 17" "$IOS"; }
DL=$(mk light); xcrun simctl boot $DL & 
PL=$R/ios/App/App/Info.plist; /usr/libexec/PlistBuddy -c "Add :NSAppTransportSecurity dict" $PL 2>/dev/null; /usr/libexec/PlistBuddy -c "Add :NSAppTransportSecurity:NSAllowsLocalNetworking bool true" $PL
(cd "$R" && npm run ios:sync > "$O/sync.log" 2>&1 && xcodebuild build -project ios/App/App.xcodeproj -scheme App -configuration Debug -destination "generic/platform=iOS Simulator" -derivedDataPath dd CODE_SIGNING_ALLOWED=NO > "$O/app.log" 2>&1) || { tail -5 out/sync.log; grep error: out/app.log | sort -u | tee out/error.txt; exit 1; }
A=$(find "$R/dd/Build/Products" -name App.app | head -1); cp "$A/public/index.html" page.html
xcodegen -q && xcodebuild build-for-testing -project WebLook.xcodeproj -scheme WebLook -destination "generic/platform=iOS Simulator" -derivedDataPath ddt > out/build.log 2>&1 || { grep error: out/build.log | sort -u | tee out/error.txt; exit 1; }
wait
go(){ D=$2; xcrun simctl bootstatus $D > /dev/null; xcrun simctl status_bar $D override --time 9:41 --batteryState discharging --batteryLevel 100 --cellularMode active --cellularBars 4 --wifiBars 3; xcrun simctl ui $D appearance $1
  cp page.html "$A/public/index.html"; node inject.mjs "$A/public/index.html" $1 $3 || exit 1; xcrun simctl install $D "$A"
  node server.mjs $D "$O" & S=$!; sleep 1
  xcodebuild test-without-building -project WebLook.xcodeproj -scheme WebLook -destination "id=$D" -derivedDataPath ddt -parallel-testing-enabled NO > "out/test-$1.log" 2>&1; grep -E "error:|\*\* " "out/test-$1.log" | sort -u | cut -c1-300; kill $S; xcrun simctl shutdown $D; }
go light $DL ${LIGHT:-pages,direct,flows,feel,sheets,out}; DD=$(mk dark); xcrun simctl boot $DD; go dark $DD ${DARK:-pages,direct,flows,out}
rm -f page.html; for f in out/*.mov; do [ -f "$f" ] && { avconvert -s "$f" -o "${f%.mov}.mp4" -p Preset960x540 --replace > /dev/null 2>&1 && rm "$f"; }; done
for f in out/*.png; do sips -Z 1311 -s format jpeg -s formatOptions 80 "$f" --out "${f%.png}.jpg" > /dev/null && rm "$f"; done; du -sh out; ls out | wc -l; exit 0
