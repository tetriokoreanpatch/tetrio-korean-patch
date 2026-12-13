"""Run with python tests/condensed_test.py after rebuilding the WOFF2 files."""
from pathlib import Path
import unittest

from fontTools.ttLib import TTFont

FONTS = Path(__file__).resolve().parents[1] / 'fonts'


class CondensedTest(unittest.TestCase):
    def test_width_and_outlines(self):
        for weight in ('medium', 'bold'):
            base = TTFont(FONTS / f'config-{weight}-ko.woff2')
            narrow = TTFont(FONTS / f'config-condensed-{weight}-ko.woff2')
            source = base.getBestCmap()
            cmap = narrow.getBestCmap()
            for code, name in cmap.items():
                self.assertTrue(0x3131 <= code <= 0x318E or 0xAC00 <= code <= 0xD7A3)
                a, b = base['glyf'][source[code]], narrow['glyf'][name]
                note = weight + ' ' + chr(code)
                width, left = narrow['hmtx'][name]
                self.assertEqual(width, round(base['hmtx'][source[code]][0] * .804), note)
                self.assertEqual(left, b.xMin, note)
                self.assertTrue(0 <= b.xMin < b.xMax <= width, note)
                self.assertEqual(a.endPtsOfContours, b.endPtsOfContours, note)
                self.assertEqual([y for x, y in a.coordinates], [y for x, y in b.coordinates], note)
            for char in 'ㅣㅁㄻ테리공개사용자지정방테트라리그':
                self.assertIn(ord(char), cmap)
            # A transform that just scales x or draws a heavier stroke fails here.
            bar = ord('ㅣ')
            original = base['glyf'][source[bar]]
            upright = narrow['glyf'][cmap[bar]]
            self.assertEqual(original.xMax - original.xMin, upright.xMax - upright.xMin)
            box = ord('ㅁ')
            for font, key in ((base, source[box]), (narrow, cmap[box])):
                g = font['glyf'][key]
                xs = sorted(set(x for x, _ in g.coordinates))
                stems = xs[1] - xs[0], xs[-1] - xs[-2]
                if font is base:
                    expected = stems
                else:
                    self.assertEqual(stems, expected)
            # The two neighboring components of this cluster must stay apart.
            g = narrow['glyf'][cmap[ord('ㄻ')]]
            rightmost = max(x for x, _ in g.coordinates[:g.endPtsOfContours[0]+1])
            leftmost = min(x for x, _ in g.coordinates[g.endPtsOfContours[0]+1:])
            self.assertLess(rightmost, leftmost)


if __name__ == '__main__':
    unittest.main()
