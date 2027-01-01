# Made by Farbod Yekta.
import tempfile, unittest, wave
from pathlib import Path
import cymatics_dsp as d

class TestDSP(unittest.TestCase):
    def test_nodal_diagonal(self):
        for x in (-.8, -.3, .2, .7):
            self.assertAlmostEqual(d.chladni(x, x, 2, 3), 0)

    def test_tuning(self):
        self.assertAlmostEqual(d.midi_to_freq(69, 432), 432)
        self.assertAlmostEqual(d.midi_to_freq(64, 440, "just") / d.midi_to_freq(60, 440, "just"), 1.25)

    def test_grains_settle(self):
        pts = d.settle_grains(2, 3, count=100, steps=120)
        self.assertLess(sum(abs(d.chladni(x, y, 2, 3)) for x, y in pts) / len(pts), .05)

    def test_outputs_and_sql(self):
        with tempfile.TemporaryDirectory() as t:
            t = Path(t)
            d.write_wav(t/"a.wav", d.synth([220], .1))
            with wave.open(str(t/"a.wav")) as w:
                self.assertEqual(w.getframerate(), 44100)
                self.assertEqual(w.getnframes(), 4410)
            db = t/"p.db"
            d.presets_init(db)
            d.preset_add(db, {"name": "Test", "m": 2, "n": 3})
            self.assertEqual(d.presets_list(db)[0]["name"], "Test")

if __name__ == "__main__":
    unittest.main()
