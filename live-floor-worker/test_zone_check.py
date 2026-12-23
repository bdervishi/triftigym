"""Run with: python -m unittest test_zone_check  (no camera, model or network needed)."""
import unittest

from zone_check import inside, verdict

DEVICES = [{"device_id": "a", "name": "Hanteln", "polygon": [[0.1, 0.6], [0.4, 0.6], [0.4, 0.95], [0.1, 0.95]]}]
NOT_TURNED = (0, 0.0)


class VerdictTest(unittest.TestCase):
    def code(self, people, turned=NOT_TURNED):
        return verdict(people, turned, DEVICES)[0]

    def test_inside(self):
        self.assertTrue(inside((0.2, 0.8), DEVICES[0]["polygon"]))
        self.assertFalse(inside((0.5, 0.8), DEVICES[0]["polygon"]))
        self.assertFalse(inside((0.2, 0.3), DEVICES[0]["polygon"]))

    def test_names_the_zone_a_person_stands_in(self):
        code, advice = verdict([(0.8, 0.2, 0.8)], NOT_TURNED, DEVICES)
        self.assertEqual(code, "hit")
        self.assertIn("Hanteln", advice)

    def test_explains_why_nothing_is_occupied(self):
        self.assertEqual(self.code([]), "nobody")
        self.assertEqual(self.code([(0.2, 0.2, 0.8)]), "weak")
        self.assertEqual(self.code([(0.8, 0.7, 0.8)]), "outside")
        self.assertEqual(self.code([(0.8, 0.2, 1.01)]), "cut")
        self.assertEqual(self.code([(0.2, 0.2, 0.8)], (90, 0.7)), "turned")

    def test_cut_off_feet_count_in_a_zone_down_to_the_edge(self):
        to_edge = [{"device_id": "b", "name": "Rudern", "polygon": [[0.1, 0.6], [0.4, 0.6], [0.4, 1], [0.1, 1]]}]
        self.assertEqual(verdict([(0.8, 0.2, 1.01)], NOT_TURNED, to_edge)[0], "hit")
        self.assertEqual(verdict([(0.8, 0.7, 1.01)], NOT_TURNED, to_edge)[0], "cut")

    def test_a_sure_person_wins_over_a_turned_picture(self):
        self.assertEqual(self.code([(0.4, 0.2, 0.8)], (90, 0.9)), "hit")


if __name__ == "__main__":
    unittest.main()
