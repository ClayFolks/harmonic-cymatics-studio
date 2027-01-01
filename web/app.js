// Made by Farbod Yekta.
// Harmonic Cymatics Studio - interactive plate, synthesizer and Pro tools.
import { chladni, chladniGradient, modalFrequency, nearestMode, FREE_MODES, SCALES, NOTE_NAMES, midiToFreq, noteName, diatonicChord, PROGRESSIONS, pitchClassColor, CHAKRA_BANDS, renderAdditive, encodeWav, validatePreset, } from './engine.js';
const $ = (id) => document.getElementById(id);
const pro = ClayFolksPro.init({
    app: 'harmonic-cymatics-studio',
    mount: '#pro-slot',
    freeLabel: 'Free Preview',
    onChange: () => applyGating(),
});
const isPro = () => !!pro.isUnlocked();
const state = {
    m: 2, n: 3,
    visual: 'gold',
    a4: 440,
    tuning: 'equal',
    scale: 'lydian',
    tonic: 0,
    followPitch: true,
    driveHz: 0,
    overtones: [1, 0.45, 0.28, 0.16, 0.1, 0.06, 0.04, 0.02],
    bpm: 60,
    breathOn: false,
    droneOn: false,
    seq: [[0, 1, 4, 0], [0, 3, 1, 4]],
    seqBars: 1,
    playing: false,
};
/* ---------------- Audio ---------------- */
let ctx = null;
let master = null;
let analyser = null;
const voices = new Map();
let droneNodes = null;
function audio() {
    if (!ctx) {
        ctx = new AudioContext();
        master = ctx.createGain();
        master.gain.value = 0.8;
        analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        master.connect(analyser);
        analyser.connect(ctx.destination);
    }
    if (ctx.state === 'suspended')
        void ctx.resume();
    return ctx;
}
function freqOf(midi) {
    return midiToFreq(midi, state.a4, state.tuning, state.tonic, state.scale);
}
function startVoice(midi) {
    const ac = audio();
    if (voices.has(midi))
        return;
    const f = freqOf(midi);
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.22, ac.currentTime + 0.03);
    gain.connect(master);
    const osc = [];
    const total = state.overtones.reduce((a, b) => a + b, 0) || 1;
    state.overtones.forEach((amp, h) => {
        if (amp <= 0.001)
            return;
        const pf = f * (h + 1);
        if (pf > ac.sampleRate / 2)
            return;
        const o = ac.createOscillator();
        o.type = 'sine';
        o.frequency.value = pf;
        const g = ac.createGain();
        g.gain.value = amp / total;
        o.connect(g).connect(gain);
        o.start();
        osc.push(o);
    });
    voices.set(midi, { osc, gain });
    state.driveHz = f;
    highlightKey(midi, true);
    updateReadout();
}
function stopVoice(midi) {
    const v = voices.get(midi);
    if (!v || !ctx)
        return;
    const t = ctx.currentTime;
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setValueAtTime(Math.max(0.0001, v.gain.gain.value), t);
    v.gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    v.osc.forEach((o) => o.stop(t + 0.4));
    voices.delete(midi);
    highlightKey(midi, false);
}
function playChord(midis, dur) {
    midis.forEach(startVoice);
    window.setTimeout(() => midis.forEach(stopVoice), dur * 1000);
}
function setDrone(on) {
    state.droneOn = on;
    if (!on) {
        if (droneNodes && ctx) {
            const t = ctx.currentTime;
            droneNodes.gain.gain.setTargetAtTime(0.0001, t, 0.3);
            droneNodes.osc.forEach((o) => o.stop(t + 1.5));
            droneNodes = null;
        }
        return;
    }
    const ac = audio();
    const tonic = 48 + state.tonic;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, ac.currentTime + 1.2);
    gain.connect(master);
    const osc = [freqOf(tonic), freqOf(tonic) * 1.5, freqOf(tonic) / 2].map((f, i) => {
        const o = ac.createOscillator();
        o.type = 'sine';
        o.frequency.value = f;
        const g = ac.createGain();
        g.gain.value = i === 0 ? 0.6 : i === 1 ? 0.3 : 0.35;
        o.connect(g).connect(gain);
        o.start();
        return o;
    });
    droneNodes = { osc, gain };
    state.driveHz = freqOf(tonic);
    updateReadout();
}
/* ---------------- Plate simulation ---------------- */
const canvas = $('plate');
const g2 = canvas.getContext('2d');
const COUNT = window.innerWidth < 700 ? 5200 : 11000;
const px = new Float32Array(COUNT);
const py = new Float32Array(COUNT);
let trail = document.createElement('canvas');
function resetGrains() {
    for (let i = 0; i < COUNT; i++) {
        px[i] = Math.random() * 2 - 1;
        py[i] = Math.random() * 2 - 1;
    }
    for (let s = 0; s < 200; s++)
        stepParticles(1 / 60);
    clearTrail();
}
function clearTrail() {
    const t = trail.getContext('2d');
    t.fillStyle = state.visual === 'ink' ? '#0b0a14' : '#000';
    t.clearRect(0, 0, trail.width, trail.height);
    if (state.visual === 'ink')
        t.fillRect(0, 0, trail.width, trail.height);
}
function resize() {
    const box = canvas.parentElement.getBoundingClientRect();
    const size = Math.max(280, Math.floor(Math.min(box.width, 760)));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';
    canvas.width = Math.floor(size * dpr);
    canvas.height = Math.floor(size * dpr);
    trail.width = canvas.width;
    trail.height = canvas.height;
    clearTrail();
}
let phase = 0;
let energy = 0.35;
function currentDrive() {
    if (voices.size)
        return state.driveHz;
    if (state.droneOn)
        return state.driveHz;
    return modalFrequency(state.m, state.n, state.a4 / 4);
}
function stepParticles(dt) {
    const m = state.m, n = state.n;
    // vibration amplitude oscillates; grains are agitated by |psi| and slide toward nodes
    phase += dt * Math.min(40, 6 + currentDrive() / 30);
    const vib = Math.abs(Math.sin(phase));
    let target = 0.25;
    if (analyser) {
        const buf = new Uint8Array(analyser.fftSize);
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
            const d = (buf[i] - 128) / 128;
            sum += d * d;
        }
        target = 0.25 + Math.min(1, Math.sqrt(sum / buf.length) * 6) * 0.9;
    }
    energy += (target - energy) * 0.08;
    const drive = (0.35 + 0.65 * vib) * energy;
    const nodal = modalFrequency(m, n, state.a4 / 4);
    let detune = currentDrive() / nodal;
    while (detune > Math.SQRT2)
        detune /= 2;
    while (detune < Math.SQRT1_2)
        detune *= 2;
    const sharpness = Math.exp(-Math.pow(Math.log2(detune) * 3.2, 2)); // 1 when in tune with the mode
    const pull = 0.0035 + 0.0045 * sharpness;
    for (let i = 0; i < COUNT; i++) {
        let nx = px[i], ny = py[i];
        for (let k = 0; k < 2; k++) {
            const x = nx, y = ny;
            const p = chladni(x, y, m, n);
            const a = Math.abs(p);
            const [gx, gy] = chladniGradient(x, y, m, n);
            const sgn = p >= 0 ? 1 : -1;
            // Normalized gradient descent on |psi| so steep gradients never overshoot the nodal line.
            const gl = Math.hypot(gx, gy) + 1e-6;
            const stepLen = pull * Math.min(1, a * 6) * Math.min(1, a * 3);
            nx = x - (gx / gl) * sgn * stepLen;
            ny = y - (gy / gl) * sgn * stepLen;
            const jitter = Math.min(1, a * 1.6) * drive * 0.009 * (1.25 - 0.5 * sharpness);
            nx += (Math.random() - 0.5) * jitter;
            ny += (Math.random() - 0.5) * jitter;
        }
        if (nx > 1)
            nx = 2 - nx;
        if (nx < -1)
            nx = -2 - nx;
        if (ny > 1)
            ny = 2 - ny;
        if (ny < -1)
            ny = -2 - ny;
        px[i] = nx;
        py[i] = ny;
    }
}
let spectrumCanvas = null;
let spectrumKey = '';
function spectrumField() {
    const key = state.m + ',' + state.n;
    if (spectrumCanvas && spectrumKey === key)
        return spectrumCanvas;
    const N = 280;
    spectrumCanvas = spectrumCanvas || document.createElement('canvas');
    spectrumCanvas.width = N;
    spectrumCanvas.height = N;
    const c = spectrumCanvas.getContext('2d');
    const img = c.createImageData(N, N);
    for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
            const x = -1 + (2 * (i + 0.5)) / N;
            const y = -1 + (2 * (j + 0.5)) / N;
            const p = chladni(x, y, state.m, state.n) / 2;
            const a = Math.min(1, Math.abs(p));
            const k = (j * N + i) * 4;
            if (p >= 0) {
                img.data[k] = 18 + a * 210;
                img.data[k + 1] = 15 + a * 140;
                img.data[k + 2] = 12 + a * 35;
            }
            else {
                img.data[k] = 12 + a * 25;
                img.data[k + 1] = 25 + a * 120;
                img.data[k + 2] = 45 + a * 175;
            }
            img.data[k + 3] = 255;
        }
    c.putImageData(img, 0, 0);
    spectrumKey = key;
    return spectrumCanvas;
}
function drawPlate() {
    const W = canvas.width;
    const dpr = W / (parseFloat(canvas.style.width) || W);
    g2.setTransform(1, 0, 0, 1, 0, 0);
    // brass frame
    const bg = g2.createRadialGradient(W * 0.5, W * 0.42, W * 0.1, W * 0.5, W * 0.5, W * 0.75);
    bg.addColorStop(0, '#2a2418');
    bg.addColorStop(1, '#0d0b08');
    g2.fillStyle = bg;
    g2.fillRect(0, 0, W, W);
    const inset = W * 0.045;
    const S = W - inset * 2;
    // plate surface
    g2.save();
    g2.beginPath();
    g2.rect(inset, inset, S, S);
    g2.clip();
    if (state.visual === 'gold') {
        const pg = g2.createLinearGradient(inset, inset, inset + S, inset + S);
        pg.addColorStop(0, '#1c1a17');
        pg.addColorStop(0.5, '#141210');
        pg.addColorStop(1, '#1a1713');
        g2.fillStyle = pg;
        g2.fillRect(inset, inset, S, S);
    }
    else if (state.visual === 'ink') {
        g2.fillStyle = '#0b0a14';
        g2.fillRect(inset, inset, S, S);
    }
    else {
        g2.imageSmoothingEnabled = true;
        g2.drawImage(spectrumField(), inset, inset, S, S);
    }
    const toX = (x) => inset + ((x + 1) / 2) * S;
    const toY = (y) => inset + ((y + 1) / 2) * S;
    if (state.visual === 'ink') {
        const t = trail.getContext('2d');
        t.globalCompositeOperation = 'source-over';
        t.fillStyle = 'rgba(11,10,20,0.10)';
        t.fillRect(0, 0, W, W);
        t.fillStyle = 'rgba(120, 220, 255, 0.55)';
        for (let i = 0; i < COUNT; i++)
            t.fillRect(toX(px[i]), toY(py[i]), 1.3 * dpr, 1.3 * dpr);
        g2.drawImage(trail, 0, 0);
    }
    else {
        const r = Math.max(0.7, 0.85 * dpr);
        if (state.visual === 'gold') {
            g2.fillStyle = 'rgba(232, 188, 92, 0.88)';
        }
        else {
            g2.fillStyle = 'rgba(255, 248, 230, 0.9)';
        }
        g2.beginPath();
        for (let i = 0; i < COUNT; i++) {
            const X = toX(px[i]), Y = toY(py[i]);
            g2.moveTo(X + r, Y);
            g2.arc(X, Y, r, 0, Math.PI * 2);
        }
        g2.fill();
        if (state.visual === 'gold') {
            g2.fillStyle = 'rgba(255, 232, 170, 0.35)';
            g2.beginPath();
            for (let i = 0; i < COUNT; i += 3) {
                const X = toX(px[i]), Y = toY(py[i]);
                g2.moveTo(X + r * 0.5, Y);
                g2.arc(X, Y, r * 0.5, 0, Math.PI * 2);
            }
            g2.fill();
        }
    }
    g2.restore();
    // brass rim
    g2.lineWidth = inset * 0.55;
    const rim = g2.createLinearGradient(0, 0, W, W);
    rim.addColorStop(0, '#f1d28a');
    rim.addColorStop(0.35, '#9c7431');
    rim.addColorStop(0.6, '#e6c27a');
    rim.addColorStop(1, '#7a5a24');
    g2.strokeStyle = rim;
    g2.strokeRect(inset * 0.62, inset * 0.62, W - inset * 1.24, W - inset * 1.24);
    g2.lineWidth = 1 * dpr;
    g2.strokeStyle = 'rgba(255,240,200,0.35)';
    g2.strokeRect(inset, inset, S, S);
    // engraved label
    g2.fillStyle = 'rgba(255, 226, 160, 0.85)';
    g2.font = Math.round(11 * dpr) + 'px "Cormorant Garamond", Georgia, serif';
    g2.textAlign = 'right';
}
let last = performance.now();
function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    stepParticles(dt);
    drawPlate();
    drawScope();
    requestAnimationFrame(loop);
}
/* ---------------- Oscilloscope ---------------- */
const scope = $('scope');
function drawScope() {
    const c = scope.getContext('2d');
    const W = scope.width, H = scope.height;
    c.fillStyle = '#0a0d14';
    c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(212,175,95,0.18)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(0, H / 2);
    c.lineTo(W, H / 2);
    c.stroke();
    c.strokeStyle = '#e8c37a';
    c.lineWidth = 1.6;
    c.beginPath();
    if (analyser) {
        const buf = new Uint8Array(analyser.fftSize);
        analyser.getByteTimeDomainData(buf);
        for (let i = 0; i < buf.length; i += 2) {
            const x = (i / buf.length) * W;
            const y = H / 2 + ((buf[i] - 128) / 128) * H * 0.9;
            if (i === 0)
                c.moveTo(x, y);
            else
                c.lineTo(x, y);
        }
    }
    else {
        const f = currentDrive();
        for (let x = 0; x < W; x++) {
            const t = x / W;
            let s = 0;
            state.overtones.forEach((a, h) => { s += a * Math.sin(2 * Math.PI * (h + 1) * (t * 3 + phase * 0.02)); });
            const y = H / 2 - s * H * 0.18 * Math.sin(phase * 0.5 + f * 0);
            if (x === 0)
                c.moveTo(x, y);
            else
                c.lineTo(x, y);
        }
    }
    c.stroke();
}
/* ---------------- UI ---------------- */
function updateReadout() {
    const f = currentDrive();
    $('drive-hz').textContent = f.toFixed(2) + ' Hz';
    $('mode-label').textContent = '(' + state.m + ', ' + state.n + ')';
    $('modal-hz').textContent = modalFrequency(state.m, state.n, state.a4 / 4).toFixed(2) + ' Hz';
    const midi = Math.round(69 + 12 * Math.log2(f / state.a4));
    $('drive-note').textContent = noteName(midi);
    if (state.followPitch && (voices.size || state.droneOn)) {
        const nm = nearestMode(f, state.a4 / 4);
        if (nm.m !== state.m || nm.n !== state.n)
            setMode(nm.m, nm.n, false);
    }
}
function setMode(m, n, fromUser = true) {
    m = Math.max(1, Math.min(12, Math.round(m)));
    n = Math.max(1, Math.min(12, Math.round(n)));
    if (m === n)
        n = n < 12 ? n + 1 : n - 1;
    state.m = m;
    state.n = n;
    $('m-in').value = String(m);
    $('n-in').value = String(n);
    document.querySelectorAll('[data-mode]').forEach((b) => {
        b.classList.toggle('active', b.dataset.mode === m + ',' + n || b.dataset.mode === n + ',' + m);
    });
    clearTrail();
    updateReadout();
    void fromUser;
}
function renderModeButtons() {
    const host = $('mode-presets');
    host.innerHTML = '';
    FREE_MODES.forEach((md) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip';
        b.dataset.mode = md.m + ',' + md.n;
        b.innerHTML = '<strong>(' + md.m + ', ' + md.n + ')</strong><span>' + md.name + '</span>';
        b.addEventListener('click', () => { state.followPitch = false; $('follow').checked = false; setMode(md.m, md.n); });
        host.appendChild(b);
    });
}
const KEY_LO = 48, KEY_HI = 72;
function renderKeyboard() {
    const kb = $('keyboard');
    kb.innerHTML = '';
    for (let midi = KEY_LO; midi <= KEY_HI; midi++) {
        const pc = midi % 12;
        const black = [1, 3, 6, 8, 10].includes(pc);
        const k = document.createElement('button');
        k.type = 'button';
        k.className = 'key ' + (black ? 'black' : 'white');
        k.dataset.midi = String(midi);
        k.setAttribute('aria-label', noteName(midi));
        const inScale = SCALES[state.scale].steps.includes(((pc - state.tonic) + 12) % 12);
        if (inScale)
            k.classList.add('in-scale');
        if (!black)
            k.innerHTML = '<span>' + (pc === state.tonic ? noteName(midi) : '') + '</span>';
        const down = (e) => { e.preventDefault(); startVoice(midi); };
        const up = () => stopVoice(midi);
        k.addEventListener('pointerdown', down);
        k.addEventListener('pointerup', up);
        k.addEventListener('pointerleave', up);
        k.addEventListener('pointercancel', up);
        kb.appendChild(k);
    }
    layoutBlackKeys();
}
function layoutBlackKeys() {
    const kb = $('keyboard');
    const whites = [...kb.querySelectorAll('.white')];
    const w = 100 / whites.length;
    let wi = 0;
    [...kb.querySelectorAll('.key')].forEach((k) => {
        if (k.classList.contains('white')) {
            k.style.left = wi * w + '%';
            k.style.width = w + '%';
            wi++;
        }
        else {
            k.style.left = wi * w - w * 0.3 + '%';
            k.style.width = w * 0.6 + '%';
        }
    });
}
function highlightKey(midi, on) {
    const k = document.querySelector('.key[data-midi="' + midi + '"]');
    if (k)
        k.classList.toggle('down', on);
}
const KEYMAP = { a: 0, w: 1, s: 2, e: 3, d: 4, f: 5, t: 6, g: 7, y: 8, h: 9, u: 10, j: 11, k: 12, o: 13, l: 14, p: 15, ';': 16 };
window.addEventListener('keydown', (e) => {
    if (e.repeat || e.target.matches('input, select, textarea'))
        return;
    const off = KEYMAP[e.key.toLowerCase()];
    if (off !== undefined)
        startVoice(60 + off);
});
window.addEventListener('keyup', (e) => {
    const off = KEYMAP[e.key.toLowerCase()];
    if (off !== undefined)
        stopVoice(60 + off);
});
function renderColorStrip() {
    const host = $('color-strip');
    host.innerHTML = '';
    for (let pc = 0; pc < 12; pc++) {
        const d = document.createElement('div');
        d.className = 'swatch';
        const band = CHAKRA_BANDS.find((c) => c.note === NOTE_NAMES[pc]);
        d.innerHTML = '<i style="background:' + pitchClassColor(pc) + '"></i><b>' + NOTE_NAMES[pc] + '</b><small>' +
            freqOf(60 + pc).toFixed(1) + ' Hz</small>' + (band ? '<em style="color:' + band.color + '">' + band.name + '</em>' : '<em>&nbsp;</em>');
        host.appendChild(d);
    }
}
function renderOvertones() {
    const host = $('overtones');
    host.innerHTML = '';
    state.overtones.forEach((v, h) => {
        const wrap = document.createElement('label');
        wrap.className = 'ot';
        wrap.innerHTML = '<input type="range" min="0" max="1" step="0.01" value="' + v + '" aria-label="Partial ' + (h + 1) + '"><span>' + (h + 1) + '</span>';
        const inp = wrap.querySelector('input');
        if (h > 2 && !isPro()) {
            inp.disabled = true;
            wrap.classList.add('locked');
        }
        inp.addEventListener('input', () => { state.overtones[h] = parseFloat(inp.value); });
        host.appendChild(wrap);
    });
}
/* Progression */
function renderProgression() {
    const host = $('progression');
    host.innerHTML = '';
    const bars = isPro() ? state.seqBars : 1;
    for (let b = 0; b < bars; b++) {
        const row = document.createElement('div');
        row.className = 'bar';
        row.innerHTML = '<span class="bar-no">Bar ' + (b + 1) + '</span>';
        const chords = state.seq[b] || [0, 0, 0, 0];
        chords.forEach((deg, i) => {
            const sel = document.createElement('select');
            sel.setAttribute('aria-label', 'Bar ' + (b + 1) + ' chord ' + (i + 1));
            const L = SCALES[state.scale].steps.length;
            for (let d = 0; d < L; d++) {
                const o = document.createElement('option');
                o.value = String(d);
                const notes = diatonicChord(d, 60 + state.tonic, state.scale);
                o.textContent = roman(d) + ' · ' + notes.map((x) => NOTE_NAMES[x % 12]).join(' ');
                if (d === deg)
                    o.selected = true;
                sel.appendChild(o);
            }
            sel.addEventListener('change', () => { chords[i] = parseInt(sel.value, 10); });
            row.appendChild(sel);
        });
        host.appendChild(row);
    }
}
function roman(d) {
    return ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][d] || String(d + 1);
}
let seqTimer = 0;
function playProgression() {
    if (state.playing) {
        stopProgression();
        return;
    }
    audio();
    state.playing = true;
    $('play-prog').textContent = 'Stop Progression';
    const bars = isPro() ? state.seqBars : 1;
    const chords = [];
    for (let b = 0; b < bars; b++)
        (state.seq[b] || []).forEach((d) => chords.push(diatonicChord(d, 48 + state.tonic, state.scale)));
    let i = 0;
    const beat = 60 / state.bpm * 2;
    const tick = () => {
        if (!state.playing)
            return;
        const ch = chords[i % chords.length];
        playChord(ch, beat * 0.92);
        document.querySelectorAll('.chord-now').forEach((e) => (e.textContent = ch.map(noteName).join('  ')));
        i++;
        seqTimer = window.setTimeout(tick, beat * 1000);
    };
    tick();
}
function stopProgression() {
    state.playing = false;
    clearTimeout(seqTimer);
    $('play-prog').textContent = 'Play Progression';
}
/* Breathing pacer */
let breathStart = 0;
function breathLoop(now) {
    const el = $('breath-orb');
    if (state.breathOn) {
        if (!breathStart)
            breathStart = now;
        const cycle = (60 / state.bpm) * 8 * 1000; // 4 counts in, 4 out
        const t = ((now - breathStart) % cycle) / cycle;
        const s = 0.55 + 0.45 * (0.5 - 0.5 * Math.cos(t * 2 * Math.PI));
        el.style.transform = 'scale(' + s.toFixed(3) + ')';
        $('breath-label').textContent = t < 0.5 ? 'Inhale' : 'Exhale';
    }
    requestAnimationFrame(breathLoop);
}
/* Presets */
const PRESET_KEY = 'hcs_presets_v1';
function loadPresets() {
    try {
        const v = JSON.parse(localStorage.getItem(PRESET_KEY) || '[]');
        return Array.isArray(v) ? v.filter(validatePreset) : [];
    }
    catch {
        return [];
    }
}
function savePresets(list) { try {
    localStorage.setItem(PRESET_KEY, JSON.stringify(list));
}
catch { /* ignore */ } }
function currentPreset(name) {
    return { name, m: state.m, n: state.n, visual: state.visual, a4: state.a4, tuning: state.tuning, scale: state.scale, tonic: state.tonic, bpm: state.bpm, overtones: [...state.overtones] };
}
function applyPreset(p) {
    state.visual = p.visual;
    state.a4 = p.a4;
    state.tuning = p.tuning;
    state.scale = p.scale;
    state.tonic = p.tonic;
    state.bpm = p.bpm;
    state.overtones = [...p.overtones];
    state.followPitch = false;
    setMode(p.m, p.n);
    syncControls();
}
function renderPresetList() {
    const host = $('preset-list');
    const list = loadPresets();
    host.innerHTML = list.length ? '' : '<p class="muted">No saved presets yet.</p>';
    list.forEach((p, i) => {
        const row = document.createElement('div');
        row.className = 'preset-row';
        row.innerHTML = '<span></span><button type="button" class="btn small">Load</button><button type="button" class="btn small ghost">Delete</button>';
        row.querySelector('span').textContent = p.name + '  (' + p.m + ', ' + p.n + ')';
        const [load, del] = [...row.querySelectorAll('button')];
        load.addEventListener('click', () => applyPreset(p));
        del.addEventListener('click', () => { const l = loadPresets(); l.splice(i, 1); savePresets(l); renderPresetList(); });
        host.appendChild(row);
    });
}
function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
async function exportWav() {
    if (!pro.requirePro('WAV audio export'))
        return;
    const sr = 44100;
    const bars = state.seqBars;
    const beat = 60 / state.bpm * 2;
    const chunks = [];
    for (let b = 0; b < bars; b++) {
        for (const d of state.seq[b] || []) {
            const freqs = diatonicChord(d, 48 + state.tonic, state.scale).map(freqOf);
            chunks.push(renderAdditive(freqs, beat, sr, state.overtones, 0.5));
        }
    }
    const total = chunks.reduce((a, c) => a + c.length, 0);
    const all = new Float32Array(total);
    let o = 0;
    for (const c of chunks) {
        all.set(c, o);
        o += c.length;
    }
    download(new Blob([encodeWav(all, sr)], { type: 'audio/wav' }), 'harmonic-cymatics-progression.wav');
    toast('WAV exported (' + (total / sr).toFixed(1) + ' s, 44.1 kHz)');
}
function exportPng() {
    if (!pro.requirePro('High-resolution plate export'))
        return;
    const size = 2400;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const c = off.getContext('2d');
    // settle grains offline at export resolution
    const N = 90000;
    const xs = new Float32Array(N), ys = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        xs[i] = Math.random() * 2 - 1;
        ys[i] = Math.random() * 2 - 1;
    }
    for (let s = 0; s < 260; s++) {
        for (let i = 0; i < N; i++) {
            const x = xs[i], y = ys[i];
            const p = chladni(x, y, state.m, state.n);
            const a = Math.abs(p);
            const [gx, gy] = chladniGradient(x, y, state.m, state.n);
            const sgn = p >= 0 ? 1 : -1;
            xs[i] = x - gx * sgn * 0.03 * Math.min(1, a * 4) + (Math.random() - 0.5) * a * 0.02;
            ys[i] = y - gy * sgn * 0.03 * Math.min(1, a * 4) + (Math.random() - 0.5) * a * 0.02;
        }
    }
    c.fillStyle = '#0f0d0a';
    c.fillRect(0, 0, size, size);
    const inset = size * 0.06;
    const S = size - inset * 2;
    c.fillStyle = '#15130f';
    c.fillRect(inset, inset, S, S);
    c.fillStyle = 'rgba(236, 194, 100, 0.9)';
    for (let i = 0; i < N; i++) {
        const X = inset + ((xs[i] + 1) / 2) * S;
        const Y = inset + ((ys[i] + 1) / 2) * S;
        c.fillRect(X, Y, 1.6, 1.6);
    }
    c.strokeStyle = '#c9a24a';
    c.lineWidth = 10;
    c.strokeRect(inset / 2, inset / 2, size - inset, size - inset);
    c.fillStyle = '#f1d28a';
    c.font = '44px "Cormorant Garamond", Georgia, serif';
    c.textAlign = 'center';
    c.fillText('Chladni Mode (' + state.m + ', ' + state.n + ')   ·   ' + modalFrequency(state.m, state.n, state.a4 / 4).toFixed(1) + ' Hz   ·   ClayFolks', size / 2, size - inset * 0.35);
    off.toBlob((b) => { if (b)
        download(b, 'cymatics-plate-' + state.m + '-' + state.n + '.png'); });
    toast('High-resolution plate exported (2400 × 2400)');
}
function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 2600);
}
/* Gating */
function applyGating() {
    const locked = !isPro();
    document.querySelectorAll('[data-pro]').forEach((el) => {
        el.classList.toggle('pro-locked', locked);
        el.querySelectorAll('input, select, button').forEach((c) => {
            if (c.classList.contains('pro-unlock-inline'))
                return;
            c.disabled = locked;
        });
    });
    const bars = $('bars');
    bars.disabled = locked;
    if (locked) {
        state.seqBars = 1;
        bars.value = '1';
    }
    renderOvertones();
    renderProgression();
}
function syncControls() {
    $('a4').value = String(state.a4);
    $('tuning').value = state.tuning;
    $('scale').value = state.scale;
    $('tonic').value = String(state.tonic);
    $('bpm').value = String(state.bpm);
    $('bpm-out').textContent = state.bpm + ' BPM';
    document.querySelectorAll('[data-visual]').forEach((b) => b.classList.toggle('active', b.dataset.visual === state.visual));
    renderKeyboard();
    renderColorStrip();
    renderOvertones();
    renderProgression();
    updateReadout();
}
function bind() {
    document.querySelectorAll('[data-visual]').forEach((b) => b.addEventListener('click', () => {
        state.visual = b.dataset.visual;
        clearTrail();
        syncControls();
    }));
    $('follow').addEventListener('change', (e) => { state.followPitch = e.target.checked; });
    $('apply-mode').addEventListener('click', () => {
        if (!pro.requirePro('Custom mode-number lab'))
            return;
        state.followPitch = false;
        $('follow').checked = false;
        setMode(parseInt($('m-in').value, 10), parseInt($('n-in').value, 10));
    });
    $('a4').addEventListener('change', (e) => { state.a4 = parseInt(e.target.value, 10); syncControls(); });
    $('tuning').addEventListener('change', (e) => { state.tuning = e.target.value; syncControls(); });
    $('scale').addEventListener('change', (e) => { state.scale = e.target.value; syncControls(); });
    $('tonic').addEventListener('change', (e) => { state.tonic = parseInt(e.target.value, 10); syncControls(); });
    $('bpm').addEventListener('input', (e) => { state.bpm = parseInt(e.target.value, 10); $('bpm-out').textContent = state.bpm + ' BPM'; });
    $('drone').addEventListener('click', () => {
        setDrone(!state.droneOn);
        $('drone').textContent = state.droneOn ? 'Stop Drone' : 'Start Drone';
        $('drone').classList.toggle('active', state.droneOn);
    });
    $('breath').addEventListener('click', () => {
        state.breathOn = !state.breathOn;
        breathStart = 0;
        $('breath').textContent = state.breathOn ? 'Stop Breathing Pacer' : 'Start Breathing Pacer';
        if (!state.breathOn) {
            $('breath-orb').style.transform = 'scale(0.7)';
            $('breath-label').textContent = 'Ready';
        }
    });
    $('play-prog').addEventListener('click', playProgression);
    $('bars').addEventListener('change', (e) => {
        const v = parseInt(e.target.value, 10);
        if (v > 1 && !pro.requirePro('Multi-bar progression sequencer')) {
            e.target.value = '1';
            return;
        }
        state.seqBars = v;
        while (state.seq.length < v)
            state.seq.push([0, 4, 5, 3]);
        renderProgression();
    });
    $('prog-presets').addEventListener('change', (e) => {
        const p = PROGRESSIONS.find((x) => x.id === e.target.value);
        if (!p)
            return;
        state.scale = p.scale;
        state.seq[0] = [...p.degrees];
        syncControls();
    });
    document.querySelectorAll('.pro-unlock-inline').forEach((b) => b.addEventListener('click', () => pro.open()));
    $('save-preset').addEventListener('click', () => {
        if (!pro.requirePro('Preset library'))
            return;
        const name = $('preset-name').value.trim() || 'Preset ' + (loadPresets().length + 1);
        const l = loadPresets();
        l.push(currentPreset(name));
        savePresets(l);
        renderPresetList();
        toast('Preset saved');
    });
    $('export-presets').addEventListener('click', () => {
        if (!pro.requirePro('Preset library'))
            return;
        download(new Blob([JSON.stringify({ app: 'harmonic-cymatics-studio', version: 1, presets: loadPresets() }, null, 2)], { type: 'application/json' }), 'cymatics-presets.json');
    });
    $('import-presets').addEventListener('change', async (e) => {
        if (!pro.requirePro('Preset library'))
            return;
        const f = e.target.files?.[0];
        if (!f)
            return;
        try {
            const data = JSON.parse(await f.text());
            const arr = Array.isArray(data) ? data : data.presets;
            const good = (arr || []).filter(validatePreset);
            savePresets([...loadPresets(), ...good]);
            renderPresetList();
            toast(good.length + ' preset(s) imported');
        }
        catch {
            toast('That file is not a valid preset library.');
        }
    });
    $('export-wav').addEventListener('click', () => { void exportWav(); });
    $('export-png').addEventListener('click', exportPng);
    $('reset-grains').addEventListener('click', resetGrains);
    window.addEventListener('resize', resize);
}
function init() {
    const tonic = $('tonic');
    NOTE_NAMES.forEach((nm, i) => { const o = document.createElement('option'); o.value = String(i); o.textContent = nm; tonic.appendChild(o); });
    const pp = $('prog-presets');
    PROGRESSIONS.forEach((p) => { const o = document.createElement('option'); o.value = p.id; o.textContent = p.name + ' — ' + p.mood; pp.appendChild(o); });
    renderModeButtons();
    bind();
    resetGrains();
    resize();
    syncControls();
    applyGating();
    renderPresetList();
    requestAnimationFrame(loop);
    requestAnimationFrame(breathLoop);
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
        navigator.serviceWorker.register('sw.js').catch(() => undefined);
    }
}
init();
