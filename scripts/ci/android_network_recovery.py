"""Actual interface/default-network outage on the disposable Actions emulator only."""
import json
import os
from pathlib import Path
import re
import subprocess
import time

from android_process_recovery import PACKAGE, ACTIVITY, adb, snapshot, wait_for


def offline(state):
    network = state.get('connectivity', {})
    return ('default' in network and network['default'] is None
            and not any(n['internet'] for n in network['networks']))


def server_state(session):
    cert = Path(os.environ['RUNNER_TEMP']) / 'vyde-test-tls/server.crt'
    result = subprocess.run(['curl', '--silent', '--fail', '--cacert', str(cert),
                             '--resolve', '10.0.2.2:9443:127.0.0.1', '--noproxy', '*',
                             f'https://10.0.2.2:9443/state/{session}'],
                            capture_output=True, text=True, timeout=10, check=True)
    return json.loads(result.stdout)


def main():
    assert os.environ.get('GITHUB_ACTIONS') == 'true'
    assert adb('get-serialno').startswith('emulator-')
    assert adb('shell', 'getprop', 'ro.kernel.qemu') == '1'
    root = Path(os.environ['GITHUB_WORKSPACE'])
    evidence_dir = root / 'integration-evidence'
    result = {'status': 'started', 'scope': 'Emulator network loss/restoration, not physical radio handover'}
    ethernet = []
    wifi = data = None
    try:
        result['rootResponse'] = adb('root')
        adb('wait-for-device')
        assert adb('shell', 'id', '-u') == '0', 'Debuggable emulator root required for Ethernet link control'
        result['fingerprint'] = adb('shell', 'getprop', 'ro.build.fingerprint')
        result['sdk'] = adb('shell', 'getprop', 'ro.build.version.sdk')
        wifi = adb('shell', 'settings', 'get', 'global', 'wifi_on')
        data = adb('shell', 'settings', 'get', 'global', 'mobile_data')
        assert wifi in ('0', '1'), f'Unsupported initial Wi-Fi state: {wifi}'
        result['initialSettings'] = {'wifi': wifi, 'data': data}
        assert adb('shell', 'pm', 'clear', PACKAGE) == 'Success'
        adb('shell', 'pm', 'grant', PACKAGE, 'android.permission.POST_NOTIFICATIONS')
        adb('shell', 'am', 'start', '-W', '-n', ACTIVITY, '--es', 'command', 'network-loss')
        before = wait_for(lambda s: s.get('status') == 'downloading' and s.get('bytes', 0) > 0
                          and s.get('connectivity', {}).get('default') is not None, 30)
        result['before'] = before
        networks = before['connectivity']['networks']
        assert any(n['validated'] and n['internet'] for n in networks)
        ethernet = [n['interface'] for n in networks if n['ethernet'] and n['internet']]
        assert all(isinstance(i, str) and re.fullmatch(r'eth\d+', i) for i in ethernet), ethernet
        assert not any(n['cellular'] and n['internet'] for n in networks) or data in ('0', '1')
        result['controlledEthernetInterfaces'] = ethernet
        result['wifiDisable'] = adb('shell', 'svc', 'wifi', 'disable')
        if data in ('0', '1'):
            result['dataDisable'] = adb('shell', 'svc', 'data', 'disable')
        for interface in ethernet:
            adb('shell', 'ip', 'link', 'set', interface, 'down')
        lost = wait_for(lambda s: offline(s) and not s.get('running'), 30)
        result['offline'] = lost
        assert lost['bytes'] >= before['bytes'] > 0 and lost['outputExists'] is False
        assert any(e['kind'] == 'lost' and e['network'] == before['connectivity']['default']
                   for e in lost['connectivity']['events'])
        first_count = len(server_state(before['session'])['requests'])
        time.sleep(5)
        held = snapshot()
        result['heldOffline'] = held
        assert offline(held) and not held['running'] and held['outputExists'] is False
        assert held['bytes'] == lost['bytes']
        result['offlineRequestCounts'] = [first_count, len(server_state(before['session'])['requests'])]
        assert result['offlineRequestCounts'] == [1, 1]
        for interface in ethernet:
            adb('shell', 'ip', 'link', 'set', interface, 'up')
        if wifi == '1':
            adb('shell', 'svc', 'wifi', 'enable')
        if data == '1':
            adb('shell', 'svc', 'data', 'enable')
        after = wait_for(lambda s: s.get('status') == 'completed' and s.get('mediaValidated') is True, 180)
        result['after'] = after
        assert after['connectivity']['default'] is not None
        assert any(e['kind'] == 'available' and e['elapsedMs'] > held['connectivity']['elapsedMs']
                   for e in after['connectivity']['events'])
        assert after['sha256'] == before['expectedSha256'] and after['partRemoved'] is True
        assert any(r.get('range') and int(r['range'][6:-1]) >= lost['bytes']
                   and r['ifRange'] == '"fixture-v1"' for r in after['requests'][1:])
        result['status'] = 'passed'
        print('Verified actual network loss, offline quiescence and automatic validated Range recovery')
    except Exception as error:
        result.update(status='failed', error=str(error), lastSnapshot=snapshot(allow_error=True))
        raise
    finally:
        restoration = []
        for interface in ethernet:
            try:
                adb('shell', 'ip', 'link', 'set', interface, 'up')
            except Exception as error:
                restoration.append(str(error))
        for setting, name in ((wifi, 'wifi'), (data, 'data')):
            if setting in ('0', '1'):
                try:
                    adb('shell', 'svc', name, 'enable' if setting == '1' else 'disable')
                except Exception as error:
                    restoration.append(str(error))
        restored = {}
        for setting, key in ((wifi, 'wifi_on'), (data, 'mobile_data')):
            if setting in ('0', '1'):
                try:
                    end = time.monotonic() + 5
                    while True:
                        value = adb('shell', 'settings', 'get', 'global', key)
                        restored[key] = value
                        if value == setting:
                            break
                        if time.monotonic() >= end:
                            raise RuntimeError(f'{key} was not restored to {setting}: {value}')
                        time.sleep(.1)
                except Exception as error:
                    restoration.append(str(error))
        result['restoredSettings'] = restored
        result['restorationErrors'] = restoration
        if restoration:
            result['status'] = 'failed'
        (evidence_dir / 'network-recovery.json').write_text(json.dumps(result, indent=2) + '\n')
        if restoration:
            raise RuntimeError(f'Could not restore disposable emulator network: {restoration}')


if __name__ == '__main__':
    main()
