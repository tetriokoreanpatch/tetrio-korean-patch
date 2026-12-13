"""Run with python tests/condensed_test.py after rebuilding the WOFF2 files."""
from pathlib import Path
import unittest

from fontTools.pens.pointInsidePen import PointInsidePen
from fontTools.ttLib import TTFont

FONTS = Path(__file__).resolve().parents[1] / 'fonts'


class CondensedTest(unittest.TestCase):
    def test_width_and_outlines(self):
        for weight in ('medium', 'bold'):
            base = TTFont(FONTS / f'config-{weight}-ko.woff2')
            narrow = TTFont(FONTS / f'config-condensed-{weight}-ko.woff2')
            source = base.getBestCmap()
            cmap = narrow.getBestCmap()
            stem = base['glyf'][source[ord('ㅣ')]]
            limit = round(.26 * (stem.xMax - stem.xMin))
            for code, name in cmap.items():
                self.assertTrue(0x3131 <= code <= 0x318E or 0xAC00 <= code <= 0xD7A3)
                a, b = base['glyf'][source[code]], narrow['glyf'][name]
                note = weight + ' ' + chr(code)
                width, left = narrow['hmtx'][name]
                self.assertEqual(width, round(base['hmtx'][source[code]][0] * .804), note)
                self.assertEqual(left, b.xMin, note)
                self.assertTrue(0 <= b.xMin < b.xMax <= width, note)
                self.assertEqual(a.endPtsOfContours, b.endPtsOfContours, note)
                self.assertEqual((a.yMin, a.yMax), (b.yMin, b.yMax), note)
                self.assertEqual([f & 1 for f in a.flags], [f & 1 for f in b.flags], note)
                # Interior joins may move by up to .26 of the master stem.
                for (_, y), (_, v) in zip(a.coordinates, b.coordinates):
                    self.assertLessEqual(abs(y - v), limit, note)
                # A curved ㄱ is not a short vowel post. Its top bar and
                # horizontal terminals must not be cut to open a counter.
                if chr(code) in '계겨견경격께ㅁㅣㅡ':
                    self.assertEqual([y for _, y in a.coordinates], [y for _, y in b.coordinates], note)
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

    def test_bold_small_counters(self):
        font = TTFont(FONTS / 'config-condensed-bold-ko.woff2')
        # Preserve the two upright stem widths while borrowing space.
        for char, minimum, stems in [('메', 190, (198, 198)), ('옮', 165, (176, 179))]:
            glyph = font['glyf'][font.getBestCmap()[ord(char)]]
            start = 0
            holes = []
            for end in glyph.endPtsOfContours:
                box = list(glyph.coordinates[start:end + 1])
                start = end + 1
                if len(box) != 4:
                    continue
                area = sum(x * v - y * u for (x, y), (u, v) in zip(box, box[1:] + box[:1]))
                if area > 0:
                    holes.append(box)
            self.assertEqual(len(holes), 1)
            left, right = sorted({x for x, y in holes[0]})
            self.assertGreaterEqual(right - left, minimum, char)
            xs = {x for x, y in glyph.coordinates}
            self.assertIn(left - stems[0], xs)
            self.assertIn(right + stems[1], xs)

    def test_bold_diagonal(self):
        font = TTFont(FONTS / 'config-condensed-bold-ko.woff2')
        glyph = font['glyf'][font.getBestCmap()[ord('째')]]
        # A 200-unit transect through the descending leg of ㅉ. The first
        # condensed version covered 146 units. Probe the true curves.
        ink = 0
        for i in range(200):
            pen = PointInsidePen(font['glyf'], (400 + .8 * i, 380 + .6 * i))
            glyph.draw(pen, font['glyf'])
            ink += pen.getResult()
        self.assertTrue(165 <= ink <= 195, ink)


if __name__ == '__main__':
    unittest.main()
