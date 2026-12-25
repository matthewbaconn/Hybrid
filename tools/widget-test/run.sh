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
PT=$(xcrun simctl list runtimes -j | python3 -c "import json,sys;print([t['identifier'] for r in json.load(sys.stdin)['runtimes'] if r['identifier']=='$IOS' for t in r['supportedDeviceTypes'] if 'Pro' in t['name'] and 'Max' not in t['name'] and t['productFamily']=='iPhone'][-1])")
echo "phone $IOS $PT"; D=$(xcrun simctl create MilesetWidgetTest "$PT" "$IOS") || exit 1; trap 'xcrun simctl delete $D' EXIT; xcrun simctl boot "$D"
# Signed "to run locally" so the App Group works; no Apple account needed
xcodebuild build -project ios/App/App.xcodeproj -scheme App -configuration "${CONFIG:-Debug}" -destination "id=$D" -derivedDataPath dd CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM= PROVISIONING_PROFILE_SPECIFIER= > build.log 2>&1
B=$?; grep -E "(error|warning):.*" build.log | grep -E "error:|MilesetWidget" | sort -u | cut -c1-400; [ $B = 0 ] || { tail -30 build.log | cut -c1-400; exit 1; }; echo "BUILD OK"
A=$(find dd/Build/Products -name App.app | head -1); ls "$A/PlugIns" "$A/PlugIns/MilesetWidget.appex"; du -sh "$A/PlugIns/MilesetWidget.appex"
xcrun simctl bootstatus "$D" > /dev/null; xcrun simctl install "$D" "$A" || exit 1
cd tools/widget-test && xcodegen -q && rm -rf out && xcodebuild test -project WidgetTest.xcodeproj -scheme WidgetTest -destination "id=$D" -resultBundlePath out/r.xcresult -derivedDataPath ddt -parallel-testing-enabled NO > test.log 2>&1; R=$?
grep -E "^RESULT|error:|Test Case|TEST " test.log | cut -c1-900; [ -n "$VERBOSE" ] && grep -A150 "^RESULT no\|^RESULT Mileset" test.log | cut -c1-220 | head -150
G=$(xcrun simctl get_app_container "$D" com.milesetapp.app group.com.milesetapp.app) && plutil -p "$G/Library/Preferences/group.com.milesetapp.app.plist" | cut -c1-600
xcrun xcresulttool export attachments --path out/r.xcresult --output-path out/shots > /dev/null
exit $R
