"""Require connected results for all Android suites; NO-SOURCE is not a pass."""
import json
from pathlib import Path
import xml.etree.ElementTree as ET

root = Path("artifacts/vyde/modules/vyde-media/android/build/outputs/androidTest-results/connected")
suites = []
for path in root.rglob("*.xml"):
    document = ET.parse(path).getroot()
    suites.extend([document] if document.tag == "testsuite" else document.findall("testsuite"))
required = {"com.vyde.media.download.DownloadIntegrationTest": 8,
            "com.vyde.media.download.WorkerAndAudioIntegrationTest": 4,
            "com.vyde.media.download.LiveTransferIntegrationTest": 11}
total = 0
for classname, minimum in required.items():
    cases = [case for suite in suites for case in suite.findall("testcase") if case.get("classname") == classname]
    assert len({case.get("name") for case in cases}) >= minimum, f"Missing connected Android cases: {classname}"
    assert all(case.find(kind) is None for case in cases for kind in ("failure", "error", "skipped")), f"Android failure or skip: {classname}"
    total += len(cases)
print(f"Verified {total} connected Android integration results")

recovery = json.loads(Path("integration-evidence/process-recovery.json").read_text())
assert recovery["status"] == "passed" and recovery["signal"] == "SIGKILL" and recovery["oldPidGone"] is True
before, after = recovery["before"], recovery["after"]
assert before["pid"] > 1 and after["pid"] != before["pid"] and after["initialPid"] == before["pid"]
assert after["reopenedBytes"] >= before["bytes"] > 0
assert after["status"] == "completed" and after["mediaValidated"] is True and after["partRemoved"] is True
assert after["sha256"] == before["expectedSha256"]
assert any(int(request["range"][6:-1]) >= before["bytes"] and request["ifRange"] == '\"fixture-v1\"'
           for request in after["requests"][1:] if request.get("range")), "Missing resumed Range/If-Range"
print("Verified real process-death foreground recovery result")

scenarios = json.loads(Path("integration-evidence/scheduler-host-scenarios.json").read_text())
assert {s["scenario"] for s in scenarios} == {"long-retry", "stop-requeue", "notification-denied"}
assert all(s["status"] == "passed" and s["after"]["mediaValidated"] is True
           and s["after"]["partRemoved"] is True
           and s["after"]["sha256"] == s["before"]["expectedSha256"] for s in scenarios)
for scenario in scenarios:
    requests = scenario["after"]["requests"]
    assert len(requests) == (1 if scenario["scenario"] == "notification-denied" else 2)
    if scenario["scenario"] == "long-retry":
        assert requests[1]["at"] - requests[0]["at"] >= 39.5
    elif scenario["scenario"] == "stop-requeue":
        assert "Stopping" in scenario["stopOutput"]
        assert int(requests[1]["range"][6:-1]) >= scenario["before"]["bytes"] > 0
        assert requests[1]["ifRange"] == '\"fixture-v1\"'
    else:
        assert scenario["before"]["notificationPermissionGranted"] is False and scenario["before"]["notificationsEnabled"] is False
        assert scenario["after"]["notificationPermissionGranted"] is False and scenario["after"]["notificationsEnabled"] is False
        assert requests[0]["lastChunkAt"] - requests[0]["at"] >= 12
print("Verified scheduler recovery and denied-notification scenarios outside instrumentation")


network = json.loads(Path("integration-evidence/network-recovery.json").read_text())
assert network["status"] == "passed" and network["restorationErrors"] == []
before, lost, held, after = (network[key] for key in ("before", "offline", "heldOffline", "after"))
assert before["connectivity"]["default"] is not None
assert before["bytes"] > 0 and lost["bytes"] >= before["bytes"] and held["bytes"] == lost["bytes"]
for state in (lost, held):
    assert state["connectivity"]["default"] is None
    assert not any(n["internet"] for n in state["connectivity"]["networks"])
    assert state["running"] is False and state["outputExists"] is False
assert held["connectivity"]["elapsedMs"] - lost["connectivity"]["elapsedMs"] >= 4500
assert any(e["kind"] == "lost" and e["network"] == before["connectivity"]["default"] for e in lost["connectivity"]["events"])
assert network["offlineRequestCounts"] == [1, 1]
assert after["status"] == "completed" and after["connectivity"]["default"] is not None
assert after["mediaValidated"] is True and after["partRemoved"] is True and after["sha256"] == before["expectedSha256"]
assert any(e["kind"] == "available" and e["elapsedMs"] > held["connectivity"]["elapsedMs"] for e in after["connectivity"]["events"])
assert any(r.get("range") and int(r["range"][6:-1]) >= lost["bytes"] and r["ifRange"] == '\"fixture-v1\"' for r in after["requests"][1:])
print("Verified actual network loss, offline quiescence and validated automatic recovery")

screen_off = json.loads(Path("integration-evidence/screen-off-recovery.json").read_text())
assert screen_off["status"] == "passed" and screen_off["restorationErrors"] == []
assert screen_off["awakeBefore"] == "Awake" and screen_off["wakefulnessAfterSleep"] == "Asleep"
assert screen_off["restoredWakefulness"] == "Awake" and screen_off["screenOffSeconds"] >= 10
before, advanced, completed = (screen_off[key] for key in ("beforeSleep", "advancedWhileAsleep", "completedWhileAsleep"))
assert before["bytes"] > 0 and advanced["bytes"] >= before["bytes"] + 524288
assert advanced["status"] == "downloading" and advanced["running"] is True
assert completed["status"] == "completed" and completed["mediaValidated"] is True and completed["partRemoved"] is True
assert completed["sha256"] == before["expectedSha256"]
assert completed["pid"] == advanced["pid"]
print("Verified persistent transfer progress and completion with Android reporting Asleep")
