"""Unit tests for the 5-consecutive-frame LBPH validator and image quality analyzer."""

import unittest
import numpy as np

from app.validator import MultiFrameValidator
from app.quality import assess_image_quality
from app.lbph_engine import compute_spatial_lbph, chi_square_distance


class TestMultiFrameValidator(unittest.TestCase):
    def test_requires_five_consecutive_frames(self):
        v = MultiFrameValidator(required_frames=5, confidence_threshold=65.0)
        for i in range(1, 5):
            r = v.update(101, 38.0, stream_id="cam-1")
            self.assertTrue(r.matched)
            self.assertFalse(r.validated)
            self.assertEqual(r.consecutive_count, i)

        r5 = v.update(101, 36.0, stream_id="cam-1")
        self.assertTrue(r5.validated)
        self.assertEqual(r5.consecutive_count, 5)

    def test_resets_on_label_switch_or_high_distance(self):
        v = MultiFrameValidator(required_frames=5, confidence_threshold=65.0)
        v.update(101, 40.0)
        v.update(101, 40.0)
        r_switch = v.update(102, 41.0)
        self.assertEqual(r_switch.consecutive_count, 1)
        self.assertFalse(r_switch.validated)

        r_bad = v.update(102, 82.0)
        self.assertEqual(r_bad.consecutive_count, 0)
        self.assertFalse(r_bad.matched)

    def test_reset_method(self):
        v = MultiFrameValidator(required_frames=5, confidence_threshold=65.0)
        v.update(101, 30.0, stream_id="s1")
        v.reset("s1")
        r = v.update(101, 30.0, stream_id="s1")
        self.assertEqual(r.consecutive_count, 1)


class TestImageQualityAndLBPH(unittest.TestCase):
    def test_quality_scores_textured_vs_flat(self):
        flat = np.full((100, 100), 128, dtype=np.uint8)
        rng = np.random.default_rng(42)
        textured = rng.integers(40, 220, size=(100, 100), dtype=np.uint8)

        score_flat, _ = assess_image_quality(flat)
        score_tex, _ = assess_image_quality(textured)
        self.assertGreater(score_tex, score_flat)

    def test_lbph_self_distance_is_zero(self):
        rng = np.random.default_rng(7)
        img = rng.integers(0, 255, size=(96, 96), dtype=np.uint8)
        vec = compute_spatial_lbph(img)
        self.assertAlmostEqual(chi_square_distance(vec, vec), 0.0, places=4)


if __name__ == "__main__":
    unittest.main()
