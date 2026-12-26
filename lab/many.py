"""Stores 200,000 AI calls and times what a dashboard asks. Uses its own port and data folder."""
import json
import os
import random
import shutil
import subprocess
import tempfile
import time
import urllib.request

BIN = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "build", "traceblood")
URL = "http://127.0.0.1:4555"
data = tempfile.mkdtemp(prefix="traceblood-many-")


def start():
    p, began = subprocess.Popen([BIN, "serve", "--port", "4555", "--data", data], stderr=subprocess.DEVNULL), time.time()
    while True:
        try:
            urllib.request.urlopen(URL + "/api/sources", timeout=5).read()
            return p, time.time() - began
        except OSError:
            time.sleep(.02)


server, _ = start()
now, began = time.time_ns(), time.time()
for b in range(200):
    rows = [{"trace": "x", "id": f"{b}-{i}", "at": now - random.randrange(7 * 86400 * 10**9), "took": random.randrange(5 * 10**9), "failed": random.random() < .02, "error": "429", "service": "litellm", "name": "chat",
             "model": f"model-{random.randrange(12)}", "provider": "p", "user": f"user-{random.randrange(300)}", "team": f"t{random.randrange(8)}", "key": "k", "input": 500, "output": 200, "cost": random.randrange(10**7), "priced": True}
            for i in range(1000)]
    urllib.request.urlopen(urllib.request.Request(URL + "/api/calls", json.dumps(rows).encode(), {"Content-Type": "application/json"})).read()
print(f"stored 200,000 calls in {time.time() - began:.1f} s")
ms = now // 10**6
for measure, by in (("cost", "model"), ("p95", "model"), ("cost", "user"), ("tokens", "team")):
    began = time.time()
    a = json.load(urllib.request.urlopen(f"{URL}/api/query?source=calls&measure={measure}&by={by}&from={ms - 7 * 86400000}&to={ms}&step=10800000"))
    print(f"{measure} by {by} over {a['count']} calls: {(time.time() - began) * 1000:.0f} ms")
print("memory", int(subprocess.run(["ps", "-o", "rss=", "-p", str(server.pid)], capture_output=True, text=True).stdout) // 1024, "MB")
server.terminate()
server.wait()
server, took = start()
print(f"started again in {took:.1f} s")
server.terminate()
server.wait()
shutil.rmtree(data)
