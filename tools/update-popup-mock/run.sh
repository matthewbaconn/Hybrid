#!/bin/bash
# Throwaway: builds the drawing, takes its pictures and clips in the iPhone simulator.
cd "$(dirname "$0")" || exit 1; rm -rf out; mkdir out
IOS=$(xcrun simctl list runtimes -j | python3 -c "import json,re,sys;print([r['identifier'] for r in json.load(sys.stdin)['runtimes'] if r.get('isAvailable') and r['platform']=='iOS' and re.search(r'iOS-\d+-\d+\$',r['identifier'])][-1])")
D=$(xcrun simctl create Pop "iPhone 17" "$IOS") || exit 1; trap 'xcrun simctl delete $D' EXIT; echo "$IOS"; xcrun simctl boot $D
xcodegen -q && xcodebuild build -project PopMock.xcodeproj -scheme PopMock -destination "id=$D" -derivedDataPath dd CODE_SIGNING_ALLOWED=NO > build.log 2>&1 || { grep error: build.log | sort -u | tee out/error.txt; exit 1; }
xcrun simctl bootstatus $D > /dev/null; xcrun simctl status_bar $D override --time 9:41 --batteryState discharging --batteryLevel 100 --cellularMode active --cellularBars 4 --wifiBars 3
B=com.milesetapp.popmock; xcrun simctl install $D "$(find dd/Build/Products -name PopMock.app | head -1)"
shot(){ xcrun simctl terminate $D $B 2>/dev/null; env "${@:2}" xcrun simctl launch $D $B > /dev/null; sleep ${W:-4}; xcrun simctl io $D screenshot out/$1.png 2>/dev/null; }
W=20 shot warm SIMCTL_CHILD_MODE=A
for t in light dark; do xcrun simctl ui $D appearance $t; sleep 2
  shot A-$t SIMCTL_CHILD_MODE=A; shot C-$t SIMCTL_CHILD_MODE=C; shot S-$t SIMCTL_CHILD_MODE=A SIMCTL_CHILD_SMALL=1; shot CS-$t SIMCTL_CHILD_MODE=C SIMCTL_CHILD_SMALL=1
  for p in 0 1 2; do shot B$p-$t SIMCTL_CHILD_MODE=B SIMCTL_CHILD_PAGE=$p; done; done
xcrun simctl ui $D content_size extra-extra-extra-large; for m in A B C; do shot big-$m SIMCTL_CHILD_MODE=$m; done; xcrun simctl ui $D content_size large
rm out/warm.png; xcrun simctl ui $D appearance light; sleep 2
for m in ${CLIPS:-A B C}; do xcrun simctl terminate $D $B 2>/dev/null
  xcrun simctl io $D recordVideo --codec h264 --force out/clip-$m.mov > /dev/null 2>&1 & V=$!; sleep 2
  SIMCTL_CHILD_MODE=$m SIMCTL_CHILD_CLIP=1 xcrun simctl launch $D $B > /dev/null; [ $m = B ] && sleep 84 || sleep 57; kill -INT $V; wait $V; done
ls -la out
