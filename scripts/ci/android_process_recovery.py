"""CI-emulator-only real SIGKILL, followed by explicit foreground resume."""
import json
import os
from pathlib import Path
import subprocess
import time

PACKAGE = 'com.vyde.media.test'
ACTIVITY = f'{PACKAGE}/com.vyde.media.download.ProcessRecoveryHarnessActivity'


def adb(*args):
    result = subprocess.run(['adb', *args], capture_output=True, text=True, timeout=20)
    if result.returncode:
        raise RuntimeError(f'adb {args[:3]} failed: {result.stdout} {result.stderr}')
    return result.stdout.strip()


def snapshot(allow_error=False):
    result = subprocess.run(['adb', 'exec-out', 'run-as', PACKAGE, 'cat', 'files/process-recovery.json'],
                            capture_output=True, text=True, timeout=10)
    try:
        state = json.loads(result.stdout)
    except json.JSONDecodeError:
        return {}
    if state.get('status') == 'error' and not allow_error:
        raise RuntimeError(state['error'])
    return state


def wait_for(predicate, seconds):
    end = time.monotonic() + seconds
    last = {}
    while time.monotonic() < end:
        last = snapshot()
        if predicate(last):
            return last
        time.sleep(.1)
    raise RuntimeError(f'Recovery condition timed out: {last}')


def main():
    # This script must never target a local phone or the production package.
    assert os.environ.get('GITHUB_ACTIONS') == 'true'
    assert adb('get-serialno').startswith('emulator-')
    assert adb('shell', 'getprop', 'ro.kernel.qemu') == '1'
    root = Path(os.environ['GITHUB_WORKSPACE'])
    apks = list((root / 'artifacts/vyde/modules/vyde-media/android/build/outputs/apk/androidTest').rglob('*.apk'))
    assert len(apks) == 1, f'Expected one test APK, found {apks}'
    adb('install', '-t', '-r', str(apks[0]))
    adb('shell', 'pm', 'grant', PACKAGE, 'android.permission.POST_NOTIFICATIONS')
    adb('shell', 'am', 'start', '-W', '-n', ACTIVITY, '--es', 'command', 'start')
    before = wait_for(lambda s: s.get('status') == 'downloading' and 262144 <= s.get('bytes', 0) < s.get('total', 0), 30)
    pid = before['pid']
    assert isinstance(pid, int) and pid > 1
    assert str(pid) in adb('shell', 'pidof', PACKAGE).split()
    adb('shell', 'run-as', PACKAGE, '/system/bin/kill', '-9', str(pid))
    end = time.monotonic() + 10
    while time.monotonic() < end:
        result = subprocess.run(['adb', 'shell', 'pidof', PACKAGE], capture_output=True, text=True, timeout=10)
        if str(pid) not in result.stdout.split():
            break
        time.sleep(.1)
    else:
        raise RuntimeError('Original process survived SIGKILL')
    adb('shell', 'am', 'start', '-W', '-n', ACTIVITY, '--es', 'command', 'recover')
    after = wait_for(lambda s: s.get('status') == 'completed' and s.get('mediaValidated') is True, 100)
    assert after['pid'] != pid and after['initialPid'] == pid
    assert after['reopenedBytes'] >= before['bytes'] > 0
    assert after['sha256'] == before['expectedSha256']
    resumed = [r for r in after['requests'][1:] if r.get('range')]
    assert resumed and any(int(r['range'][6:-1]) >= before['bytes'] and r['ifRange'] == '"fixture-v1"' for r in resumed)
    result = {'status': 'passed', 'signal': 'SIGKILL', 'oldPidGone': True, 'before': before, 'after': after,
              'scope': 'Actual process kill; explicit foreground pause/resume; not automatic restart, reboot or force-stop'}
    (root / 'integration-evidence/process-recovery.json').write_text(json.dumps(result, indent=2) + '\n')
    adb('shell', 'am', 'force-stop', PACKAGE)  # Isolated target cleanup only, not an acceptance claim.
    scheduler_scenarios(root)
    print(f"Verified real process recreation: {pid} -> {after['pid']}; checkpoint {before['bytes']}; validated SHA-256")


def scheduler_scenarios(root):
    results = []
    evidence = root / 'integration-evidence/scheduler-host-scenarios.json'
    for command in ('long-retry', 'stop-requeue', 'notification-denied'):
        # Exact disposable test-package reset: the scenarios share no journal/session.
        assert adb('shell', 'pm', 'clear', PACKAGE) == 'Success'
        adb('shell', 'pm', 'revoke' if command == 'notification-denied' else 'grant', PACKAGE, 'android.permission.POST_NOTIFICATIONS')
        adb('shell', 'am', 'start', '-W', '-n', ACTIVITY, '--es', 'command', command)
        try:
            if command == 'long-retry':
                before = wait_for(lambda s: s.get('status') == 'retrying' and not s.get('running'), 30)
                assert before['nextRetry'] - time.time() * 1000 > 30000
                stop_output = None
            elif command == 'stop-requeue':
                before = wait_for(lambda s: s.get('status') == 'downloading' and s.get('bytes', 0) > 0, 30)
                stop_output = adb('shell', 'cmd', 'jobscheduler', 'stop', '-u', '0', '-n', 'vyde-downloads',
                                  '-s', '7', '-i', '1', PACKAGE, str(710000 + before['id']))
                assert 'Stopping' in stop_output
            else:
                before = wait_for(lambda s: s.get('status') == 'downloading' and s.get('bytes', 0) > 0, 30)
                assert before['notificationsEnabled'] is False and before['notificationPermissionGranted'] is False
                stop_output = None
            after = wait_for(lambda s: s.get('status') == 'completed' and s.get('mediaValidated') is True, 190)
            requests = after['requests']
            assert len(requests) == (1 if command == 'notification-denied' else 2)
            if command == 'long-retry':
                assert requests[1]['at'] - requests[0]['at'] >= 39.5
            elif command == 'stop-requeue':
                assert int(requests[1]['range'][6:-1]) >= before['bytes']
                assert requests[1]['ifRange'] == '\"fixture-v1\"'
            else:
                assert after['notificationsEnabled'] is False and after['notificationPermissionGranted'] is False
                assert requests[0]['lastChunkAt'] - requests[0]['at'] >= 12
            results.append({'scenario': command, 'status': 'passed', 'before': before, 'after': after, 'stopOutput': stop_output})
            evidence.write_text(json.dumps(results, indent=2) + '\n')
        except Exception as error:
            results.append({'scenario': command, 'status': 'failed', 'error': str(error), 'snapshot': snapshot(allow_error=True)})
            evidence.write_text(json.dumps(results, indent=2) + '\n')
            raise
        finally:
            adb('shell', 'am', 'force-stop', PACKAGE)


if __name__ == '__main__':
    main()
