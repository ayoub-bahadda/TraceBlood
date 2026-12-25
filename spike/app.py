from fastapi import FastAPI
import httpx
app = FastAPI()
@app.get("/stock/{sku}")
def stock(sku: str): return {"sku": sku, "left": 3}
@app.get("/checkout")
def checkout():
    r = httpx.get("http://127.0.0.1:9801/stock/a1"); return {"ok": r.json()}
@app.get("/broken")
def broken(): raise RuntimeError("no such cart")
