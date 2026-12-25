#!/bin/bash
# Puts the real widget on a simulated iPhone and takes pictures. See README.md. Run it in a throwaway clone: it edits the built web page.
cd "$(dirname "$0")/../.." || exit 1
[ -n "$THROWAWAY" ] || { echo "Run it in a throwaway clone: THROWAWAY=1 $0"; exit 1; }
npm run ios:sync > sync.log 2>&1 || { tail -20 sync.log; exit 1; }
python3 - <<'P'
p="ios/App/App/public/index.html"; s=open(p,encoding="utf-8").read(); i=s.index("<head>")+6
open(p,"w",encoding="utf-8").write(s[:i]+"<script>"+open("tools/widget-test/inject.js",encoding="utf-8").read()+"</script>"+s[i:])
P
IOS=$(xcrun simctl list runtimes -j | python3 -c "import json,sys;print([r['identifier'] for r in json.load(sys.stdin)['runtimes'] if r.get('isAvailable') and r['platform']=='iOS'][-1])")
PT=$(xcrun simctl list runtimes -j | python3 -c "import json,sys;print([t['identifier'] for r in json.load(sys.stdin)['runtimes'] if r['identifier']=='$IOS' for t in r['supportedDeviceTypes'] if t['name']=='${PHONE:-iPhone 17 Pro}'][-1])")
echo "phone $IOS $PT"; D=$(xcrun simctl create MilesetWidgetTest "$PT" "$IOS") || exit 1; trap 'xcrun simctl delete $D' EXIT; xcrun simctl boot "$D"
# Signed "to run locally" so the App Group works; no Apple account needed
xcodebuild build -project ios/App/App.xcodeproj -scheme App -configuration "${CONFIG:-Debug}" -destination "id=$D" -derivedDataPath dd CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM= PROVISIONING_PROFILE_SPECIFIER= > build.log 2>&1
B=$?; grep -E "(error|warning):.*" build.log | grep -E "error:|MilesetWidget" | sort -u | cut -c1-400; [ $B = 0 ] || { tail -30 build.log | cut -c1-400; exit 1; }; echo "BUILD OK"
A=$(find dd/Build/Products -name App.app | head -1); ls "$A/PlugIns" "$A/PlugIns/MilesetWidget.appex"; du -sh "$A/PlugIns/MilesetWidget.appex"
xcrun simctl bootstatus "$D" > /dev/null; xcrun simctl install "$D" "$A" || exit 1
cd tools/widget-test && xcodegen -q && rm -rf out && mkdir -p out/shots && : > test.log
xcodebuild build-for-testing -project WidgetTest.xcodeproj -scheme WidgetTest -destination "id=$D" -derivedDataPath ddt >> test.log 2>&1 || { grep error: test.log | sort -u; exit 1; }
R=0; N=0
t(){ N=$((N+1)); LOG=out/$N-$1.log; TEST_RUNNER_LOOK=$2 xcodebuild test-without-building -project WidgetTest.xcodeproj -scheme WidgetTest -destination "id=$D" -derivedDataPath ddt -parallel-testing-enabled NO -only-testing:WidgetUITests/WidgetUITests/$1 -resultBundlePath out/$N.xcresult > $LOG 2>&1 || R=1
  grep -E "^RESULT|error:|Test Case.*(passed|failed)" $LOG | cut -c1-600; [ -n "$VERBOSE" ] && grep -A110 -E "^RESULT no|^TREE" $LOG | cut -c1-200 | head -130
  xcrun xcresulttool export attachments --path out/$N.xcresult --output-path out/x$N > /dev/null 2>&1
  python3 -c "import json,shutil;[shutil.copy('out/x$N/'+a['exportedFileName'],'out/shots/$N-'+a['suggestedHumanReadableName'].split('_')[0]+'.png') for x in json.load(open('out/x$N/manifest.json')) for a in x['attachments'] if a['exportedFileName'].endswith(('png','jpg','heic')) and a['suggestedHumanReadableName'][0].islower()]" 2> /dev/null; }
pics(){ for M in light dark; do xcrun simctl ui "$D" appearance $M; sleep 5; xcrun simctl io "$D" screenshot "out/shots/$1-$M.png" > /dev/null 2>&1; done; }
xcrun simctl status_bar "$D" override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4 > /dev/null 2>&1
t test1_place; pics work; G=$(xcrun simctl get_app_container "$D" com.milesetapp.app group.com.milesetapp.app) && plutil -p "$G/Library/Preferences/group.com.milesetapp.app.plist" | cut -c1-500
t test2_nextState; pics "done"; t test2_nextState; pics rest; t test2_nextState; pics out; t test4_tap
if [ -n "$LOOKS" ]; then for L in $LOOKS; do t test5_look $L; pics look-$L; done; xcrun simctl status_bar "$D" clear; t test6_lock; fi
ls out/shots; exit $R
