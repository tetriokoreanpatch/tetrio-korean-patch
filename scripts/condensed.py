"""Build Korean condensed outlines from the aligned Config Korean masters.

All geometry is in the 2048 unit em of the source. No raster effects or
changes to the game's Latin glyphs are involved.
"""
from math import hypot
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
WIDTH = .804
CC_ASCENT, CC_DESCENT = 1997, 522  # 975/-255 per 1000 in Config Condensed


def outline(glyph, target, groups):
    """Sample TrueType curves while tracking which x coordinates move each point."""
    coords, flags = glyph.coordinates, glyph.flags
    first = 0
    for end in glyph.endPtsOfContours:
        points = []
        for i in range(first, end + 1):
            if flags[i] & 1:
                points.append(((i, 1.),))
                continue
            a = i - 1 if i != first else end
            b = i + 1 if i != end else first
            # Two consecutive quadratic controls imply an on-curve midpoint.
            start = 1. if flags[a] & 1 else .5
            stop = 1. if flags[b] & 1 else .5
            if start == .5:
                points.append(((a, .5), (i, .5)))
            for step in range(1, 6):
                t = step / 6
                l = start * (1 - t)**2
                r = stop * t**2
                points.append(((a, l), (i, 1 - l - r), (b, r)))
        line = []
        for coeff in points:
            x = y = narrow = 0.
            weights = {}
            for index, factor in coeff:
                u, v = coords[index]
                x += u * factor
                y += v * factor
                narrow += target[index] * factor
                group = groups[index]
                weights[group] = weights.get(group, 0.) + factor
            line.append((x, y, narrow, weights))
        yield line
        first = end + 1


def keep_spaces(glyph, target, groups, advance):
    """Reserve counters and side bearings. Paired stem edges move together.

    Because y is fixed, a point's horizontal distance from another segment
    is linear in the control point shifts. Project the offending groups
    onto minimum gap constraints, distributing travel between both sides.
    """
    coords = glyph.coordinates
    hi = round(advance * WIDTH)
    constraints = []
    for i, (x, _) in enumerate(coords):
        group = groups[i]
        if x < 110:
            constraints.append(({group: 1}, min(12, round(x * WIDTH)) - target[i]))
        if x > advance - 110:
            constraints.append(({group: -1}, target[i] - hi + min(12, max(0, round((advance - x) * WIDTH)))))
    # Sweep vertices in y order so only neighboring edges need comparison.
    segments = []
    points = []
    for line in outline(glyph, target, groups):
        points.extend(line)
        for a, b in zip(line, line[1:] + line[:1]):
            if a[1] != b[1]:
                segments.append((a, b) if a[1] < b[1] else (b, a))
    segments.sort(key=lambda pair: -pair[0][1])
    active = []
    for x, y, narrow, coeff in sorted(points, key=lambda point: point[1]):
        while segments and segments[-1][0][1] <= y:
            active.append(segments.pop())
        active = [(a, b) for a, b in active if b[1] >= y]
        for a, b in active:
            t = (y - a[1]) / (b[1] - a[1])
            gap = x - a[0] - (b[0] - a[0]) * t
            if not .001 < abs(gap) < 110:
                continue
            direction = 1 if gap > 0 else -1
            current = (narrow - a[2] - (b[2] - a[2]) * t) * direction
            minimum = min(36., max(2., .77 * abs(gap)))
            weights = {j: w * direction for j, w in coeff.items()}
            for anchor, share in ((a, 1 - t), (b, t)):
                for j, w in anchor[3].items():
                    weights[j] = weights.get(j, 0.) - direction * w * share
            norm = sum(w*w for w in weights.values())
            if norm > .02:
                constraints.append((weights, minimum - current))
    if not any(d > 0 for _, d in constraints):
        return target
    moves = [0.] * len(coords)
    for _ in range(20):
        worst = 0.
        for weights, distance in constraints:
            loss = distance - sum(moves[j] * w for j, w in weights.items())
            if loss <= .01:
                continue
            norm = sum(w*w for w in weights.values())
            if norm < .02:
                continue
            step = min(loss / norm, 15)
            for j, w in weights.items():
                moves[j] += w * step
            worst = max(worst, loss)
        if worst < .25:
            break
    return [x + round(moves[groups[i]]) for i, x in enumerate(target)]


def draw_condensed(glyph, advance, stem):
    """Return the x coordinates of the narrow master, keeping all y values."""
    coords = glyph.coordinates
    # A dot has no internal space. Move it as a unit.
    if glyph.xMax - glyph.xMin < 2 * stem and glyph.yMax - glyph.yMin < 2 * stem:
        return [x - round(advance * (1 - WIDTH) / 2) for x, _ in coords]
    edges = []
    prev = [0] * len(coords)
    following = [0] * len(coords)
    first = 0
    for end in glyph.endPtsOfContours:
        for a in range(first, end + 1):
            b = a + 1 if a < end else first
            prev[b], following[a] = a, b
            x1, y1 = coords[a]
            x2, y2 = coords[b]
            if y1 == y2:
                continue
            edges.append((a, b, x1, y1, x2, y2, min(y1, y2), max(y1, y2)))
        first = end + 1

    # A TrueType outside contour runs clockwise. Oppositely directed,
    # overlapping upright edges enclose a stem, including stems next to
    # a counter. Rank candidates by overlap to avoid matching across bars.
    straight = [e for e in edges if e[2] == e[4] and glyph.flags[e[0]] & glyph.flags[e[1]] & 1]
    pairs = []
    for a, b, x, lo, _, hi, _, _ in straight:
        if lo >= hi:
            continue
        for c, d, right, top, _, bottom, _, _ in straight:
            overlap = min(hi, top) - max(lo, bottom)
            width = right - x
            if overlap >= 12 and stem * .50 < width < stem * 1.36:
                pairs.append((overlap, a, b, c, d, width))

    # The x component of an outward offset compensates the lost normal
    # thickness of oblique and round strokes. A horizontal tangent needs
    # no compensation. Adjacent off-curve points use the common tangent.
    def normal(i, j):
        x, y = coords[i]
        dx, dy = coords[j][0] - x, coords[j][1] - y
        return -dy / hypot(dx, dy) if dy else 0.

    def offset(i):
        left, right = prev[i], following[i]
        incoming, outgoing = normal(left, i), normal(i, right)
        if abs(incoming) > .99 or abs(outgoing) > .99:
            nx = max((incoming, outgoing), key=abs)
        else:
            nx = normal(left, right) if not glyph.flags[i] & 1 else (incoming + outgoing) / 2
        loss = 1 - WIDTH ** 2
        return stem / 2 * loss * nx / ((WIDTH ** 2 + loss * nx ** 2) ** .5 + WIDTH)

    target = [round(x * WIDTH + offset(i)) for i, (x, y) in enumerate(coords)]
    # Straight sides of a stem move as a unit when a counter is tight.
    groups = list(range(len(coords)))
    fixed = {}
    for overlap, a, b, c, d, width in sorted(pairs, reverse=True):
        left = fixed.get(a, fixed.get(b))
        right = fixed.get(c, fixed.get(d))
        if left is None:
            if right is None:
                left = round(coords[a][0] * WIDTH - width * (1 - WIDTH) / 2)
            else:
                left = right - width
        if right is None:
            right = left + width
        anchor = groups[a]
        for old in {groups[b], groups[c], groups[d]} - {anchor}:
            groups = [anchor if j == old else j for j in groups]
        fixed[a] = fixed[b] = left
        fixed[c] = fixed[d] = right
    for i, x in fixed.items():
        target[i] = x

    # A short unpaired upright is usually the end of a horizontal bar.
    # It should not grow into the next component.
    for a, b, x, _, _, _, bottom, top in straight:
        if .45 * stem <= top - bottom <= stem * 1.15 and a not in fixed and b not in fixed:
            target[a] = target[b] = round(x * WIDTH)
            groups[b] = groups[a]
    return keep_spaces(glyph, target, groups, advance)


def condense(font):
    glyf = font['glyf']
    widths = font['hmtx']
    bar = glyf[font.getBestCmap()[0x3163]]  # ㅣ measures the master stem
    stem = bar.xMax - bar.xMin
    for name in font.getGlyphOrder():
        g = glyf[name]
        if not g.numberOfContours:
            continue
        advance = widths[name][0]
        xs = draw_condensed(g, advance, stem)
        for i, x in enumerate(xs):
            g.coordinates[i] = x, g.coordinates[i][1]
        g.recalcBounds(glyf)
        widths[name] = round(advance * WIDTH), g.xMin
    font['OS/2'].usWidthClass = 4


def build_condensed(source, weight, charset):
    """Reuse the aligned, unhinted Korean outlines, keeping both masters in sync."""
    font = TTFont(source, recalcTimestamp=False)
    options = subset.Options()
    options.name_IDs = ['*']
    sub = subset.Subsetter(options=options)
    sub.populate(unicodes=map(ord, charset))
    sub.subset(font)
    condense(font)
    hhea, os2 = font['hhea'], font['OS/2']
    hhea.ascent = os2.sTypoAscender = os2.usWinAscent = CC_ASCENT
    hhea.descent = os2.sTypoDescender = -CC_DESCENT
    os2.usWinDescent = CC_DESCENT
    for record in font['name'].names:
        if record.nameID in (1, 3, 4, 6):
            record.string = record.toUnicode().replace('StackConfigKR', 'StackConfigCondensedKR')
    output = ROOT / 'fonts' / f'config-condensed-{weight.lower()}-ko.woff2'
    font.save(output)
    print(output.name)
