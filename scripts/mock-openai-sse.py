#!/usr/bin/env python3
"""Loopback OpenAI-compatible mock SSE provider for live agent-turn
verification (no credentials, no network beyond loopback).

Round 1 (no tool result in history): streams a short text delta,
then a `read_file` tool call for `marker.txt` (fragmented
arguments, as real providers send).
Round 2 (tool result present): streams a reply quoting the tool
result, proving the turn loop fed the tool output back.

Usage: python3 scripts/mock-openai-sse.py [port]   # default 8902
Then:  REDCHATS_AGENT_API_KEY=mock REDCHATS_AGENT_BASE_URL=http://127.0.0.1:8902/v1 npm run tauri dev
"""
import json
import sys
import time
from http.server import BaseHTTPRequestHandler, HTTPServer


def sse_chunk(delta, finish=None):
    body = {
        "id": "chatcmpl-mock",
        "object": "chat.completion.chunk",
        "created": 0,
        "model": "mock",
        "choices": [{"index": 0, "delta": delta, "finish_reason": finish}],
    }
    return f"data: {json.dumps(body)}\n\n".encode()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):  # keep stdout for request logs
        sys.stdout.write("[mock] " + (fmt % args) + "\n")
        sys.stdout.flush()

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        try:
            req = json.loads(raw)
        except Exception:
            req = {}
        auth = self.headers.get("Authorization") or ""
        messages = req.get("messages") or []
        roles = [m.get("role") for m in messages]
        print(f"[mock] POST {self.path} auth={'yes' if auth else 'no'} "
              f"stream={req.get('stream')} roles={roles}", flush=True)
        # Round 2 only when the LAST message is a tool result
        # (older tool messages in history must not short-circuit).
        tool_msgs = [m for m in messages if m.get("role") == "tool"]
        last_is_tool = bool(messages) and messages[-1].get("role") == "tool"
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        if not req.get("stream"):
            content = "mock non-stream reply"
            body = json.dumps({
                "id": "chatcmpl-mock", "object": "chat.completion",
                "created": 0, "model": req.get("model", "mock"),
                "choices": [{"index": 0, "message": {"role": "assistant", "content": content}, "finish_reason": "stop"}],
            }).encode()
        elif last_is_tool:
            result = str(tool_msgs[-1].get("content") or "").strip()
            chunks = [
                sse_chunk({"content": "The file says: "}),
                sse_chunk({"content": result}),
                sse_chunk({"content": "."}),
                sse_chunk({}, "stop"),
                b"data: [DONE]\n\n",
            ]
            body = None
            for c in chunks:
                self.wfile.write(c)
                self.wfile.flush()
                time.sleep(0.15)
            return
        elif any("delegate" in str(m.get("content") or "") for m in messages if m.get("role") == "user"):
            # Sub-agent exercise: delegate to a `task` child whose
            # own prompt then reads the marker file via read_file.
            chunks = [
                sse_chunk({"role": "assistant", "content": "Delegating that to a sub-agent. "}),
                sse_chunk({"tool_calls": [{"index": 0, "id": "call_1", "type": "function",
                                            "function": {"name": "task", "arguments": ""}}]}),
                sse_chunk({"tool_calls": [{"index": 0, "function": {"arguments": "{\"prompt\": \"Read marker.txt and tell me what it says\", \"description\": \"marker reader\"}"}}]}),
                sse_chunk({}, "tool_calls"),
                b"data: [DONE]\n\n",
            ]
            body = None
            for c in chunks:
                self.wfile.write(c)
                self.wfile.flush()
                time.sleep(0.15)
            return
        else:
            chunks = [
                sse_chunk({"role": "assistant", "content": "I will read the file. "}),
                sse_chunk({"tool_calls": [{"index": 0, "id": "call_1", "type": "function",
                                            "function": {"name": "read_file", "arguments": ""}}]}),
                sse_chunk({"tool_calls": [{"index": 0, "function": {"arguments": "{\"path\": \"marker.txt\"}"}}]}),
                sse_chunk({}, "tool_calls"),
                b"data: [DONE]\n\n",
            ]
            body = None
            for c in chunks:
                self.wfile.write(c)
                self.wfile.flush()
                time.sleep(0.15)
            return
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8902
    print(f"[mock] listening on 127.0.0.1:{port}", flush=True)
    HTTPServer(("127.0.0.1", port), Handler).serve_forever()
