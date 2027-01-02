#!/bin/bash
# See README.md.
cd "$(dirname "$0")/../.." || exit 1
[ -n "$THROWAWAY" ] || { echo "Run it in a throwaway clone: THROWAWAY=1 $0"; exit 1; }
npm run ios:sync > sync.log 2>&1 || { tail -20 sync.log; exit 1; }
IOS=$(xcrun simctl list runtimes -j | python3 -c "import json,sys;print([r['identifier'] for r in json.load(sys.stdin)['runtimes'] if r.get('isAvailable') and r['platform']=='iOS'][-1])")
PT=$(xcrun simctl list runtimes -j | python3 -c "import json,sys;print([t['identifier'] for r in json.load(sys.stdin)['runtimes'] if r['identifier']=='$IOS' for t in r['supportedDeviceTypes'] if t['name']=='${PHONE:-iPhone 17 Pro}'][-1])")
echo "phone $IOS $PT"; D=$(xcrun simctl create MilesetSleepTest "$PT" "$IOS") || exit 1; xcrun simctl boot "$D"
python3 - <<'P' &
import http.server, json
n = 0
class H(http.server.BaseHTTPRequestHandler):
    def do_POST(s):
        global n; n += 1; b = s.rfile.read(int(s.headers['content-length'])); open(f'post-{n}.json', 'wb').write(b); j = json.loads(b)
        print('POST', n, 'login', s.headers['authorization'], 'background', s.headers['x-mileset-background'], {k: len(v) for k, v in j.items()}, flush=True)
        s.send_response(200); s.end_headers(); s.wfile.write(b'{}')
    def log_message(s, *a): pass
http.server.HTTPServer(('127.0.0.1', 8899), H).serve_forever()
P
SRV=$!; trap 'kill $SRV; xcrun simctl delete $D' EXIT
# the real app, Release, then started once
xcodebuild build -project ios/App/App.xcodeproj -scheme App -configuration Release -destination "id=$D" -derivedDataPath dd CODE_SIGN_IDENTITY=- CODE_SIGN_STYLE=Manual DEVELOPMENT_TEAM= PROVISIONING_PROFILE_SPECIFIER= > build.log 2>&1
B=$?; grep -E "(error|warning):.*" build.log | grep -E "error:|MilesetSleepSync|MilesetHealthKit|AppDelegate" | sort -u | cut -c1-400; [ $B = 0 ] || { tail -30 build.log | cut -c1-400; exit 1; }; echo "REAL APP BUILD OK"
xcrun simctl bootstatus "$D" > /dev/null; xcrun simctl install "$D" "$(find dd/Build/Products -name App.app | head -1)" && xcrun simctl launch "$D" com.milesetapp.app; sleep 12
xcrun simctl spawn "$D" launchctl list | grep -q com.milesetapp.app && echo "REAL APP STILL RUNNING" || { echo "REAL APP STOPPED"; exit 1; }
xcrun simctl terminate "$D" com.milesetapp.app
(cd tools/sleep-test && xcodegen -q) || exit 1
xcodebuild test -project tools/sleep-test/SleepTest.xcodeproj -scheme SleepTest -destination "id=$D" -derivedDataPath ddt -parallel-testing-enabled NO CODE_SIGN_IDENTITY=- > test.log 2>&1; R=$?
grep -E "RESULT|error:|Test Case.*(passed|failed)|^TREE" test.log | sort -u | cut -c1-500; [ $R = 0 ] || { grep -A90 "^TREE" test.log | cut -c1-180 | head -100; tail -15 test.log; }
N=$(ls post-*.json 2> /dev/null | wc -l | tr -d ' '); echo "posts: $N (2 wanted: the night once, then the one that landed in the background)"; [ "$N" = 2 ] || R=1
exit $R
