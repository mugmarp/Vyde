#!/usr/bin/env bash
set -euo pipefail
repo_root="$(git rev-parse --show-toplevel)"
evidence_dir="$repo_root/integration-evidence"
mkdir -p "$evidence_dir"
collect() {
  result=$?
  trap - EXIT
  timeout 10s adb logcat -d -v threadtime > "$evidence_dir/logcat.txt" 2>&1 || true
  timeout 10s adb shell dumpsys jobscheduler > "$evidence_dir/jobscheduler.txt" 2>&1 || true
  exit "$result"
}
trap collect EXIT
adb logcat -c
./gradlew :vyde-media:connectedDebugAndroidTest -PreactNativeArchitectures=x86_64 --no-daemon
