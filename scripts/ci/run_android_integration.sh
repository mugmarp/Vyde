#!/usr/bin/env bash
set -euo pipefail
repo_root="$(git rev-parse --show-toplevel)"
evidence_dir="$repo_root/integration-evidence"
mkdir -p "$evidence_dir"
python3 "$repo_root/scripts/ci/download_fixture_server.py" --cert "$RUNNER_TEMP/vyde-test-tls/server.crt" --key "$RUNNER_TEMP/vyde-test-tls/server.key" > "$evidence_dir/fixture-server.log" 2>&1 &
fixture_pid=$!
collect() {
  result=$?
  trap - EXIT
  timeout 10s adb logcat -d -v threadtime > "$evidence_dir/logcat.txt" 2>&1 || true
  timeout 10s adb shell dumpsys jobscheduler > "$evidence_dir/jobscheduler.txt" 2>&1 || true
  timeout 10s adb pull /sdcard/Android/data/com.vyde.media.test/files/integration-failures "$evidence_dir/pre-cleanup-failures" > "$evidence_dir/pre-cleanup-capture.txt" 2>&1 || true
  kill "$fixture_pid" 2>/dev/null || true
  wait "$fixture_pid" 2>/dev/null || true
  exit "$result"
}
trap collect EXIT
for attempt in {1..30}; do
  if curl --silent --fail --cacert "$RUNNER_TEMP/vyde-test-tls/server.crt" --resolve 10.0.2.2:9443:127.0.0.1 --noproxy '*' https://10.0.2.2:9443/state/health > /dev/null; then break; fi
  if ! kill -0 "$fixture_pid" 2>/dev/null; then exit 1; fi
  sleep 1
done
curl --silent --fail --cacert "$RUNNER_TEMP/vyde-test-tls/server.crt" --resolve 10.0.2.2:9443:127.0.0.1 --noproxy '*' https://10.0.2.2:9443/state/health > /dev/null
adb logcat -c
python3 "$repo_root/scripts/ci/android_process_recovery.py"
python3 "$repo_root/scripts/ci/android_network_recovery.py"
python3 "$repo_root/scripts/ci/android_screen_off_recovery.py"
./gradlew :vyde-media:connectedDebugAndroidTest -PreactNativeArchitectures=x86_64 --no-daemon
