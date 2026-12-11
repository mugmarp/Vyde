"""Verify persistent download progress while the disposable Actions display sleeps."""
import json
import os
from pathlib import Path
import re
import subprocess
import time

from android_process_recovery import PACKAGE, ACTIVITY, adb, snapshot, wait_for


def wakefulness():
    output = adb('shell', 'dumpsys', 'power')
    match = re.search(r'mWakefulness=(Awake|Asleep|Dozing)', output)
    if not match:
        raise RuntimeError('Could not read Android PowerManager wakefulness')
    return match.group(1)


def main():
    assert os.environ.get('GITHUB_ACTIONS') == 'true'
    assert adb('get-serialno').startswith('emulator-')
    assert adb('shell', 'getprop', 'ro.kernel.qemu') == '1'
    root = Path(os.environ['GITHUB_WORKSPACE'])
    evidence_dir = root / 'integration-evidence'
    result = {'status': 'started', 'scope': 'Display asleep during persistent download; not Doze, quotas, or physical-device behavior'}
    sleeping_since = None
    try:
        adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP')
        end = time.monotonic() + 10
        while wakefulness() != 'Awake':
            if time.monotonic() >= end:
                raise RuntimeError('Disposable emulator did not wake before the test')
            time.sleep(.1)
        result['sdk'] = adb('shell', 'getprop', 'ro.build.version.sdk')
        result['fingerprint'] = adb('shell', 'getprop', 'ro.build.fingerprint')
        result['awakeBefore'] = wakefulness()
        assert adb('shell', 'pm', 'clear', PACKAGE) == 'Success'
        adb('shell', 'pm', 'grant', PACKAGE, 'android.permission.POST_NOTIFICATIONS')
        adb('shell', 'am', 'start', '-W', '-n', ACTIVITY, '--es', 'command', 'screen-off')
        before = wait_for(lambda s: s.get('status') == 'downloading' and 8192 <= s.get('bytes', 0) < s.get('total', 0), 30)
        result['beforeSleep'] = before
        adb('shell', 'input', 'keyevent', 'KEYCODE_SLEEP')
        end = time.monotonic() + 10
        while wakefulness() != 'Asleep':
            if time.monotonic() >= end:
                raise RuntimeError('Android did not report Asleep after KEYCODE_SLEEP')
            time.sleep(.1)
        sleeping_since = time.monotonic()
        result['wakefulnessAfterSleep'] = wakefulness()
        advanced = wait_for(lambda s: s.get('bytes', 0) >= before['bytes'] + 524288, 20)
        assert advanced['status'] == 'downloading' and advanced['running'] is True
        assert wakefulness() == 'Asleep'
        result['advancedWhileAsleep'] = advanced
        after = wait_for(lambda s: s.get('status') == 'completed' and s.get('mediaValidated') is True, 90)
        assert wakefulness() == 'Asleep', 'Display woke before download completion'
        result['completedWhileAsleep'] = after
        result['screenOffSeconds'] = round(time.monotonic() - sleeping_since, 3)
        assert after['sha256'] == before['expectedSha256'] and after['partRemoved'] is True
        result['status'] = 'passed'
        print('Verified durable download progress and completion while Android reported Asleep')
    except Exception as error:
        result.update(status='failed', error=str(error), lastSnapshot=snapshot(allow_error=True))
        raise
    finally:
        restoration = []
        try:
            adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP')
            end = time.monotonic() + 10
            while wakefulness() != 'Awake':
                if time.monotonic() >= end:
                    raise RuntimeError('Emulator wakefulness did not return to Awake')
                time.sleep(.1)
            result['restoredWakefulness'] = wakefulness()
        except Exception as error:
            restoration.append(str(error))
        result['restorationErrors'] = restoration
        if restoration:
            result['status'] = 'failed'
        (evidence_dir / 'screen-off-recovery.json').write_text(json.dumps(result, indent=2) + '\n')
        if restoration:
            raise RuntimeError(f'Could not restore emulator display state: {restoration}')


if __name__ == '__main__':
    main()
