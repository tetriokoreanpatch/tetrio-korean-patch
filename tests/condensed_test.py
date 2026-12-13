"""Run with python tests/condensed_test.py after rebuilding the WOFF2 files."""
from pathlib import Path
from runpy import run_path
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
        # A wider counter must not force the vowel or the adjacent final
        # against the box. Guard both ends of the approved range.
        for char, limits, stems in [('메', (145, 160), (172, 172)), ('옮', (105, 120), (147, 150))]:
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
            self.assertTrue(limits[0] <= right - left <= limits[1], char)
            xs = {x for x, y in glyph.coordinates}
            self.assertIn(left - stems[0], xs)
            self.assertIn(right + stems[1], xs)

    def test_open_gaps(self):
        font = TTFont(FONTS / 'config-condensed-bold-ko.woff2')
        for char, left, right, minimum in [
                ('메', 0, 1, 100), ('메', 3, 17, 70),
                ('째', 3, 2, 60), ('째', 24, 36, 50)]:
            coords = font['glyf'][font.getBestCmap()[ord(char)]].coordinates
            self.assertGreaterEqual(coords[right][0] - coords[left][0], minimum, char)

    def test_cluster_edges_in_full_master(self):
        # These rare syllables are outside the web subset. Check the
        # intersection between the left stem of ㅠ and the ㄴ below it.
        build = run_path(str(FONTS.parent / 'scripts' / 'condensed.py'))
        font = TTFont(FONTS / 'config-bold-ko.woff2')
        cmap, glyf = font.getBestCmap(), font['glyf']
        bar = glyf[cmap[ord('ㅣ')]]
        for char in '뀭큕':
            name = cmap[ord(char)]
            g = glyf[name]
            source = g.coordinates.copy()
            advance = font['hmtx'][name][0]
            xs = build['draw_condensed'](g, advance, bar.xMax - bar.xMin)
            for i, x in enumerate(xs):
                g.coordinates[i] = x, source[i][1]
            build['balance_cluster'](g, char, source, round(advance * build['WIDTH']))
            build['separate_tips'](g, char)
            edges = [(x, min(y, v), max(y, v)) for (x, y), (u, v)
                     in zip(g.coordinates, list(g.coordinates)[1:]) if x == u]
            for i, (x, lo, hi) in enumerate(edges):
                for u, bottom, top in edges[:i]:
                    if max(bottom, lo) < min(top, hi):
                        self.assertNotEqual(x, u, char)

    def test_spacing_preserves_compound_final(self):
        # The cap on ㅎ ends just inside the right bearing of 얂.
        # Only the two arms of ㅑ should change length.
        build = run_path(str(FONTS.parent / 'scripts' / 'condensed.py'))
        font = TTFont(FONTS / 'config-bold-ko.woff2')
        glyph = font['glyf'][font.getBestCmap()[ord('얂')]]
        cmap, glyf = font.getBestCmap(), font['glyf']
        bar = glyf[cmap[ord('ㅣ')]]
        advance = font['hmtx'][cmap[ord('얂')]][0]
        width = round(advance * build['WIDTH'])
        source = glyph.coordinates.copy()
        xs = build['draw_condensed'](glyph, advance, bar.xMax - bar.xMin)
        for i, x in enumerate(xs):
            glyph.coordinates[i] = x, source[i][1]
        build['balance_cluster'](glyph, '얂', source, width)
        build['separate_tips'](glyph, '얂')
        glyph.recalcBounds(glyf)
        before = glyph.coordinates.copy()
        final = build['final_cluster'](glyph, '얂')
        build['balance_bearings'](glyph, '얂', width)
        shifts = [x - a for (x, _), (a, _) in zip(glyph.coordinates, before)]
        stable = {shifts[i] for i in final}
        self.assertEqual(len(stable), 1)
        self.assertEqual(sum(delta not in stable for delta in shifts), 4)

    def test_syllable_spacing(self):
        # Opposing edges in these pairs almost touched at the original
        # advances. Test the blank strip between their bounding boxes.
        for weight in ('medium', 'bold'):
            font = TTFont(FONTS / f'config-condensed-{weight}-ko.woff2')
            cmap, glyf = font.getBestCmap(), font['glyf']
            for pair, minimum in [('마감', 60), ('바꿔', 80), ('사용', 80), ('찾았', 44)]:
                first, second = (cmap[ord(c)] for c in pair)
                blank = font['hmtx'][first][0] - glyf[first].xMax + glyf[second].xMin
                self.assertGreaterEqual(blank, minimum, weight + ' ' + pair)

    def test_bold_diagonal(self):
        font = TTFont(FONTS / 'config-condensed-bold-ko.woff2')
        glyph = font['glyf'][font.getBestCmap()[ord('째')]]
        # A 200-unit transect through the descending leg of ㅉ. The first
        # pass closed the notch. Measure from the left edge of the ink
        # so changes in side bearings don't move the transect.
        start = glyph.xMin + 396
        ink = 0
        for i in range(200):
            pen = PointInsidePen(font['glyf'], (start + .8 * i, 380 + .6 * i))
            glyph.draw(pen, font['glyf'])
            ink += pen.getResult()
        self.assertTrue(150 <= ink <= 165, ink)


if __name__ == '__main__':
    unittest.main()
