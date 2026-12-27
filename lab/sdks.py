"""Calls a pretend OpenAI and a pretend Anthropic with their real libraries, and checks what TraceBlood got.

The tracers for these libraries are young and have stopped working without a word before. With TraceBlood running:

    uv run --python 3.12 --with openai --with anthropic build/traceblood run --name sdks -- python lab/sdks.py
"""
import json, os, sys, threading, time, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class H(BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if body["model"] == "broken": return self.out(429, {"error": {"message": "slow down", "type": "rate_limit_error"}, "type": "error"})
        if "messages" in self.path and "chat" not in self.path:
            return self.out(200, {"id": "msg_1", "type": "message", "role": "assistant", "model": body["model"], "content": [{"type": "text", "text": "SECRET-ANSWER"}], "stop_reason": "end_turn", "stop_sequence": None, "usage": {"input_tokens": 120, "output_tokens": 34}})
        if "responses" in self.path:
            return self.out(200, {"id": "resp_1", "object": "response", "created_at": 1, "model": body["model"], "status": "completed", "output": [{"type": "message", "id": "m", "role": "assistant", "status": "completed", "content": [{"type": "output_text", "text": "SECRET-ANSWER", "annotations": []}]}], "parallel_tool_calls": True, "tool_choice": "auto", "tools": [], "usage": {"input_tokens": 56, "output_tokens": 78, "total_tokens": 134, "input_tokens_details": {"cached_tokens": 0}, "output_tokens_details": {"reasoning_tokens": 0}}})
        self.out(200, {"id": "c1", "object": "chat.completion", "created": 1, "model": body["model"], "choices": [{"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": "SECRET-ANSWER"}}], "usage": {"prompt_tokens": 12, "completion_tokens": 7, "total_tokens": 19}})

    def out(self, c, o):
        b = json.dumps(o).encode(); self.send_response(c); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

    def log_message(self, *a): pass


s = ThreadingHTTPServer(("127.0.0.1", 4555), H); threading.Thread(target=s.serve_forever, daemon=True).start()
from anthropic import Anthropic
from openai import OpenAI
ask = [{"role": "user", "content": "SECRET-QUESTION"}]
o = OpenAI(base_url="http://127.0.0.1:4555/v1", api_key="sk-x", max_retries=0); a = Anthropic(base_url="http://127.0.0.1:4555", api_key="sk-x", max_retries=0)


def go(f, fails=False):
    try: f(); assert not fails
    except AssertionError: raise
    except Exception as e:
        if not fails: raise
        assert "slow down" in str(e), e


went = int(time.time() * 1000)
go(lambda: o.chat.completions.create(model="chat", messages=ask))
go(lambda: o.responses.create(model="responses", input="SECRET-QUESTION"))
go(lambda: o.chat.completions.create(model="broken", messages=ask), fails=True)
go(lambda: a.messages.create(model="messages", max_tokens=99, messages=ask))
go(lambda: a.messages.create(model="broken", max_tokens=99, messages=ask), fails=True)

want = [("anthropic", "broken", 0, 0, True), ("anthropic", "messages", 120, 34, False), ("openai", "broken", 0, 0, True), ("openai", "chat", 12, 7, False), ("openai", "responses", 56, 78, False)]
at = os.environ.get("OTEL_EXPORTER_OTLP_ENDPOINT", "http://127.0.0.1:4318")
for _ in range(20):
    time.sleep(1)
    text = urllib.request.urlopen(f"{at}/api/records?source=calls&from={went}&to={int(time.time() * 1000) + 1000}").read().decode()
    got = sorted((r["provider"], r["model"], r["input"], r["output"], r["failed"]) for r in json.loads(text) if r["service"] == os.environ.get("OTEL_SERVICE_NAME"))
    if got == want: break
print("\n".join(map(str, got)))
assert "SECRET-" not in text, "text of a question or an answer was stored"
sys.exit("FAILED: these are missing, wrong or doubled" if got != want else print("ok"))
