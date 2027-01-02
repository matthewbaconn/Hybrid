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
  cp page.html "$A/public/index.html"; xcrun simctl install $D "$A"; xcrun simctl launch $D com.milesetapp.app > /dev/null; sleep 40; xcrun simctl terminate $D com.milesetapp.app   # the first start of a new simulator is far slower than a phone
  node ../feel-sim/inject.mjs "$A/public/index.html" $3; python3 - "$A/public/index.html" <<'P'
import sys; p = sys.argv[1]; s = open(p).read(); a = s.index("</script>"); m = s[:a]
for x, y in (('"hy-nonew": "1", "hy-new": "9999"', '"hy-new": localStorage.getItem("pop-sim") ? localStorage.getItem("hy-new") : "2026-12-31", "pop-sim": "1"'), ('addEventListener("load", async', 'addEventListener("no-scenes", async')): assert x in m, x; m = m.replace(x, y)
b = s[a:]; why = 'const npWhy = t => { let e = document.getElementById("np-why"); if (!e){ e = document.createElement("div"); e.id = "np-why"; e.setAttribute("role", "img"); e.style.cssText = "position:fixed;left:50%;top:2px;width:4px;height:4px;z-index:9999;pointer-events:none"; document.body.append(e); } e.setAttribute("aria-label", "why " + (e.getAttribute("aria-label") || "").slice(4) + " | " + t); };\n'
for x, y in (('function whatsNew(force){', why + 'function whatsNew(force){ npWhy("asked " + [mvDue(), nlDue(), !!plan, mode, !!setup, !!onb, document.querySelectorAll(".back:not(.out)").length, localStorage.getItem("hy-new"), trainedYet()]);'),
             ('!used && !npopClear(); n++)', '!used && !npopClear(); n++, npWhy([!!plan, loading, !!setup, !!authv, needsConsent(), !!daysAsk, !!obPost, !!onb, !!PL, !!GT, !!iosUp, !!actSel, !!tg, document.visibilityState, [...document.querySelectorAll(".back:not(.out)")].map(e => e.className)]))'),
             ('if (P && await npopNative(P, B, S)) return;', 'npWhy("show " + !!P); if (P && await npopNative(P, B, S)) return; npWhy("native said no");')):
    assert b.count(x) == 1, x; b = b.replace(x, y)
calls = ';(() => { const C = window.Capacitor; if (!C || !C.toNative) return; const t0 = Date.now(), L = window.__calls = {}, a = C.toNative, f = C.fromNative, put = () => { let e = document.getElementById("np-calls"); if (!e && document.body){ e = document.createElement("div"); e.id = "np-calls"; e.setAttribute("role", "img"); e.style.cssText = "position:fixed;left:40%;top:2px;width:4px;height:4px;z-index:9999;pointer-events:none"; document.body.append(e); } if (e) e.setAttribute("aria-label", "calls " + Object.values(L).join(" ; ")); }; C.toNative = function(p, m){ if (p === "LocalNotifications" && m === "cancel") return "0"; const id = a.apply(this, arguments); L[id] = p + "." + m + " " + (Date.now() - t0) + " asked"; put(); return id; }; C.fromNative = function(r){ if (r && L[r.callbackId]) L[r.callbackId] = L[r.callbackId].replace("asked", "answered " + (Date.now() - t0)); put(); return f.apply(this, arguments); }; setInterval(put, 2000); })();\n'
open(p, "w").write(m + calls + b)
P
  xcrun simctl install $D "$A"; xcrun simctl io $D recordVideo --codec h264 --force "out/$1.mov" > /dev/null 2>&1 & V=$!
  ( for n in 1 2 3; do sleep 35; P=$(pgrep -x App | tail -1); [ -z "$P" ] || sample $P 2 -file "out/$1-sample$n.txt" > /dev/null 2>&1; done ) & W=$!
  TEST_RUNNER_OUT="$O/$1" xcodebuild test-without-building -only-testing:PopUITests/PopUITests/test_pop -project PopTest.xcodeproj -scheme PopTest -destination "id=$D" -derivedDataPath ddt -parallel-testing-enabled NO > "out/$1.log" 2>&1 || X=1
  xcrun simctl uninstall $D com.milesetapp.app; xcrun simctl install $D "$A"   # the same member before the update again, for the X
  TEST_RUNNER_X_FROM=$([ $1 = light ] && echo small || echo first) xcodebuild test-without-building -only-testing:PopUITests/PopUITests/test_x -project PopTest.xcodeproj -scheme PopTest -destination "id=$D" -derivedDataPath ddt -parallel-testing-enabled NO >> "out/$1.log" 2>&1 || X=1
  kill $W 2> /dev/null; kill -INT $V; wait $V; xcrun simctl spawn $D log show --last 6m --style compact --predicate 'process == "App"' 2>/dev/null | grep -E "MilesetUpdate|JS Eval|\[error\]|rror:" | cut -c1-400 | tail -60 > "out/$1-app.txt"; echo "== $1"; grep -E "^RESULT|error:" "out/$1.log" | cut -c1-200 | tee -a out/results.txt; xcrun simctl delete $D; }
go light "iPhone 17" light large; [ $X = 0 ] || exit 1; go dark "iPhone 17" dark large; go text "iPhone 17" light accessibility-large; go small "iPhone SE (3rd generation)" dark large
rm -f page.html; ls out; exit $X
