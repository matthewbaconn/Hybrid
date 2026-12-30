#!/bin/bash
# The iPhone app itself (Capacitor) on a simulated iPhone, for the same top edge. Run it in a throwaway clone: it edits the built web page.
cd "$(dirname "$0")/../.." || exit 1; O=tools/top-edge-sim/out; mkdir -p $O; export NEW="$PWD"; H=ios/App/App/public/index.html
npm run ios:sync > $O/sync.log 2>&1 || { tail -20 $O/sync.log; exit 1; }; cp $H $O/page.html
IOS=$(xcrun simctl list runtimes -j | python3 -c "import json,re,sys;print([r['identifier'] for r in json.load(sys.stdin)['runtimes'] if r.get('isAvailable') and r['platform']=='iOS' and re.search(r'iOS-\d+-\d+\$',r['identifier'])][-1])")
for i in 1 2 3 4; do D=$(xcrun simctl create EdgeNative "${PHONE:-iPhone 17}" "$IOS") && break; sleep 20; done; [ -n "$D" ] || exit 1; trap 'xcrun simctl delete $D' EXIT; echo "phone $IOS"; xcrun simctl boot $D
xcodebuild build -project ios/App/App.xcodeproj -scheme App -configuration Debug -destination "id=$D" -derivedDataPath dd CODE_SIGNING_ALLOWED=NO > $O/native.log 2>&1 || { grep error: $O/native.log | sort -u | head; exit 1; }
A=$(find dd/Build/Products -name App.app | head -1); xcrun simctl bootstatus $D > /dev/null; xcrun simctl status_bar $D override --time 9:41 > /dev/null 2>&1
W=50; for V in "0 dark today" "260 dark today" "260 light today" "260 dark plan" "260 light food" "260 dark training"; do set -- $V; N="native-$1-$2-$3"
  cp $O/page.html $H; INJECT=$H Y=$1 TH=$2 TAB=$3 node tools/top-edge-sim/serve.mjs; cp $H "$A/public/index.html"; xcrun simctl ui $D appearance $2; xcrun simctl install $D "$A"; xcrun simctl launch --terminate-running-process $D com.milesetapp.app; sleep $W; W=25; xcrun simctl io $D screenshot $O/$N.png > /dev/null 2>&1; done
[ -n "$PRINT" ] && for f in $O/native-*.png; do sips -s format jpeg -s formatOptions 80 "$f" --out "${f%.png}.jpg" > /dev/null; echo "SHOT $(basename "$f" .png) $(base64 -i "${f%.png}.jpg" | tr -d '\n')"; done; true
