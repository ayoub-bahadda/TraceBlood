"""A small web app to try TraceBlood with. Needs `pip install fastapi uvicorn httpx`.

    traceblood run --name my-app -- python app.py

Then open http://127.0.0.1:9801/checkout and http://127.0.0.1:9801/broken. Nothing here knows about TraceBlood.
"""
import httpx
import uvicorn
from fastapi import FastAPI

app = FastAPI()


@app.get("/stock/{sku}")
def stock(sku: str):
    return {"sku": sku, "left": 3}


@app.get("/checkout")
def checkout():
    return {"ok": httpx.get("http://127.0.0.1:9801/stock/a1").json()}


@app.get("/broken")
def broken():
    raise RuntimeError("no such cart")


if __name__ == "__main__":
    uvicorn.run(app, port=9801, log_level="warning")
