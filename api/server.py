#!/usr/bin/env python3
# Made by Farbod Yekta.
"""Local REST API for preset storage and rendering."""
from __future__ import annotations
import argparse, base64, json, sys, tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "python"))
import cymatics_dsp as dsp

def validate(p):
    if not isinstance(p, dict):
        raise ValueError("Expected a JSON object")
    def integer(k, lo, hi):
        v = p.get(k)
        if isinstance(v, bool) or not isinstance(v, int) or not lo <= v <= hi:
            raise ValueError(f"{k} must be an integer from {lo} to {hi}")
    m, n = p.get("m"), p.get("n")
    integer("m", 1, 12); integer("n", 1, 12)
    if m == n: raise ValueError("m and n must differ")
    if not isinstance(p.get("name"), str) or not 1 <= len(p["name"]) <= 60:
        raise ValueError("name must contain 1 to 60 characters")
    for k, allowed, default in [
        ("visual", ("gold", "ink", "spectrum"), "gold"),
        ("a4", (432, 440), 440),
        ("tuning", ("equal", "just"), "equal"),
        ("scale", tuple(dsp.SCALES), "lydian")]:
        if p.get(k, default) not in allowed: raise ValueError(f"invalid {k}")
    if "tonic" in p: integer("tonic", 0, 11)
    bpm = p.get("bpm", 60)
    if isinstance(bpm, bool) or not isinstance(bpm, (int, float)) or not 30 <= bpm <= 120:
        raise ValueError("bpm must be 30 to 120")
    ot = p.get("overtones", [1, .45, .28, .16, .1, .06, .04, .02])
    if not isinstance(ot, list) or len(ot) != 8 or any(isinstance(x, bool) or not isinstance(x, (int, float)) or not 0 <= x <= 1 for x in ot):
        raise ValueError("overtones must be eight numbers from 0 to 1")
    return p

class Handler(BaseHTTPRequestHandler):
    db = Path("presets.db")
    def reply(self, status, obj):
        body = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def do_GET(self):
        if self.path == "/api/health": self.reply(200, {"status": "ok"})
        elif self.path == "/api/presets": self.reply(200, {"presets": dsp.presets_list(self.db)})
        else: self.reply(404, {"error": "not found"})
    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 65536: raise ValueError("invalid request size")
            p = validate(json.loads(self.rfile.read(length)))
            if self.path == "/api/presets":
                dsp.preset_add(self.db, p)
                self.reply(201, {"saved": p["name"]})
            elif self.path == "/api/render":
                with tempfile.TemporaryDirectory() as td:
                    png, wav = Path(td)/"plate.png", Path(td)/"tone.wav"
                    dsp.render_plate(p["m"], p["n"], png, size=800)
                    freq = dsp.modal_frequency(p["m"], p["n"], p.get("a4", 440)/4)
                    dsp.write_wav(wav, dsp.synth([freq], 1.0, partials=p.get("overtones")))
                    self.reply(200, {"frequencyHz": freq, "pngBase64": base64.b64encode(png.read_bytes()).decode(), "wavBase64": base64.b64encode(wav.read_bytes()).decode()})
            else: self.reply(404, {"error": "not found"})
        except (ValueError, TypeError, KeyError) as e:
            self.reply(400, {"error": str(e)})
    def log_message(self, *args): pass

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8787)
    ap.add_argument("--db", type=Path, default=Path("presets.db"))
    a = ap.parse_args()
    dsp.presets_init(a.db)
    Handler.db = a.db
    ThreadingHTTPServer(("127.0.0.1", a.port), Handler).serve_forever()

if __name__ == "__main__":
    main()
