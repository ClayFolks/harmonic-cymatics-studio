# Harmonic Cymatics Studio

Watch sound become geometry. Harmonic Cymatics Studio is a real-time Chladni plate visualizer and polyphonic harmonic synthesizer for musicians, composers, educators and sound designers.

**Browser app:** https://clayfolks.github.io/harmonic-cymatics-studio/

**Pro:** $4.99 one-time, lifetime license.

## Languages and tech stack

| Component | Languages & Technologies |
| --- | --- |
| Browser studio (PWA) | TypeScript, HTML5 Canvas, Web Audio API, CSS3, JavaScript |
| Offline batch synthesis | Python 3, Pillow (`python/cymatics_dsp.py`) |
| Preset storage | SQL / SQLite (`sql/presets_schema.sql`), JSON |
| REST API | Python 3 standard-library HTTP server, OpenAPI 3.0 / JSON (`api/`) |

## Features

Free preview: eight plate modes, three visual styles, polyphonic keyboard, Lydian and other scales, 432/440 Hz tuning, drone, breathing pacer and a one-bar chord progression.

### Pro

- **Custom Mode Lab:** Set any combination of plate modes from 1 to 12 and adjust all eight harmonic partials.
- **Multi-Bar Sequencer:** Compose chord progressions of up to eight bars.
- **Audio and Image Export:** Download the progression as a 44.1 kHz WAV file or export a 2400 × 2400 pixel cymatics plate as PNG.
- **Preset Library:** Save, load, import and export named studio presets as JSON.

## Activation

Click **Unlock Pro**, paste your `CF-HCS-...` license key or a ClayFolks All-Access Pass key, and click **Activate**.

## Running locally and testing

```bash
python3 -m http.server 8000 --directory web

# Offline batch rendering
python3 python/cymatics_dsp.py plate --m 3 --n 5 --size 1600 --out python/out/plate.png
python3 python/cymatics_dsp.py tone --freq 432 --seconds 6 --out python/out/tone.wav
python3 python/cymatics_dsp.py progression --scale lydian --degrees 0 1 4 0 --a4 432 --tuning just --out python/out/progression.wav
python3 python/cymatics_dsp.py presets-init --db python/out/presets.db
python3 python/cymatics_dsp.py presets-list --db python/out/presets.db

# Local REST API
python3 api/server.py --port 8787

# Tests
npm test
python3 -m unittest discover -s python -v
```
The plate uses the standing-wave model ψ = cos(nπx) cos(mπy) − cos(mπx) cos(nπy). Grains move toward the nodal lines where ψ = 0. Colour and chakra correspondences are presented as artistic conventions.

### Rebuild the browser app

```bash
npm run build
```

Publish the contents of the `web/` directory to GitHub Pages. Do not commit the local license key files in `store/`.

## License

MIT — Copyright (c) 2026 ClayFolks.
