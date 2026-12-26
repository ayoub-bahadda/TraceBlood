"""Pretends to be Anthropic, OpenAI and Mistral: takes a while, counts tokens, and now and then refuses."""
import json
import random
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SPEED = {"claude-sonnet-4-5": 1.6, "claude-haiku-4-5": .5, "gpt-4o-mini": .7, "mistral-large-latest": .9}
WORDS = "the order was sent on monday and will arrive in two days if the weather is kind".split()
began = time.time()


class Provider(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_POST(self):
        ask = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        model, claude = ask["model"], self.path.endswith("/messages")
        # For a minute in every seven, Sonnet is overloaded.
        if model == "claude-sonnet-4-5" and (time.time() - began) % 420 > 360 and random.random() < .6:
            return self.answer(429, {"type": "error", "error": {"type": "rate_limit_error", "message": "This request would exceed your rate limit"}})
        one = f"chatcmpl-{uuid.uuid4().hex}"
        words = int(random.lognormvariate(5.3, .8)) + 1
        read, wrote, text = len(json.dumps(ask["messages"])) // 4, words * 4 // 3, " ".join(random.choices(WORDS, k=words))
        time.sleep(random.lognormvariate(0, .35) * SPEED.get(model, 1) * (.4 + words / 400))
        if claude:
            return self.answer(200, {"id": f"msg_{uuid.uuid4().hex}", "type": "message", "role": "assistant", "model": model, "content": [{"type": "text", "text": text}], "stop_reason": "end_turn", "stop_sequence": None,
                                     "usage": {"input_tokens": read, "output_tokens": wrote}})
        usage = {"prompt_tokens": read, "completion_tokens": wrote, "total_tokens": read + wrote}
        if not ask.get("stream"):
            return self.answer(200, {"id": one, "object": "chat.completion", "created": int(time.time()), "model": model, "usage": usage,
                                     "choices": [{"index": 0, "finish_reason": "stop", "message": {"role": "assistant", "content": text}}]})
        piece = lambda d, end=None, **more: "data: " + json.dumps({"id": one, "object": "chat.completion.chunk", "created": int(time.time()), "model": model, "choices": [{"index": 0, "delta": d, "finish_reason": end}], **more}) + "\n\n"
        body = piece({"role": "assistant", "content": text}) + piece({}, "stop", usage=usage) + "data: [DONE]\n\n"
        self.answer(200, body.encode(), "text/event-stream")

    def answer(self, status, body, kind="application/json"):
        body = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


ThreadingHTTPServer(("127.0.0.1", 4667), Provider).serve_forever()
