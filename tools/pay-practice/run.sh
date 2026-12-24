#!/bin/bash
# iPhone payment practice run: the real app in a simulator, Apple's StoreKit test store, a local server. No real money, no Apple ID.
# Use an iOS 26.2 simulator (Xcode 26.3): buying hangs in Apple's iOS 26.5 simulator (developer.apple.com/forums/thread/826364).
# Needs a Mac with Xcode, Node 22 and the xcodeproj gem. Run it from a throwaway clone: it edits the Xcode project. Pictures land in shots/.
cd "$(dirname "$0")/../.." || exit 1
[ -n "$THROWAWAY" ] || { echo "Run it in a throwaway clone: THROWAWAY=1 $0"; exit 1; }
(cd api && npm install --no-audit --no-fund > /dev/null) || exit 1
npm run ios:sync > /dev/null || exit 1
P=ios/App/App/public/index.html; sed -i '' 's#https://hybrid-api.hybridapp.workers.dev#http://localhost:8791#g' $P; grep -c 'localhost:8791' $P
# The app keeps its own names private, so this throwaway copy gets a way in for the test
perl -pi -e 's/^function upgradeFeature\(/window.__x = s => eval(s);\nfunction upgradeFeature(/' $P; grep -q '__x = s' $P || { echo "No way into the app: upgradeFeature moved"; exit 1; }
/usr/libexec/PlistBuddy -c "Add :NSAppTransportSecurity dict" -c "Add :NSAppTransportSecurity:NSAllowsLocalNetworking bool true" ios/App/App/Info.plist
ruby tools/pay-practice/add_target.rb || exit 1
node tools/pay-practice/server.mjs > server.log 2>&1 & trap 'kill %1; [ -n "$D" ] && xcrun simctl delete $D' EXIT
sleep 3; curl -sf "localhost:8791/practice/join" > /dev/null || { echo "The local server did not start"; cat server.log; exit 1; }
XB="-project ios/App/App.xcodeproj -scheme PayPractice -derivedDataPath dd CODE_SIGNING_ALLOWED=NO"
xcodebuild build-for-testing $XB -destination "generic/platform=iOS Simulator" > build.log 2>&1 || { grep -E "error:" build.log | sort -u | cut -c1-500; exit 1; }
IOS=$(xcrun simctl list runtimes -j | python3 -c "import json,sys;print([r['identifier'] for r in json.load(sys.stdin)['runtimes'] if r.get('isAvailable') and r['platform']=='iOS'][-1])")
PT=$(xcrun simctl list runtimes -j | python3 -c "import json,sys;print([t['identifier'] for r in json.load(sys.stdin)['runtimes'] if r['identifier']=='$IOS' for t in r['supportedDeviceTypes'] if 'Pro' in t['name'] and 'Max' not in t['name'] and t['productFamily']=='iPhone'][-1])")
echo "phone $IOS $PT"; D=$(xcrun simctl create PayPractice "$PT" "$IOS")
# A freshly wiped phone for every test: Apple's test store remembers a used free trial between tests
R=0; : > log.txt; mkdir -p shots
for T in ${TESTS:-test1_trialThenCancel test2_paymentAndRefund test3_yearlyRestoreAndProblems test4_founding test5_yearlyTrial}; do
  xcrun simctl shutdown $D 2> /dev/null; xcrun simctl erase $D; xcrun simctl boot $D; xcrun simctl bootstatus $D > /dev/null
  xcodebuild test-without-building $XB -destination "id=$D" -only-testing:PayTests/PayTests/$T -resultBundlePath $T.xcresult >> log.txt 2>&1 || R=1
  xcrun xcresulttool export attachments --path $T.xcresult --output-path shots/$T > /dev/null 2>&1
done
grep -E "^RESULT|error:|Test Case|TEST |BUILD" log.txt | sort -u -k1,20 | cut -c1-500; echo "--- server"; tail -30 server.log
exit $R
