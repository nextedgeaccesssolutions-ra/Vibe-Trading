"""Local read-only OTCharts proxy for NEAS. Never put OTCHARTS_API_KEY in the browser."""
import json, os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, urlencode
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

BASE = "https://otcharts.com"
KEY = os.environ.get("OTCHARTS_API_KEY", "").strip()

class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        print("NEAS OTC gateway:", fmt % args)
    def _headers(self, code=200, ctype="application/json"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
    def do_OPTIONS(self):
        self._headers(204)
    def do_GET(self):
        if self.headers.get("Host", "").split(":")[0] not in ("127.0.0.1", "localhost"):
            self._headers(403); return
        if self.path == "/health":
            self._headers()
            self.wfile.write(json.dumps({"ok": True, "provider": "OTCharts independent OTC research", "key_configured": bool(KEY)}).encode()); return
        if not KEY:
            self._headers(503); self.wfile.write(b'{"error":"OTCHARTS_API_KEY is not configured in gateway environment"}'); return
        parsed = urlparse(self.path)
        q = parse_qs(parsed.query)
        if parsed.path == "/otc/candles":
            symbol = q.get("symbol", [""])[0]
            tf = q.get("tf", ["60"])[0]
            limit = q.get("limit", ["200"])[0]
            upstream = BASE + "/v1/candles?" + urlencode({"venue":"otc","symbol":symbol,"tf":tf,"limit":limit})
            try:
                req = Request(upstream, headers={"Authorization":"Bearer "+KEY,"Accept":"application/json"})
                with urlopen(req, timeout=20) as response:
                    payload=json.loads(response.read().decode())
                bars=payload.get("candles", payload if isinstance(payload,list) else [])
                # Provider docs state the final returned bar is still forming. Seed only completed bars.
                bars=bars[:-1] if bars else []
                out=[]
                for b in bars:
                    out.append({"time":int(b["time"])-7200,"open":b["open"],"high":b["high"],"low":b["low"],"close":b["close"]})
                self._headers(); self.wfile.write(json.dumps({"candles":out,"source":"INDEPENDENT OTC DATA · NOT BROKER-AUTHORIZED"}).encode())
            except (HTTPError, URLError, ValueError, KeyError, TypeError) as e:
                self._headers(502); self.wfile.write(json.dumps({"error":"OTC provider request failed","detail":str(e)}).encode())
            return
        if parsed.path == "/otc/stream":
            symbol=q.get("symbol",[""])[0]
            upstream=BASE+"/v1/stream?"+urlencode({"venue":"otc","symbol":symbol})
            try:
                req=Request(upstream,headers={"Authorization":"Bearer "+KEY,"Accept":"text/event-stream"})
                upstream_response=urlopen(req,timeout=30)
                self._headers(200,"text/event-stream; charset=utf-8")
                while True:
                    chunk=upstream_response.readline()
                    if not chunk: break
                    if chunk.startswith(b"data:"):
                        try:
                            item=json.loads(chunk[5:].strip())
                            if "time" in item: item["time"]=int(item["time"])-7200
                            chunk=("data: "+json.dumps(item)+"\\n\\n").encode()
                        except Exception: pass
                    self.wfile.write(chunk); self.wfile.flush()
            except (HTTPError, URLError, BrokenPipeError, ConnectionResetError) as e:
                try: self.wfile.write(("event: error\\ndata: "+json.dumps({"error":str(e)})+"\\n\\n").encode())
                except Exception: pass
            return
        self._headers(404); self.wfile.write(b'{"error":"not found"}')

if __name__ == "__main__":
    if not KEY: print("WARNING: OTCHARTS_API_KEY is missing. Configure it in the process environment.")
    print("NEAS OTC gateway listening at http://127.0.0.1:8765")
    ThreadingHTTPServer(("127.0.0.1",8765),Handler).serve_forever()
