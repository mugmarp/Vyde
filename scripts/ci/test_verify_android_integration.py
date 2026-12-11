import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name('verify_android_integration.py').resolve()

class ReportGateTest(unittest.TestCase):
    def run_gate(self, marker='', count=8, classname='com.vyde.media.download.DownloadIntegrationTest', missing=False, worker_count=4, live_count=11, recovery_override=None, missing_recovery=False, missing_scheduler=False, notification_override=None, missing_network=False, network_override=None, missing_screen_off=False, screen_off_override=None):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / 'artifacts/vyde/modules/vyde-media/android/build/outputs/androidTest-results/connected'
            root.mkdir(parents=True)
            if not missing:
                cases = ''.join(f'<testcase classname="{cls}" name="case{i}">{marker if i == 0 else ""}</testcase>' for cls, size in [(classname, count), ('com.vyde.media.download.WorkerAndAudioIntegrationTest', worker_count), ('com.vyde.media.download.LiveTransferIntegrationTest', live_count)] for i in range(size))
                (root / 'TEST-results.xml').write_text(f'<testsuite>{cases}</testsuite>')
            evidence = Path(directory) / 'integration-evidence'
            evidence.mkdir()
            recovery = {"status": "passed", "signal": "SIGKILL", "oldPidGone": True,
                        "before": {"pid": 100, "bytes": 300, "expectedSha256": "expected"},
                        "after": {"pid": 200, "initialPid": 100, "reopenedBytes": 300,
                                  "status": "completed", "mediaValidated": True, "partRemoved": True,
                                  "sha256": "expected", "requests": [{"range": None}, {"range": "bytes=300-", "ifRange": '\"fixture-v1\"'}]}}
            if recovery_override:
                recovery_override(recovery)
            if not missing_recovery:
                (evidence / 'process-recovery.json').write_text(json.dumps(recovery))
            scheduler = [{"scenario": mode, "status": "passed", "stopOutput": "Stopping job",
                          "before": {"expectedSha256": "expected", "bytes": 300},
                          "after": {"sha256": "expected", "mediaValidated": True, "partRemoved": True,
                                    "requests": [{"range": None, "at": 0}, {"range": "bytes=300-", "ifRange": '\"fixture-v1\"', "at": 40}]}}
                         for mode in ("long-retry", "stop-requeue")]
            denied = {"scenario": "notification-denied", "status": "passed", "stopOutput": None,
                      "before": {"expectedSha256": "expected", "notificationPermissionGranted": False, "notificationsEnabled": False},
                      "after": {"sha256": "expected", "mediaValidated": True, "partRemoved": True,
                                "notificationPermissionGranted": False, "notificationsEnabled": False,
                                "requests": [{"range": None, "at": 0, "lastChunkAt": 15}]}}
            if notification_override:
                notification_override(denied)
            scheduler.append(denied)
            if not missing_scheduler:
                (evidence / 'scheduler-host-scenarios.json').write_text(json.dumps(scheduler))
            network = {"status": "passed", "restorationErrors": [], "offlineRequestCounts": [1, 1],
                       "before": {"bytes": 300, "expectedSha256": "expected", "connectivity": {"default": "100"}},
                       "offline": {"bytes": 300, "running": False, "outputExists": False,
                                   "connectivity": {"default": None, "networks": [], "elapsedMs": 1000,
                                                    "events": [{"kind": "lost", "network": "100", "elapsedMs": 900}]}},
                       "heldOffline": {"bytes": 300, "running": False, "outputExists": False,
                                       "connectivity": {"default": None, "networks": [], "elapsedMs": 6000}},
                       "after": {"status": "completed", "mediaValidated": True, "partRemoved": True, "sha256": "expected",
                                 "connectivity": {"default": "101", "events": [{"kind": "available", "network": "101", "elapsedMs": 7000}]},
                                 "requests": [{"range": None}, {"range": "bytes=300-", "ifRange": '\"fixture-v1\"'}]}}
            if network_override:
                network_override(network)
            if not missing_network:
                (evidence / 'network-recovery.json').write_text(json.dumps(network))
            screen_off = {"status": "passed", "restorationErrors": [], "awakeBefore": "Awake",
                          "wakefulnessAfterSleep": "Asleep", "restoredWakefulness": "Awake",
                          "screenOffSeconds": 18.2,
                          "beforeSleep": {"bytes": 16384, "expectedSha256": "expected"},
                          "advancedWhileAsleep": {"bytes": 600000, "status": "downloading", "running": True, "pid": 100},
                          "completedWhileAsleep": {"status": "completed", "mediaValidated": True,
                                                    "partRemoved": True, "sha256": "expected", "pid": 100}}
            if screen_off_override:
                screen_off_override(screen_off)
            if not missing_screen_off:
                (evidence / 'screen-off-recovery.json').write_text(json.dumps(screen_off))
            return subprocess.run([sys.executable, str(SCRIPT)], cwd=directory, capture_output=True, text=True)

    def test_both_complete_suites_pass(self):
        self.assertEqual(self.run_gate().returncode, 0)

    def test_missing_short_or_wrong_suite_fails(self):
        for options in [dict(missing=True), dict(count=7), dict(classname='OtherTest'), dict(worker_count=0), dict(worker_count=3), dict(live_count=0), dict(live_count=10)]:
            with self.subTest(options=options):
                self.assertNotEqual(self.run_gate(**options).returncode, 0)

    def test_failure_error_or_skip_fails(self):
        for marker in ['<failure/>', '<error/>', '<skipped/>']:
            with self.subTest(marker=marker):
                self.assertNotEqual(self.run_gate(marker=marker).returncode, 0)

    def test_missing_or_invalid_process_recovery_fails(self):
        self.assertNotEqual(self.run_gate(missing_recovery=True).returncode, 0)
        for section, key, value in [("before", "bytes", 0), ("after", "pid", 100),
                                    ("after", "sha256", "wrong"), ("after", "requests", []),
                                    ("after", "mediaValidated", False), ("after", "partRemoved", False)]:
            with self.subTest(section=section, key=key):
                self.assertNotEqual(self.run_gate(recovery_override=lambda r: r[section].update({key: value})).returncode, 0)

    def test_missing_scheduler_results_fails(self):
        self.assertNotEqual(self.run_gate(missing_scheduler=True).returncode, 0)

    def test_granted_or_short_notification_scenario_fails(self):
        self.assertNotEqual(self.run_gate(notification_override=lambda r: r["before"].update(notificationPermissionGranted=True)).returncode, 0)
        self.assertNotEqual(self.run_gate(notification_override=lambda r: r["after"].update(notificationsEnabled=True)).returncode, 0)
        self.assertNotEqual(self.run_gate(notification_override=lambda r: r["after"]["requests"][0].update(lastChunkAt=1)).returncode, 0)

    def test_missing_or_unproven_network_outage_fails(self):
        self.assertNotEqual(self.run_gate(missing_network=True).returncode, 0)
        mutations = [lambda n: n["offline"]["connectivity"].update(default="100"),
                     lambda n: n["offline"]["connectivity"].update(networks=[{"internet": True}]),
                     lambda n: n["heldOffline"].update(running=True),
                     lambda n: n["heldOffline"]["connectivity"].update(elapsedMs=1100),
                     lambda n: n["offline"]["connectivity"].update(events=[]),
                     lambda n: n["after"].update(sha256="wrong"),
                     lambda n: n.update(restorationErrors=["failed"]),
                     lambda n: n["after"].update(requests=[{"range": None}])]
        for change in mutations:
            with self.subTest(change=change):
                self.assertNotEqual(self.run_gate(network_override=change).returncode, 0)

    def test_missing_or_unproven_screen_off_recovery_fails(self):
        self.assertNotEqual(self.run_gate(missing_screen_off=True).returncode, 0)
        mutations = [lambda s: s.update(restoredWakefulness="Asleep"),
                     lambda s: s.update(screenOffSeconds=2),
                     lambda s: s["advancedWhileAsleep"].update(bytes=16384),
                     lambda s: s["advancedWhileAsleep"].update(running=False),
                     lambda s: s["completedWhileAsleep"].update(sha256="wrong"),
                     lambda s: s["completedWhileAsleep"].update(mediaValidated=False),
                     lambda s: s.update(restorationErrors=["wake failed"])]
        for change in mutations:
            with self.subTest(change=change):
                self.assertNotEqual(self.run_gate(screen_off_override=change).returncode, 0)
