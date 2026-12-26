"""People and apps using the pretend models."""
import json
import random
import threading
import time
import urllib.error
import urllib.request

URL = "http://127.0.0.1:4666"
random.seed(4)


def post(path, body, key="sk-local-test"):
    req = urllib.request.Request(URL + path, json.dumps(body).encode(), {"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read()) if not body.get("stream") else r.read()
    except urllib.error.HTTPError as e:
        return {"error": e.code}


for _ in range(120):
    try:
        urllib.request.urlopen(URL + "/health/liveliness", timeout=2)
        break
    except OSError:
        time.sleep(1)
team = {t: post("/team/new", {"team_alias": t})["team_id"] for t in ("marketing", "data", "support")}
#        key              team         budget  people                      models and how often        calls a minute
apps = [("retool-app", "data", 60, ("ayoub", "mehdi"), {"claude-sonnet": 5, "claude-haiku": 1}, 30),
        ("campaign-writer", "marketing", 15, ("lea", "hugo"), {"claude-sonnet": 2, "mistral-large": 3}, 24),
        ("help-desk", "support", 20, ("support-bot",), {"gpt-mini": 6, "claude-haiku": 2}, 60)]
WORDS = "the order was sent on monday and will arrive in two days if the weather is kind".split()


def use(name, group, budget, people, models, rate):
    key = post("/key/generate", {"key_alias": name, "team_id": team[group], "user_id": people[0], "max_budget": budget})["key"]
    while True:
        time.sleep(random.expovariate(rate / 60))
        model = random.choices(list(models), models.values())[0]
        size = int(random.lognormvariate(5.3, .8))
        body = {"model": model, "user": random.choice(people), "messages": [{"role": "user", "content": " ".join(random.choices(WORDS, k=size * 3))}],
                "stream": not model.startswith("claude") and random.random() < .4}
        threading.Thread(target=post, args=("/v1/chat/completions", body, key), daemon=True).start()


for a in apps:
    threading.Thread(target=use, args=a, daemon=True).start()
threading.Event().wait()
