"""Require real connected Android test results; NO-SOURCE is not a pass."""
from pathlib import Path
import xml.etree.ElementTree as ET

root = Path("artifacts/vyde/modules/vyde-media/android/build/outputs/androidTest-results/connected")
suites = []
for path in root.rglob("*.xml"):
    document = ET.parse(path).getroot()
    suites.extend([document] if document.tag == "testsuite" else document.findall("testsuite"))
cases = [case for suite in suites for case in suite.findall("testcase")
         if case.get("classname") == "com.vyde.media.download.DownloadIntegrationTest"]
assert len({case.get("name") for case in cases}) >= 8, "Missing connected Android integration cases"
assert all(case.find(kind) is None for case in cases for kind in ("failure", "error", "skipped")), "Android integration failure or skip"
print(f"Verified {len(cases)} connected Android integration results")
