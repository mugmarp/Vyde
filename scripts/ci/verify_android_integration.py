"""Require connected results for both Android suites; NO-SOURCE is not a pass."""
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
            "com.vyde.media.download.LiveTransferIntegrationTest": 8}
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
