"""Sends traces at a steady rate and reports how the server copes.

    python3 lab/load.py [spans per second] [seconds]
"""
import concurrent.futures as cf
import json
import shutil
import subprocess
import sys
import tempfile
import time
import random
import urllib.request

RATE, SECS = (int(a) for a in (sys.argv[1:] + ["1000", "60"][len(sys.argv) - 1:]))
sys.argv = sys.argv[:1]

src = open(__file__.rsplit("/", 1)[0] + "/crash.py").read().split("acked, unsure")[0]
lab = {"__file__": __file__, "__name__": "lab"}
exec(src, lab)  # the OTLP writer and server start of crash.py, without its test

data = tempfile.mkdtemp(prefix="traceblood-load-")
server = lab["start"](data)
took, bad = [], 0


def batch(_):
    spans = []
    for _ in range(10):  # ten traces of ten spans
        trace, parent = random.randbytes(16), b""
        for _ in range(10):
            span = random.randbytes(8)
            spans.append((trace, span, parent, time.time_ns()))
            parent = span
    body, began = lab["otlp"]("load", spans), time.perf_counter()
    ok = lab["send"](body)
    return ok, time.perf_counter() - began


def usage():
    rss, cpu = subprocess.run(["ps", "-o", "rss=,time=", "-p", str(server.pid)], capture_output=True, text=True).stdout.split()
    return int(rss) // 1024, cpu


pages, began = [], time.perf_counter()
with cf.ThreadPoolExecutor(32) as pool:
    jobs = []
    for i in range(RATE * SECS // 100):
        time.sleep(max(0, began + i * 100 / RATE - time.perf_counter()))
        jobs.append(pool.submit(batch, i))
        if i % (RATE // 100 * 5) == 0:
            t = time.perf_counter()
            urllib.request.urlopen(lab["URL"] + "/api/state").read()
            pages.append(time.perf_counter() - t)
    results = [j.result() for j in jobs]
wall = time.perf_counter() - began
took = sorted(t for ok, t in results if ok)
rss, cpu = usage()
waiting = json.load(urllib.request.urlopen(lab["URL"] + "/api/state"))["waiting"]
size = sum(int(l.split()[0]) for l in subprocess.run(["du", "-sk", data], capture_output=True, text=True).stdout.splitlines()) // 1024
server.terminate()
server.wait()
shutil.rmtree(data)
print(f"{len(took) * 100} of {len(results) * 100} spans accepted in {wall:.0f} s: {len(took) * 100 / wall:.0f} a second")
if took:
    print(f"acknowledged in {took[len(took) // 2] * 1000:.0f} ms, 99% under {took[len(took) * 99 // 100] * 1000:.0f} ms")
print(f"front page data: at most {max(pages) * 1000:.0f} ms. memory {rss} MB, processor time {cpu}, on disk {size} MB, still waiting {waiting}")
