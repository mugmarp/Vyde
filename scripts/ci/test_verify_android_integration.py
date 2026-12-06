import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name('verify_android_integration.py').resolve()

class ReportGateTest(unittest.TestCase):
    def run_gate(self, marker='', count=8, classname='com.vyde.media.download.DownloadIntegrationTest', missing=False):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / 'artifacts/vyde/modules/vyde-media/android/build/outputs/androidTest-results/connected'
            root.mkdir(parents=True)
            if not missing:
                cases = ''.join(f'<testcase classname="{classname}" name="case{i}">{marker if i == 0 else ""}</testcase>' for i in range(count))
                (root / 'TEST-results.xml').write_text(f'<testsuite>{cases}</testsuite>')
            return subprocess.run([sys.executable, str(SCRIPT)], cwd=directory, capture_output=True, text=True)

    def test_eight_real_cases_pass(self):
        self.assertEqual(self.run_gate().returncode, 0)

    def test_missing_short_or_wrong_suite_fails(self):
        for options in [dict(missing=True), dict(count=7), dict(classname='OtherTest')]:
            with self.subTest(options=options):
                self.assertNotEqual(self.run_gate(**options).returncode, 0)

    def test_failure_error_or_skip_fails(self):
        for marker in ['<failure/>', '<error/>', '<skipped/>']:
            with self.subTest(marker=marker):
                self.assertNotEqual(self.run_gate(marker=marker).returncode, 0)
