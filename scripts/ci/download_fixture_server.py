"""Controlled HTTPS byte server for disposable Android integration tests only."""
import argparse
import hashlib
import io
import json
import math
import socket
import ssl
import struct
import threading
import time
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


def payload(frequency):
    # Two MiB of PCM plus WAV header; large enough for durable checkpoints.
    block = b''.join(struct.pack('<h', int(math.sin(i * 2 * math.pi * frequency / 44100) * 6000)) for i in range(44100))
    pcm = (block * 24)[:2097152]
    stream = io.BytesIO()
    with wave.open(stream, 'wb') as writer:
        writer.setnchannels(1); writer.setsampwidth(2); writer.setframerate(44100); writer.writeframes(pcm)
    return stream.getvalue()


PAYLOADS = [payload(440), payload(880)]
LOCK = threading.Lock()
SESSIONS = {}


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def do_GET(self):
        pieces = self.path.strip('/').split('/')
        if pieces == ['info']:
            body = json.dumps({'size': len(PAYLOADS[0]), 'shaV1': hashlib.sha256(PAYLOADS[0]).hexdigest(), 'shaV2': hashlib.sha256(PAYLOADS[1]).hexdigest()}).encode()
            self.send_response(200); self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)
            return
        if len(pieces) == 2 and pieces[0] == 'state':
            with LOCK:
                state = dict(SESSIONS.get(pieces[1], {'requests': []}))
            body = json.dumps(state).encode()
            self.send_response(200); self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)
            return
        if len(pieces) != 3 or pieces[0] != 'media' or pieces[1] not in ('drop', 'slow', 'ignore', 'change', 'retry-after', 'notification', 'network', 'screen-off'):
            self.send_error(404); return
        mode, session = pieces[1:]
        with LOCK:
            state = SESSIONS.setdefault(session, {'requests': []})
            number = len(state['requests']) + 1
            version = 1 if mode == 'change' and number > 1 else 0
            body = PAYLOADS[version]
            entity_hash = hashlib.sha256(body).hexdigest()
            state.update(sha256=entity_hash, size=len(body))
            state['requests'].append({'range': self.headers.get('Range'), 'ifRange': self.headers.get('If-Range'), 'at': time.monotonic()})
        print(json.dumps({'session': session, 'mode': mode, 'attempt': number, 'range': self.headers.get('Range'), 'ifRange': self.headers.get('If-Range'), 'version': version + 1, 'sha256': entity_hash}), flush=True)
        if mode == 'retry-after' and number == 1:
            self.send_response(503); self.send_header('Retry-After', '40')
            self.send_header('Content-Length', '0'); self.end_headers(); return
        start = 0
        partial = self.headers.get('Range') is not None and mode != 'ignore'
        if partial:
            value = self.headers['Range']
            if not value.startswith('bytes=') or not value.endswith('-'):
                self.send_error(400); return
            try:
                start = int(value[6:-1])
            except ValueError:
                self.send_error(400); return
            if start < 0 or start >= len(body):
                self.send_response(416); self.send_header('Content-Length', '0'); self.end_headers(); return
        self.send_response(206 if partial else 200)
        self.send_header('Content-Type', 'audio/wav')
        self.send_header('ETag', f'"fixture-v{version + 1}"')
        self.send_header('Content-Length', str(len(body) - start))
        if partial:
            self.send_header('Content-Range', f'bytes {start}-{len(body) - 1}/{len(body)}')
        self.end_headers()
        limit = len(body) // 2 if mode == 'drop' and number == 1 else len(body)
        try:
            for offset in range(start, limit, 8192):
                if offset + 8192 >= len(body):
                    with LOCK:
                        state['requests'][number - 1]['lastChunkAt'] = time.monotonic()
                self.wfile.write(body[offset:min(offset + 8192, limit)]); self.wfile.flush()
                if number == 1:
                    time.sleep(0.08 if mode == 'screen-off' else 0.06 if mode in ('notification', 'network') else 0.03)
            if mode == 'drop' and number == 1:
                self.connection.shutdown(socket.SHUT_RDWR); self.connection.close(); self.close_connection = True
        except (BrokenPipeError, ConnectionResetError, ssl.SSLError, OSError):
            self.close_connection = True


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--cert', required=True); parser.add_argument('--key', required=True)
    parser.add_argument('--port', type=int, default=9443)
    args = parser.parse_args()
    server = ThreadingHTTPServer(('0.0.0.0', args.port), Handler)
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); tls.load_cert_chain(args.cert, args.key)
    server.socket = tls.wrap_socket(server.socket, server_side=True)
    server.serve_forever()
