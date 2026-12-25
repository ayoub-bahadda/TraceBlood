"""Switches the shop's faults on one by one and checks what TraceBlood says. Run lab/shop/shop.sh first.

    python3 lab/score.py [fault ...]
"""
import json
import os
import sys
import time
import urllib.request

URL = os.environ.get("TRACEBLOOD_URL", "http://127.0.0.1:4318")
FAULTS = os.environ.get("SHOP_FAULTS", "/tmp/shop-faults")
# What a person who knows the shop would answer. None: nobody should be woken.
RIGHT = {
    "slow-database": "sqlite",
    "slow-code": "checkout",
    "loop": "checkout",
    "rate-limit": "model",
    "bad-deploy": "payments",
    "crash": "stock",
    "busy": None,
}
WAIT, QUIET = 45, 40


def state():
    return json.load(urllib.request.urlopen(URL + "/api/state", timeout=10))


def until(seconds, ready):
    end = time.time() + seconds
    while time.time() < end:
        got = ready(state())
        if got:
            return got
        time.sleep(1)


right = 0
names = sys.argv[1:] or list(RIGHT)
if not until(180, lambda s: s["before"] >= 100 and not s["open"]):
    sys.exit("the shop isn't running, or it is unwell already")
for name in names:
    began = time.time()
    open(os.path.join(FAULTS, name), "w").close()
    if RIGHT[name] is None:
        case = until(WAIT, lambda s: s["open"])
        ok, took = case is None, WAIT
    else:
        # The first answer counts, as it would for whoever is woken by it.
        case = until(WAIT, lambda s: s["open"])
        ok, took = bool(case) and case["finding"]["cause"] == RIGHT[name], time.time() - began
    f = case["finding"] if case else {}
    right += ok
    # And it has to stay right for as long as the trouble lasts.
    later, changed = f, set()
    for _ in range(15 if case else 0):
        time.sleep(1)
        later = (state()["open"] or {}).get("finding", later)
        if later["cause"] != RIGHT[name]:
            changed.add(later["cause"] or "nothing")
    if ok and changed:
        ok, right = False, right - 1
    print(f"{'RIGHT' if ok else 'WRONG'}  {name:14} after {took:4.0f} s  said: {f.get('cause') or 'nothing'} ({f.get('sure', '-')})  {f.get('title', '')}", flush=True)
    if changed:
        print("         ! at times it said:", ", ".join(sorted(changed)))
    for line in later.get("why", []):
        print("         +", line)
    for line in later.get("out", []):
        print("         -", line)
    os.remove(os.path.join(FAULTS, name))
    if not until(90, lambda s: not s["open"]):
        print("         ! it did not close again")
    time.sleep(QUIET if name != names[-1] else 0)
print(f"{right} of {len(names)} right")
