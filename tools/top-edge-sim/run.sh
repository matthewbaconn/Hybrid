#!/bin/bash
# The Home Screen web app on a simulated iPhone, old code against new. Needs a Mac with Xcode 26+ and xcodegen. OLD=<folder of the old app> tools/top-edge-sim/run.sh
cd "$(dirname "$0")" || exit 1; export NEW="${NEW:-$(cd ../.. && pwd)}"; rm -rf out; mkdir -p out
OLD="$OLD" node serve.mjs > out/page.log 2>&1 & S=$!
IOS=$(xcrun simctl list runtimes -j | python3 -c "import json,re,sys;print([r['identifier'] for r in json.load(sys.stdin)['runtimes'] if r.get('isAvailable') and r['platform']=='iOS' and re.search(r'iOS-\d+-\d+\$',r['identifier'])][-1])")
for i in 1 2 3; do D=$(xcrun simctl create EdgeTest "${PHONE:-iPhone 17}" "$IOS") && break; sleep 20; done; [ -n "$D" ] || exit 1; trap 'kill $S; xcrun simctl delete $D' EXIT; echo "phone $IOS"; xcrun simctl boot $D; xcrun simctl bootstatus $D > /dev/null
xcrun simctl status_bar $D override --time 9:41 --batteryState charged --batteryLevel 100 > /dev/null 2>&1; xcrun simctl ui $D appearance dark
xcodegen -q && xcodebuild build-for-testing -project EdgeTest.xcodeproj -scheme EdgeTest -destination "id=$D" -derivedDataPath ddt > out/build.log 2>&1 || { grep error: out/build.log | sort -u; exit 1; }
t(){ TEST_RUNNER_ICON=$2 xcodebuild test-without-building -project EdgeTest.xcodeproj -scheme EdgeTest -destination "id=$D" -derivedDataPath ddt -parallel-testing-enabled NO -only-testing:EdgeUITests/EdgeUITests/$1 > out/$1-$2.log 2>&1; echo "== $1 $2 exit $?"; grep -E "^RESULT|error:" out/$1-$2.log | cut -c1-200; }
pic(){ xcrun simctl io $D screenshot "out/$1.png" > /dev/null 2>&1; }
set_(){ curl -s "http://localhost:8001/__set?$1" > /dev/null; sleep "${2:-5}"; }
looks(){ for M in dark light; do set_ "theme=$M" 14; pic $1-today-$M; for B in plan food training activities; do set_ "tab=$B"; pic $1-$B-$M; done; set_ "tab=today&y=260"; pic $1-scrolled-$M; set_ "scr=set-acct"; pic $1-back-$M; done; set_ "theme=dark&out=1" 14; pic $1-loggedout; set_ "theme=dark" 14; }
add(){ xcrun simctl openurl $D "http://localhost:$1/"; sleep 12; pic safari-$2; t test1_add $2; pic added-$2; t test2_open $2; sleep 8; pic opened-$2; }
add 8001 EdgeOld; looks old
curl -s localhost:8001/__swap; xcrun simctl terminate $D com.apple.webapp; t test2_open EdgeOld; sleep 8; set_ "theme=dark"; pic oldicon-newcode-dark; for B in plan food training activities; do set_ "tab=$B"; pic oldicon-$B-dark; done; set_ "tab=today&y=260"; pic oldicon-scrolled-dark; for B in plan food training; do set_ "tab=$B&y=260"; pic oldicon-$B-scrolled-dark; done; set_ "scr=set-acct"; pic oldicon-back-dark; set_ "theme=light" 14; pic oldicon-newcode-light; for B in today plan food training; do set_ "tab=$B&y=260"; pic oldicon-$B-scrolled-light; done; set_ "theme=dark&out=1" 14; pic oldicon-loggedout
xcrun simctl terminate $D com.apple.webapp; set_ "theme=dark" 1; add 8002 EdgeNew; looks new
for f in $(find ~/Library/Developer/CoreSimulator/Devices/$D/data -path "*WebClips*" -name Info.plist); do plutil -p "$f" | grep -viE "data|icon" | cut -c1-200; done
sort -u out/page.log | grep -v "^$" | cut -c1-500
# PRINT=1: the pictures go into the log as text too, for a workflow whose files can't be downloaded
[ -n "$PRINT" ] && for f in out/*.png; do sips -s format jpeg -s formatOptions 80 "$f" --out "${f%.png}.jpg" > /dev/null; echo "SHOT $(basename "$f" .png) $(base64 -i "${f%.png}.jpg" | tr -d '\n')"; done; true
