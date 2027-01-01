#!/usr/bin/env python3
# Made by Farbod Yekta.
"""Harmonic Cymatics Studio - offline batch DSP companion.

Renders Chladni plate figures to PNG, synthesizes additive harmonic tones and
chord progressions to WAV, and stores presets in SQLite.

Examples:
  python3 python/cymatics_dsp.py plate --m 2 --n 3 --size 1600 --out out/plate_2_3.png
  python3 python/cymatics_dsp.py tone --freq 432 --seconds 6 --out out/drone_432.wav
  python3 python/cymatics_dsp.py progression --scale lydian --degrees 0 1 4 0 --a4 432 --out out/lydian.wav
  python3 python/cymatics_dsp.py presets-init --db out/presets.db
  python3 python/cymatics_dsp.py presets-list --db out/presets.db
"""
from __future__ import annotations

import argparse
import json
import math
import random
import sqlite3
import struct
import sys
import wave
from pathlib import Path

SCALES = {
    "lydian": {"steps": [0, 2, 4, 6, 7, 9, 11], "just": [1, 9 / 8, 5 / 4, 45 / 32, 3 / 2, 5 / 3, 15 / 8]},
    "majorPentatonic": {"steps": [0, 2, 4, 7, 9], "just": [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3]},
    "major": {"steps": [0, 2, 4, 5, 7, 9, 11], "just": [1, 9 / 8, 5 / 4, 4 / 3, 3 / 2, 5 / 3, 15 / 8]},
    "dorian": {"steps": [0, 2, 3, 5, 7, 9, 10], "just": [1, 9 / 8, 6 / 5, 4 / 3, 3 / 2, 5 / 3, 9 / 5]},
}


def chladni(x: float, y: float, m: int, n: int) -> float:
    return (math.cos(n * math.pi * x) * math.cos(m * math.pi * y)
            - math.cos(m * math.pi * x) * math.cos(n * math.pi * y))


def chladni_gradient(x: float, y: float, m: int, n: int) -> tuple[float, float]:
    p = math.pi
    dx = -n * p * math.sin(n * p * x) * math.cos(m * p * y) + m * p * math.sin(m * p * x) * math.cos(n * p * y)
    dy = -m * p * math.cos(n * p * x) * math.sin(m * p * y) + n * p * math.cos(m * p * x) * math.sin(n * p * y)
    return dx, dy


def modal_frequency(m: int, n: int, ref_hz: float = 110.0) -> float:
    return ref_hz * (m * m + n * n) / 5.0


def settle_grains(m: int, n: int, count: int = 60000, steps: int = 240, seed: int = 7) -> list[tuple[float, float]]:
    rng = random.Random(seed)
    pts = [(rng.uniform(-1, 1), rng.uniform(-1, 1)) for _ in range(count)]
    for _ in range(steps):
        nxt = []
        for x, y in pts:
            for _k in range(2):
                p = chladni(x, y, m, n)
                a = abs(p)
                gx, gy = chladni_gradient(x, y, m, n)
                gl = math.hypot(gx, gy) + 1e-9
                sgn = 1.0 if p >= 0 else -1.0
                step = 0.008 * min(1.0, a * 6) * min(1.0, a * 3)
                x -= gx / gl * sgn * step
                y -= gy / gl * sgn * step
                j = min(1.0, a * 1.6) * 0.004
                x += rng.uniform(-0.5, 0.5) * j
                y += rng.uniform(-0.5, 0.5) * j
            nxt.append((x, y))
        pts = nxt
    return pts


def render_plate(m: int, n: int, out: Path, size: int = 1600, seed: int = 7) -> Path:
    from PIL import Image, ImageDraw, ImageFont
    img = Image.new("RGB", (size, size), (15, 13, 10))
    d = ImageDraw.Draw(img)
    inset = int(size * 0.06)
    d.rectangle([inset, inset, size - inset, size - inset], fill=(21, 19, 15))
    span = size - 2 * inset
    for x, y in settle_grains(m, n, seed=seed):
        X = inset + (x + 1) / 2 * span
        Y = inset + (y + 1) / 2 * span
        d.point((X, Y), fill=(236, 194, 100))
    d.rectangle([inset // 2, inset // 2, size - inset // 2, size - inset // 2], outline=(201, 162, 74), width=max(2, size // 240))
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/sand-box/google/Cormorant Garamond/CormorantGaramond-SemiBold.ttf", max(10, size // 70))
    except Exception:
        font = ImageFont.load_default()
    label = f"Chladni Mode ({m}, {n})  -  {modal_frequency(m, n):.1f} Hz  -  ClayFolks"
    d.text((size / 2, size - inset * 0.75), label, fill=(241, 210, 138), font=font, anchor="mm")
    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out)
    return out


def midi_to_freq(midi: int, a4: float = 440.0, tuning: str = "equal", tonic_pc: int = 0, scale: str = "lydian") -> float:
    if tuning == "equal":
        return a4 * 2 ** ((midi - 69) / 12)
    tonic_midi = 60 + tonic_pc
    d = SCALES[scale]
    rel = midi - tonic_midi
    octave, pc = divmod(rel, 12)
    if pc in d["steps"]:
        ratio = d["just"][d["steps"].index(pc)]
    else:
        lower = max(i for i, s in enumerate(d["steps"]) if s < pc)
        ratio = d["just"][lower] * 2 ** ((pc - d["steps"][lower]) / 12)
    return a4 * 2 ** ((tonic_midi - 69) / 12) * ratio * 2 ** octave


def diatonic_chord(degree: int, tonic_midi: int, scale: str) -> list[int]:
    steps = SCALES[scale]["steps"]
    L = len(steps)
    at = lambda k: tonic_midi + 12 * (k // L) + steps[k % L]
    return [at(degree), at(degree + 2), at(degree + 4)]


def synth(freqs: list[float], seconds: float, sr: int = 44100, partials: list[float] | None = None, gain: float = 0.5) -> list[float]:
    partials = partials or [1, 0.45, 0.28, 0.16, 0.1, 0.06, 0.04, 0.02]
    n = max(1, int(seconds * sr))
    attack = min(n // 4, int(0.04 * sr))
    release = min(n // 3, int(0.25 * sr))
    norm = sum(abs(p) for p in partials) or 1.0
    out = []
    for i in range(n):
        t = i / sr
        s = 0.0
        for f in freqs:
            for h, amp in enumerate(partials):
                pf = f * (h + 1)
                if pf < sr / 2:
                    s += amp * math.sin(2 * math.pi * pf * t)
        env = 1.0
        if i < attack:
            env = i / max(1, attack)
        if i > n - release:
            env = min(env, (n - i) / max(1, release))
        out.append(s / norm / max(1, len(freqs)) * gain * env * math.sqrt(len(freqs)))
    return out


def write_wav(path: Path, samples: list[float], sr: int = 44100) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1.0, min(1.0, s)) * 32767)) for s in samples))
    return path


SCHEMA = Path(__file__).resolve().parent.parent / "sql" / "presets_schema.sql"


def presets_init(db: Path) -> None:
    db.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(db)
    con.executescript(SCHEMA.read_text())
    con.commit()
    con.close()


def preset_add(db: Path, preset: dict) -> None:
    con = sqlite3.connect(db)
    con.execute(
        "INSERT OR REPLACE INTO presets (name, mode_m, mode_n, visual_mode, a4_hz, temperament, scale, tonic_pc, tempo_bpm, overtones_json)"
        " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (preset["name"], preset["m"], preset["n"], preset.get("visual", "gold"), preset.get("a4", 440),
         preset.get("tuning", "equal"), preset.get("scale", "lydian"), preset.get("tonic", 0),
         preset.get("bpm", 60), json.dumps(preset.get("overtones", [1, 0.45, 0.28, 0.16, 0.1, 0.06, 0.04, 0.02]))),
    )
    con.commit()
    con.close()


def presets_list(db: Path) -> list[dict]:
    con = sqlite3.connect(db)
    con.row_factory = sqlite3.Row
    rows = [dict(r) for r in con.execute("SELECT * FROM v_preset_library ORDER BY name")]
    con.close()
    return rows


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Harmonic Cymatics Studio offline DSP companion")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("plate"); p.add_argument("--m", type=int, required=True); p.add_argument("--n", type=int, required=True)
    p.add_argument("--size", type=int, default=1600); p.add_argument("--seed", type=int, default=7); p.add_argument("--out", type=Path, required=True)
    t = sub.add_parser("tone"); t.add_argument("--freq", type=float, required=True); t.add_argument("--seconds", type=float, default=5)
    t.add_argument("--out", type=Path, required=True)
    g = sub.add_parser("progression"); g.add_argument("--scale", choices=sorted(SCALES), default="lydian")
    g.add_argument("--degrees", type=int, nargs="+", default=[0, 1, 4, 0]); g.add_argument("--a4", type=float, default=440)
    g.add_argument("--tuning", choices=["equal", "just"], default="equal"); g.add_argument("--tonic", type=int, default=0)
    g.add_argument("--beat", type=float, default=2.0); g.add_argument("--out", type=Path, required=True)
    for name in ("presets-init", "presets-list"):
        s = sub.add_parser(name); s.add_argument("--db", type=Path, required=True)
    a = sub.add_parser("preset-add"); a.add_argument("--db", type=Path, required=True); a.add_argument("--json", required=True)
    args = ap.parse_args(argv)

    if args.cmd == "plate":
        if args.m == args.n:
            ap.error("m and n must differ (equal indices cancel to a blank plate)")
        print(render_plate(args.m, args.n, args.out, args.size, args.seed))
    elif args.cmd == "tone":
        print(write_wav(args.out, synth([args.freq], args.seconds)))
    elif args.cmd == "progression":
        samples: list[float] = []
        for deg in args.degrees:
            notes = diatonic_chord(deg, 48 + args.tonic, args.scale)
            freqs = [midi_to_freq(x, args.a4, args.tuning, args.tonic, args.scale) for x in notes]
            samples.extend(synth(freqs, args.beat))
        print(write_wav(args.out, samples))
    elif args.cmd == "presets-init":
        presets_init(args.db); print(args.db)
    elif args.cmd == "preset-add":
        preset_add(args.db, json.loads(args.json)); print("saved")
    elif args.cmd == "presets-list":
        print(json.dumps(presets_list(args.db), indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
