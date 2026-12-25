"""Kills the server at random moments while spans pour in, then checks its promise: whatever it
acknowledged is there, once.

    python3 lab/crash.py [rounds]

Needs no packages. Uses its own port and data folder.
"""
import gzip
import json
import os
import random
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

ROUNDS = int(sys.argv[1]) if len(sys.argv) > 1 else 30
BIN = os.path.join(os.path.dirname(__file__), "..", "build", "traceblood")
PORT = 4555
URL = f"http://127.0.0.1:{PORT}"


# Just enough protobuf to write an OTLP request.
def varint(n):
    out = b""
    while n > 127:
        out += bytes([n & 127 | 128])
        n >>= 7
    return out + bytes([n])


def field(n, body):
    return varint(n << 3 | 2) + varint(len(body)) + body


def attr(k, v):
    return field(1, k.encode()) + field(2, field(1, v.encode()))


def otlp(service, spans):
    body = b"".join(
        field(2, field(1, trace) + field(2, span) + (field(4, parent) if parent else b"") + field(5, b"step") + varint(6 << 3) + varint(2)
              + varint(7 << 3 | 1) + struct.pack("<Q", start) + varint(8 << 3 | 1) + struct.pack("<Q", start + 5_000_000))
        for trace, span, parent, start in spans)
    return field(1, field(1, field(1, attr("service.name", service))) + field(2, body))


def start(data):
    p = subprocess.Popen([BIN, "serve", "--port", str(PORT), "--data", data], stderr=subprocess.PIPE)
    for _ in range(200):
        try:
            urllib.request.urlopen(URL + "/api/state", timeout=1).read()
            return p
        except OSError:
            if p.poll() is not None:
                sys.exit("the server did not start: " + p.stderr.read().decode())
            time.sleep(0.02)
    sys.exit("the server did not answer")


def send(body):
    req = urllib.request.Request(URL + "/v1/traces", gzip.compress(body, 1), {"Content-Type": "application/x-protobuf", "Content-Encoding": "gzip"})
    try:
        return urllib.request.urlopen(req, timeout=5).status == 200
    except (OSError, urllib.error.HTTPError, ConnectionError):
        return False
    except Exception:  # a reply cut off in the middle
        return False


acked, unsure, resent, lock, stop = {}, {}, 0, threading.Lock(), threading.Event()


def sender():
    global resent
    while not stop.is_set():
        trace = random.randbytes(16)
        spans, parent = [], b""
        for _ in range(random.randint(1, 12)):
            span = random.randbytes(8)
            spans.append((trace, span, parent, time.time_ns()))
            parent = span
        body, tries = otlp("crash", spans), 0
        while not stop.is_set():
            if send(body):
                with lock:
                    acked[trace.hex()] = {s[1].hex() for s in spans}
                    resent += tries > 0
                    unsure.pop(trace.hex(), None)
                break
            with lock:
                unsure[trace.hex()] = {s[1].hex() for s in spans}
            tries += 1
            time.sleep(0.05)


data = tempfile.mkdtemp(prefix="traceblood-crash-")
server = start(data)
threads = [threading.Thread(target=sender, daemon=True) for _ in range(8)]
[t.start() for t in threads]
for n in range(ROUNDS):
    time.sleep(random.uniform(0.05, 1.5))
    server.kill()
    server.wait()
    server = start(data)
time.sleep(1)
stop.set()
[t.join() for t in threads]
# Once more, so what is read comes from disk.
server.kill()
server.wait()
server = start(data)
time.sleep(4)
lost = doubled = half = 0
for trace, spans in acked.items():
    try:
        got = [s["id"] for s in json.load(urllib.request.urlopen(f"{URL}/api/traces/{trace}"))["steps"]]
    except urllib.error.HTTPError:
        got = []
    lost += len(spans - set(got))
    doubled += len(got) - len(set(got))
for trace, spans in unsure.items():
    try:
        got = {s["id"] for s in json.load(urllib.request.urlopen(f"{URL}/api/traces/{trace}"))["steps"]}
        half += got != spans
    except urllib.error.HTTPError:
        pass
waiting = json.load(urllib.request.urlopen(URL + "/api/state"))["waiting"]
server.terminate()
code = server.wait()
shutil.rmtree(data)
print(f"killed {ROUNDS + 1} times. {len(acked)} traces with {sum(map(len, acked.values()))} spans acknowledged, {resent} sent again after a kill")
print(f"lost {lost}, doubled {doubled}, half-written batches {half}, still waiting to be summed up {waiting}, exit status when asked to stop {code}")
sys.exit(1 if lost or doubled or half else 0)
