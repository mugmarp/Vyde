import hashlib
import http.client
import importlib.util
from pathlib import Path
import threading
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('download_fixture_server', Path(__file__).with_name('download_fixture_server.py'))
fixture = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixture)


class FixtureServerTest(unittest.TestCase):
    def setUp(self):
        with fixture.LOCK:
            fixture.SESSIONS.clear()
        self.delay = patch.object(fixture.time, 'sleep', lambda _: None)
        self.delay.start()
        self.server = fixture.ThreadingHTTPServer(('127.0.0.1', 0), fixture.Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown(); self.server.server_close(); self.thread.join(); self.delay.stop()

    def request(self, path, headers=None):
        connection = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=5)
        try:
            connection.request('GET', path, headers=headers or {})
            response = connection.getresponse()
            return response.status, dict(response.getheaders()), response.read()
        finally:
            connection.close()

    def test_validated_range_has_exact_offset_and_body(self):
        code, headers, body = self.request('/media/slow/range', {'Range': 'bytes=1000-', 'If-Range': '"fixture-v1"'})
        self.assertEqual(code, 206); self.assertEqual(body, fixture.PAYLOADS[0][1000:])
        self.assertEqual(headers['Content-Range'], f'bytes 1000-{len(fixture.PAYLOADS[0])-1}/{len(fixture.PAYLOADS[0])}')

    def test_ignored_range_returns_full_entity(self):
        code, headers, body = self.request('/media/ignore/ignored', {'Range': 'bytes=1000-'})
        self.assertEqual(code, 200); self.assertEqual(body, fixture.PAYLOADS[0]); self.assertNotIn('Content-Range', headers)

    def test_changed_entity_reuses_length_but_changes_payload_and_validator(self):
        self.request('/media/change/changed')
        code, headers, body = self.request('/media/change/changed', {'Range': 'bytes=1000-'})
        self.assertEqual(code, 206); self.assertEqual(headers['ETag'], '"fixture-v2"')
        self.assertEqual(body, fixture.PAYLOADS[1][1000:]); self.assertNotEqual(fixture.PAYLOADS[0], fixture.PAYLOADS[1])
        _, _, full = self.request('/media/change/changed')
        self.assertEqual(hashlib.sha256(full).digest(), hashlib.sha256(fixture.PAYLOADS[1]).digest())

    def test_disconnect_is_real_truncated_body_not_successful_short_response(self):
        with self.assertRaises(http.client.IncompleteRead):
            self.request('/media/drop/disconnected')
        _, headers, body = self.request('/media/drop/disconnected', {'Range': 'bytes=1000-'})
        self.assertEqual(body, fixture.PAYLOADS[0][1000:]); self.assertEqual(headers['ETag'], '"fixture-v1"')

    def test_impossible_range_is_rejected(self):
        code, _, body = self.request('/media/slow/invalid', {'Range': 'bytes=999999999-'})
        self.assertEqual(code, 416); self.assertEqual(body, b'')

    def test_retry_after_first_refuses_then_serves_valid_entity(self):
        code, headers, body = self.request('/media/retry-after/delayed')
        self.assertEqual(code, 503); self.assertEqual(headers['Retry-After'], '40'); self.assertEqual(body, b'')
        code, _, body = self.request('/media/retry-after/delayed')
        self.assertEqual(code, 200); self.assertEqual(body, fixture.PAYLOADS[0])
        requests = fixture.SESSIONS['delayed']['requests']
        self.assertEqual(len(requests), 2); self.assertGreaterEqual(requests[1]['at'], requests[0]['at'])

    def test_notification_fixture_is_complete_and_records_final_chunk_time(self):
        code, _, body = self.request('/media/notification/permission')
        self.assertEqual(code, 200); self.assertEqual(body, fixture.PAYLOADS[0])
        request = fixture.SESSIONS['permission']['requests'][0]
        self.assertGreaterEqual(request['lastChunkAt'], request['at'])

    def test_network_fixture_returns_complete_validated_entity(self):
        code, headers, body = self.request('/media/network/network-loss')
        self.assertEqual(code, 200); self.assertEqual(body, fixture.PAYLOADS[0])
        self.assertEqual(headers['ETag'], '"fixture-v1"')
        self.assertIn('lastChunkAt', fixture.SESSIONS['network-loss']['requests'][0])

    def test_screen_off_fixture_is_large_slow_and_validated(self):
        code, headers, body = self.request('/media/screen-off/screen-off')
        self.assertEqual(code, 200); self.assertEqual(body, fixture.PAYLOADS[0])
        self.assertEqual(headers['ETag'], '"fixture-v1"')
        self.assertEqual(fixture.SESSIONS['screen-off']['size'], len(body))
