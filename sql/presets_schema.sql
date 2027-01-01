-- Made by Farbod Yekta.
-- Harmonic Cymatics Studio - preset library schema (SQLite).

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS scales (
  scale_id     TEXT PRIMARY KEY,
  label        TEXT NOT NULL,
  steps_json   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS plate_modes (
  mode_id      INTEGER PRIMARY KEY,
  mode_m       INTEGER NOT NULL CHECK (mode_m BETWEEN 1 AND 12),
  mode_n       INTEGER NOT NULL CHECK (mode_n BETWEEN 1 AND 12),
  label        TEXT,
  UNIQUE (mode_m, mode_n),
  CHECK (mode_m <> mode_n)
);

CREATE TABLE IF NOT EXISTS presets (
  preset_id      INTEGER PRIMARY KEY,
  name           TEXT NOT NULL UNIQUE,
  mode_m         INTEGER NOT NULL CHECK (mode_m BETWEEN 1 AND 12),
  mode_n         INTEGER NOT NULL CHECK (mode_n BETWEEN 1 AND 12),
  visual_mode    TEXT NOT NULL DEFAULT 'gold' CHECK (visual_mode IN ('gold', 'ink', 'spectrum')),
  a4_hz          INTEGER NOT NULL DEFAULT 440 CHECK (a4_hz IN (432, 440)),
  temperament    TEXT NOT NULL DEFAULT 'equal' CHECK (temperament IN ('equal', 'just')),
  scale          TEXT NOT NULL DEFAULT 'lydian' REFERENCES scales (scale_id),
  tonic_pc       INTEGER NOT NULL DEFAULT 0 CHECK (tonic_pc BETWEEN 0 AND 11),
  tempo_bpm      REAL NOT NULL DEFAULT 60 CHECK (tempo_bpm BETWEEN 30 AND 120),
  overtones_json TEXT NOT NULL DEFAULT '[1,0.45,0.28,0.16,0.1,0.06,0.04,0.02]',
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS progressions (
  progression_id INTEGER PRIMARY KEY,
  preset_id      INTEGER NOT NULL REFERENCES presets (preset_id) ON DELETE CASCADE,
  bar_index      INTEGER NOT NULL CHECK (bar_index BETWEEN 0 AND 7),
  chord_degrees  TEXT NOT NULL,
  UNIQUE (preset_id, bar_index)
);

INSERT OR IGNORE INTO scales (scale_id, label, steps_json) VALUES
  ('lydian', 'Lydian', '[0,2,4,6,7,9,11]'),
  ('majorPentatonic', 'Major Pentatonic', '[0,2,4,7,9]'),
  ('major', 'Ionian (Major)', '[0,2,4,5,7,9,11]'),
  ('dorian', 'Dorian', '[0,2,3,5,7,9,10]');

INSERT OR IGNORE INTO plate_modes (mode_m, mode_n, label) VALUES
  (1, 2, 'Fundamental Cross'), (1, 3, 'Twin Bars'), (2, 3, 'Diagonal Rosette'), (1, 4, 'Triple Bands'),
  (3, 4, 'Lattice'), (2, 5, 'Star Window'), (3, 5, 'Woven Knot'), (4, 5, 'Fine Filigree');

CREATE VIEW IF NOT EXISTS v_preset_library AS
SELECT p.preset_id, p.name, p.mode_m, p.mode_n, p.visual_mode, p.a4_hz, p.temperament,
       s.label AS scale_label, p.tonic_pc, p.tempo_bpm, p.overtones_json,
       (SELECT COUNT(*) FROM progressions g WHERE g.preset_id = p.preset_id) AS bars
FROM presets p JOIN scales s ON s.scale_id = p.scale;
