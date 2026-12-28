#!/bin/bash
# Screenshots of the TV guide and the half-folded player in the Simulator, against tools/test-server.
#   tools/ios-shots.sh <MKIPTV.app (Debug, simulator)> <out dir>
set -uo pipefail
APP="$1"; OUT="$2"; ID=com.mkuz.mkiptv; HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$OUT"
python3 "$HERE/test-server/server.py" 8099 >"$OUT/server.log" 2>&1 & SERVER=$!
trap 'kill $SERVER' EXIT
export SIMCTL_CHILD_MK_SERVER=http://127.0.0.1:8099

make() { # <device type pattern>: creates and starts the newest matching simulator on the newest runtime that takes it
  python3 - "$1" <<'PY'
import json, re, subprocess, sys
def simctl(*a): return json.loads(subprocess.check_output(["xcrun", "simctl", "list", *a, "-j"]))
types = [t for t in simctl("devicetypes")["devicetypes"] if re.search(sys.argv[1], t["name"])]
runtimes = [r for r in simctl("runtimes")["runtimes"] if r["platform"] == "iOS" and r["isAvailable"]]
runtimes.sort(key=lambda r: [int(v) for v in r["version"].split(".")], reverse=True)
for t in reversed(types):
    for r in runtimes:
        p = subprocess.run(["xcrun", "simctl", "create", t["name"], t["identifier"], r["identifier"]], capture_output=True, text=True)
        if p.returncode == 0:
            print(p.stdout.strip()); sys.exit()
sys.exit("no simulator for " + sys.argv[1])
PY
}

device() { # <name> <device type pattern>
  NAME=$1; D=$(make "$2") || { echo "::error::no $2 simulator"; return 1; }
  xcrun simctl boot "$D"; xcrun simctl bootstatus "$D" -b >/dev/null
  xcrun simctl status_bar "$D" override --time "9:41" --batteryState charged --batteryLevel 100 || true
  xcrun simctl install "$D" "$APP"
}

shot() { # <file> [KEY=value ...]: opens the app with those settings and takes the picture
  local file=$1; shift
  xcrun simctl terminate "$D" $ID >/dev/null 2>&1 || true
  env $(printf 'SIMCTL_CHILD_%s ' "$@") xcrun simctl launch "$D" $ID >/dev/null || { echo "::error::$NAME $file: did not start"; return; }
  sleep "${WAIT:-14}"
  xcrun simctl spawn "$D" launchctl list | grep -q $ID || echo "::error::$NAME $file: the app is no longer running"
  xcrun simctl io "$D" screenshot --display=1 "$OUT/$NAME-$file.png" >/dev/null 2>&1 || xcrun simctl io "$D" screenshot "$OUT/$NAME-$file.png" >/dev/null
  echo "$NAME-$file"
}

device duo "iPhone Duo" && {
  WAIT=40 shot live MK_TAB=live   # the first start on a new simulator is slow
  WAIT=30 shot guide MK_TAB=live MK_GUIDE=1
  WAIT=25 shot half-live MK_PLAY=live MK_FOLD=1
  WAIT=25 shot half-film MK_PLAY=movie MK_FOLD=1
  shot player MK_PLAY=live
  xcrun simctl shutdown "$D"
}
device ipad "^iPad Pro 11-inch|^iPad Air 11-inch" && {
  WAIT=30 shot guide MK_TAB=live MK_GUIDE=1
  WAIT=25 shot half-live MK_PLAY=live MK_FOLD=1
  xcrun simctl shutdown "$D"
}
grep -c get_simple_data_table "$OUT/server.log"
