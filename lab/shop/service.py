"""The demo shop: one file that plays any of its services. Nothing in it knows about tracing.

    python service.py web|checkout|stock|payments|assistant|model PORT

A fault is a file in $SHOP_FAULTS, so it can be switched on and off while everything runs.
"""
import os
import random
import sqlite3
import sys
import time

import httpx
import uvicorn
from fastapi import FastAPI, HTTPException

ROLE, PORT = sys.argv[1], int(sys.argv[2])
FAULTS = os.environ.get("SHOP_FAULTS", "/tmp/shop-faults")
PORTS = {name: int(os.environ.get("SHOP_BASE", "9100")) + i for i, name in enumerate(["web", "checkout", "stock", "payments", "assistant", "model"])}
app = FastAPI()
http = httpx.Client(timeout=5)


def fault(name):
    return os.path.exists(os.path.join(FAULTS, name))


def call(service, path):
    r = http.get(f"http://127.0.0.1:{PORTS[service]}{path}")
    if r.status_code >= 500:
        raise HTTPException(502, f"{service} failed")
    return r


def work(ms):
    time.sleep(ms * random.uniform(0.8, 1.2) / 1000)


def query(sql, *args):
    """A real database, made slow on purpose when asked."""
    db = sqlite3.connect(f"/tmp/shop-{PORTS['web']}.db", timeout=5)
    db.create_function("wait", 1, lambda ms: time.sleep(ms / 1000) or 0)
    db.execute("create table if not exists stock (sku text primary key, left_ int)")
    rows = db.cursor().execute(sql.replace("{wait}", f"wait({700 if fault('slow-database') else 3})"), args).fetchall()
    db.close()
    return rows


if ROLE == "web":

    @app.get("/checkout")
    def checkout():
        work(3)
        return call("checkout", "/orders").json()

    @app.get("/help")
    def ask():
        return call("assistant", "/ask").json()

elif ROLE == "checkout":

    @app.get("/orders")
    def orders():
        work(600 if fault("slow-code") else 6)
        for _ in range(15 if fault("loop") else 1):
            call("stock", "/stock/a1")
        return call("payments", "/charge").json()

elif ROLE == "stock":

    @app.get("/stock/{sku}")
    def stock(sku: str):
        query("select left_, {wait} from (select 3 as left_) where ? is not null", sku)
        return {"sku": sku, "left": 3}

elif ROLE == "payments":

    @app.get("/charge")
    def charge():
        work(15)
        if os.environ.get("SHOP_VERSION") == "2.3.1" and random.random() < 0.5:
            return {"paid": {"amount": 12}["currency"]}
        query("select 1, {wait} where ? is not null", "charge")
        return {"paid": True}

elif ROLE == "assistant":

    @app.get("/ask")
    def answer():
        for attempt in range(4):
            r = http.get(f"http://127.0.0.1:{PORTS['model']}/v1/chat")
            if r.status_code != 429:
                return r.json()
        raise HTTPException(502, "the model refused four times")

elif ROLE == "model":

    @app.get("/v1/chat")
    def chat():
        if fault("rate-limit") and random.random() < 0.85:
            raise HTTPException(429, "too many requests")
        work(120)
        return {"answer": "your order is on its way"}


uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="error")
