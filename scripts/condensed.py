"""Build Korean condensed outlines from the aligned Config Korean masters.

All geometry is in the 2048 unit em of the source. No raster effects or
changes to the game's Latin glyphs are involved.
"""
from math import ceil, hypot
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
WIDTH = .804
CC_ASCENT, CC_DESCENT = 1997, 522  # 975/-255 per 1000 in Config Condensed


def outline(glyph, target, groups, steps=6):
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
            for step in range(1, steps):
                t = step / steps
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


def fit_curves(glyph, target, groups, stem, prev, following):
    """Fit opposing curve segments to their local normal thickness in the source.

    For unit normal n, horizontal compression changes its direction to
    (nx, WIDTH * ny) / k. Keeping a section of length w therefore requires
    a relative x correction w * (k - WIDTH) / nx. Fit these displacements
    to the original quadratic control points, without moving upright stems.
    """
    if all(flag & 1 for flag in glyph.flags):
        return
    coords = glyph.coordinates
    free = {i for i in range(len(coords)) if groups[i] == i}
    # A re-entrant corner between the legs of ㅅ/ㅈ loses ink on both
    # sides. Its two normals call for opposite x shifts. Relieve that
    # conflict along the vertical bisector, inside the existing ink box.
    lift = [0] * len(coords)
    for i, (x, y) in enumerate(coords):
        a, b = prev[i], following[i]
        if not glyph.flags[i] & 1 or (glyph.flags[a] | glyph.flags[b]) & 1:
            continue
        ax, ay = coords[a][0] - x, coords[a][1] - y
        bx, by = coords[b][0] - x, coords[b][1] - y
        if ax * bx >= 0 or ay * by <= 0 or ax * by >= ay * bx:
            continue
        slope = min(abs(ay / ax), abs(by / bx))
        if slope < .48:
            continue
        distance = min(.26 * stem, .088 * stem * slope, .45 * min(abs(ay), abs(by)))
        lift[i] = round(distance) * (1 if ay > 0 else -1)
        for j in (a, b):
            lift[j] = round(.52 * lift[i])
    edges = []
    for line in outline(glyph, target, groups, steps=4):
        for a, b in zip(line, line[1:] + line[:1]):
            dx, dy = b[0] - a[0], b[1] - a[1]
            length = hypot(dx, dy)
            if length:
                edges.append((a, b, dx, dy, length))
                if dx == 0 and len(a[3]) == len(b[3]) == 1:
                    free.difference_update(a[3], b[3])
    equations = {}
    for a, b, dx, dy, length in edges:
        if not dy or length > stem or (len(a[3]) == len(b[3]) == 1):
            continue
        x, y = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        nx, ny = -dy / length, dx / length
        if abs(nx) < .15:
            continue
        limit = 1.26 * stem
        match = None
        for c, d, u, v, other in edges:
            dot = nx * v - ny * u
            if dot < .80 * other:
                continue
            cx, cy = x - c[0], y - c[1]
            t = (nx * cy - ny * cx) / dot
            if 0 <= t <= 1:
                w = (cx * v - cy * u) / dot
                if .46 * stem < w < limit:
                    match = c, d, t
                    limit = w
        if match is None:
            continue
        c, d, t = match
        k = hypot(nx, WIDTH * ny)
        residual = limit * (k - WIDTH) / nx
        weights = {}
        for point, scale in ((a, .5), (b, .5), (c, t - 1), (d, -t)):
            residual -= scale * (point[2] - WIDTH * point[0])
            for i, coeff in point[3].items():
                residual -= scale * coeff * lift[i] * WIDTH * ny / nx
                if i in free:
                    weights[i] = weights.get(i, 0.) + scale * coeff
        # Regularized least squares. Limit leverage near horizontal tangents.
        for i, amount in weights.items():
            if not amount:
                continue
            row = equations.setdefault(i, {i: .07, -1: 0.})
            gain = amount * abs(nx)
            row[-1] += gain * residual
            for j, coeff in weights.items():
                row[j] = row.get(j, 0.) + gain * coeff
    moves = [0.] * len(coords)
    for _ in range(6):
        for i, row in equations.items():
            diff = row[-1] - sum(v * moves[j] for j, v in row.items() if j >= 0 and j != i)
            moves[i] = max(-.16 * stem, min(.16 * stem, diff / row[i]))
    for i, group in enumerate(groups):
        target[i] += round(moves[group])
        if lift[i]:
            x, y = coords[i]
            coords[i] = x, y + lift[i]


def align_curves(glyph, target, groups, prev, following, stem):
    """Keep vertical tangents smooth. Give small oval counters some breathing room."""
    coords = glyph.coordinates
    first = 0
    for end in glyph.endPtsOfContours:
        curve = range(first, end + 1)
        first = end + 1
        if len(curve) < 8 or any(glyph.flags[i] & glyph.flags[following[i]] & 1 for i in curve):
            continue
        xs = [target[i] for i in curve]
        ys = [coords[i][1] for i in curve]
        width, height = max(xs) - min(xs), max(ys) - min(ys)
        if 0 < width < 320 and height < 230:
            # Inner ovals only. The font's outer contours run clockwise.
            if sum(coords[i][0] * (coords[following[i]][1] - coords[prev[i]][1]) for i in curve) > 0:
                center = (max(xs) + min(xs)) / 2
                # The lighter master already clears the pixel threshold sooner.
                goal = 210 if stem > 180 else 192
                extra = min(54, max(0, goal - width, (goal - 15 - height) * .40))
                for i in curve:
                    target[i] += round((target[i] - center) * extra / width)
    for i, (x, y) in enumerate(coords):
        if not glyph.flags[i] & 1:
            continue
        for j in (prev[i], following[i]):
            dx = coords[j][0] - x
            if not glyph.flags[j] & 1 and abs(dx) <= 2:
                target[j] = target[i] + dx
                groups[j] = groups[i]


# Modern Hangul decomposition indices. Distinguish ㅆ from the two-part
# clusters ㄳ ㄵ ㄶ ㄺ ㄻ ㄼ ㄽ ㄾ ㄿ ㅀ ㅄ, whose components compete for width.
CLUSTERS = {3, 5, 6, 9, 10, 11, 12, 13, 14, 15, 18}
PAIRED_VOWELS = {1, 3, 5, 7, 10, 15}  # ㅐ ㅒ ㅔ ㅖ ㅙ ㅞ


def final_cluster(glyph, char):
    """Locate a white band separating the entire final from the initial and vowel."""
    coords = glyph.coordinates
    if char in 'ㄳㄵㄶㄺㄻㄼㄽㄾㄿㅀㅄ':
        return range(len(coords))
    if not 0xAC00 <= ord(char) <= 0xD7A3 or (ord(char) - 0xAC00) % 28 == 0:
        return ()
    spans = []
    first = 0
    for end in glyph.endPtsOfContours:
        indices = range(first, end + 1)
        ys = [coords[i][1] for i in indices]
        spans.append((min(ys), max(ys), indices))
        first = end + 1
    top = -1000
    cuts = []
    for bottom, high, indices in sorted(spans, key=lambda r: r[0]):
        if bottom >= top and 325 < top < 700:
            cuts.append((abs((bottom + top) / 2 - 550), top))
        top = max(high, top)
    if not cuts:
        # In ㄶ/ㅀ the cap of ㅎ sometimes rises beside the initial.
        # A descending ㅜ may even join the final in the same contour.
        # Include complete low contours, and keep the shared upright
        # vertical by leaving both its endpoints on the same master.
        lower = set()
        for bottom, high, indices in spans:
            if high <= 710 and bottom < 450:
                lower.update(indices)
            elif bottom < 100:
                lower.update(i for i in indices if coords[i][1] <= 610)
                for i in indices:
                    j = i + 1 if i + 1 < indices.stop else indices.start
                    if (coords[i][1] <= 610) != (coords[j][1] <= 610):
                        lower.discard(i)
                        lower.discard(j)
        return lower
    edge = min(cuts)[1]
    return [i for _, high, indices in spans if high <= edge for i in indices]


def balance_cluster(glyph, char, original, width):
    """Relax stem compensation locally where the narrow master gets crowded.

    Blend whole contours, never individual coordinates selected by height.
    The unexpanded reference has the original proportions at the same
    advance. A blend of .84 retains 1 - .84 * (1 - .804) of upright weight.
    """
    syllable = ord(char) - 0xAC00
    jamo = char in 'ㄳㄵㄶㄺㄻㄼㄽㄾㄿㅀㅄ'
    if not jamo and not 0 <= syllable < 11172:
        return
    compound = jamo or syllable % 28 in CLUSTERS
    paired = not jamo and syllable // 28 % 21 in PAIRED_VOWELS
    if not (compound or paired):
        return
    lower = set(final_cluster(glyph, char))
    if not lower and not jamo and syllable % 28:
        return
    for i, (x, y) in enumerate(glyph.coordinates):
        if i in lower:
            amount = .84 if compound else 0
        else:
            amount = .68 if paired else 0
        if amount:
            u, v = original[i]
            # Some source tips (e.g. 없) extend beyond the advance.
            fitted = round(amount * (u * WIDTH) + (1 - amount) * x)
            glyph.coordinates[i] = (min(width, max(0, fitted)),
                                    round(amount * v + (1 - amount) * y))


    if syllable >= 0 and syllable // 28 % 21 == 17 and syllable % 28 == 5:
        # With ㅠ above ㄵ a downstroke of the vowel may coincide with
        # the right edge of ㄴ after rounding. Reopen just the shared edge.
        points = glyph.coordinates
        for i in lower:
            if i + 1 not in lower:
                continue
            x, y = points[i]
            u, v = points[i + 1]
            if x == u and 335 < y < 600 and v < 200:
                if any(a == x and v < b < y for j, (a, b) in enumerate(points) if j not in lower):
                    points[i], points[i + 1] = (x - 8, y), (u - 8, v)

    if paired and syllable // 588 == 13:  # ㅉ beside a paired vowel
        # The inner ends of the two horizontal caps can almost meet even
        # after the uprights have been lightened. Trim the free ends only.
        corners = {}
        first = 0
        points = glyph.coordinates
        for end in glyph.endPtsOfContours:
            for i in range(first, end + 1):
                j = first if i == end else i + 1
                if i in lower or not glyph.flags[i] & glyph.flags[j] & 1:
                    continue
                x, y = points[i]
                u, v = points[j]
                if x == u and 100 <= abs(v - y) <= 200:
                    corners.setdefault((min(y, v), max(y, v)), []).append((x, i, j))
            first = end + 1
        for tips in corners.values():
            tips.sort()
            for (x, i, j), (u, k, l) in zip(tips, tips[1:]):
                if points[i][1] > points[j][1] and points[k][1] < points[l][1] and 0 < u - x < 54:
                    trim = min(13, (54 - (u - x)) // 2)
                    for n in (i, j, k, l):
                        points[n] = points[n][0] + (-trim if n in (i, j) else trim), points[n][1]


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
        if x < 160:
            constraints.append(({group: 1}, min(12, round(x * WIDTH)) - target[i]))
        if x > advance - 160:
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
            if not .001 < abs(gap) < 200:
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
    for _ in range(32):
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
    """Fit the narrow master, allowing internal curve joins to move vertically."""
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
    fit_curves(glyph, target, groups, stem, prev, following)
    align_curves(glyph, target, groups, prev, following, stem)
    return keep_spaces(glyph, target, groups, advance)


def separate_tips(glyph, char, margin=8):
    """Keep the tip of ㅅ off its neighboring upright and clear short vowel posts.

    Some joints have zero clearance in the full-width master. The horizontal
    spacing solver cannot separate a tip whose two sides already coincide.
    Work in design units, preserving the length of every unimpeded stroke.
    """
    # A full-width master uses a near-zero margin to repair only actual
    # contacts. A narrower one needs a little space for rounding.
    coords = glyph.coordinates
    prev, following = {}, {}
    first = 0
    for end in glyph.endPtsOfContours:
        for i in range(first, end + 1):
            j = first if i == end else i + 1
            prev[j], following[i] = i, j
        first = end + 1
    on = [i for i in prev if glyph.flags[i] & 1]
    # Narrow notches in these masters have two coincident vertices.
    # Move the loose tip, retaining the upright edge of the other stroke.
    if char in ('곬', '굸', '쪷'):
        for i in on:
            x, y = coords[i]
            for k in on:
                a, b = coords[k]
                if k == i or y != b or abs(x - a) >= 8:
                    continue
                if char == '쪷':
                    if coords[following[i]][1] < y < coords[following[k]][1]:
                        coords[i] = a + 8, y
                elif max(coords[prev[i]][1], coords[following[i]][1]) < y < coords[following[k]][1]:
                    coords[i], coords[k] = (x, y - 4), (a, y + 4)
    posts = []
    for i in on:
        j = following[i]
        if not glyph.flags[j] & 1:
            continue
        x, y = coords[i]
        u, v = coords[j]
        # The slanted foot of ㅌ can clip the lower arm of ㅖ.
        if char in ('톌', '톍', '톐', '톑', '톓', '톝') and x == u and v > y:
            for k in on:
                a, b = coords[k]
                c, d = coords[following[k]]
                if b > y > d and a < x < c:
                    overlap = a + (c - a) * (b - y) / (b - d) - x
                    if 0 <= overlap <= 12:
                        tip = x + ceil(overlap) + 8
                        coords[i], coords[j] = (tip, y), (tip, v)
        if x == u and abs(v - y) > 200:
            # Only isolated peaks between the two ends of an upright.
            sign = -1 if v > y else 1
            for k in on:
                a, b = coords[k]
                if not min(y, v) + 6 < b < max(y, v) - 6 or not -10 <= sign * (a - x) < margin:
                    continue
                if all(sign * (coords[q][0] - x) > 18 for q in (prev[k], following[k])):
                    coords[k] = x + 8 * sign, b
        if y == v and u - x > 80:
            px, py = coords[prev[i]]
            qx, qy = coords[following[j]]
            if (glyph.flags[prev[i]] & glyph.flags[following[j]] & 1
                    and px == x and qx == u and min(y - py, y - qy) >= 80):
                posts.append((i, j))
        if y == v and x - u > 80:
            for k in on:
                a, b = coords[k]
                if b == y and u < a < x and max(coords[q][1] for q in (prev[k], following[k])) < y:
                    coords[k] = a, y - 8
    if not posts:
        return
    # Measure the lowest point of the sloping stroke over each post.
    lines = list(outline(glyph, [0] * len(coords), range(len(coords)), steps=10))
    for i, j in posts:
        left, top = coords[i]
        right = coords[j][0]
        gap = margin
        for line in lines:
            for a, b in zip(line, line[1:] + line[:1]):
                if a[0] <= b[0] or b[0] > right or a[0] < left:
                    continue
                if min(a[1], b[1]) > top + gap or max(a[1], b[1]) < top - 24:
                    continue
                x = max(left, b[0]) if a[1] >= b[1] else min(right, a[0])
                y = b[1] + (x - b[0]) * (a[1] - b[1]) / (a[0] - b[0])
                if -24 <= y - top < gap:
                    gap = y - top
        if gap < margin:
            shift = ceil(8 - gap)
            coords[i], coords[j] = (left, top - shift), (right, top - shift)


def horizontal_tips(glyph, width, limit):
    """Find straight, exposed ends of horizontal strokes on each contour."""
    coords = glyph.coordinates
    first = 0
    for end in glyph.endPtsOfContours:
        tips = []
        for i in range(first, end + 1):
            j = i + 1 if i < end else first
            x, y = coords[i]
            u, v = coords[j]
            if x != u or not 90 <= abs(y - v) <= 210:
                continue
            # Clockwise outer contour. A left end points upward.
            sign = 1 if v > y else -1
            gap = x if sign == 1 else width - x
            if gap >= limit:
                continue
            a = i - 1 if i > first else end
            b = j + 1 if j < end else first
            if not all(glyph.flags[k] & 1 for k in (a, i, j, b)):
                continue
            if coords[a][1] != y or coords[b][1] != v:
                continue
            arm = min(sign * (coords[k][0] - x) for k in (a, b))
            if arm > 0:
                tips.append((i, j, sign, gap, arm))
        if tips:
            yield tips
        first = end + 1


def balance_bearings(glyph, char, width):
    """Share spare room across a syllable, without changing its advance."""
    if not '가' <= char <= '힣':
        return
    coords = glyph.coordinates
    left, right = glyph.xMin, width - glyph.xMax
    target = 44  # units per side in the 2048 em
    vowel = (ord(char) - 0xAC00) // 28 % 21
    missing = 2 * target - left - right
    # If a translation cannot suffice, shorten just the tips of ㅏ, ㅑ
    # and ㅘ by up to 10%. Keep both the stem and arm thickness intact.
    if vowel in (0, 2, 9) and missing > 0 and right < target:
        final = set(final_cluster(glyph, char))
        for tips in horizontal_tips(glyph, width, target):
            for i, j, sign, gap, arm in tips:
                # The cap of ㅎ in a final ㄶ can resemble a third arm.
                if i in final or j in final:
                    continue
                if sign == -1 and 108 < arm <= 260:
                    pull = min(missing, target - gap, round(arm / 10), arm - 108)
                    for k in (i, j):
                        x, y = coords[k]
                        coords[k] = x - pull, y
        right = width - max(x for x, _ in coords)

    # Preserve natural asymmetry where there is enough space on both sides.
    margin = min(target, (left + right) // 2)
    shift = max(margin - left, min(0, right - margin))
    if shift:
        coords.translate((shift, 0))

    # Long bars of ㅗ, ㅛ, ㅜ, ㅠ and ㅡ meet adjacent arms (as in 사용).
    # Only retract matching ends of the same bar, equally on both sides.
    if vowel in (8, 12, 13, 17, 18):
        limit = 66
        for tips in horizontal_tips(glyph, width, limit):
            ends = {sign: (i, j, min(arm - 120, round(.16 * arm), limit - gap))
                    for i, j, sign, gap, arm in tips if arm >= 140}
            if len(ends) != 2:
                continue
            a, b, left_limit = ends[1]
            c, d, right_limit = ends[-1]
            if coords[a][1] != coords[d][1] or coords[b][1] != coords[c][1]:
                continue
            pull = min(left_limit, right_limit, round(.027 * width))
            for sign, (i, j, _) in ends.items():
                for k in (i, j):
                    x, y = coords[k]
                    coords[k] = x + sign * pull, y


def condense(font):
    glyf = font['glyf']
    widths = font['hmtx']
    bar = glyf[font.getBestCmap()[0x3163]]  # ㅣ measures the master stem
    stem = bar.xMax - bar.xMin
    charset = {g: chr(c) for c, g in font.getBestCmap().items()}
    for name in font.getGlyphOrder():
        g = glyf[name]
        if not g.numberOfContours:
            continue
        advance = widths[name][0]
        original = g.coordinates.copy()
        xs = draw_condensed(g, advance, stem)
        for i, x in enumerate(xs):
            g.coordinates[i] = x, g.coordinates[i][1]
        char = charset.get(name, ' ')
        width = round(advance * WIDTH)
        balance_cluster(g, char, original, width)
        separate_tips(g, char)
        g.recalcBounds(glyf)
        balance_bearings(g, char, width)
        g.recalcBounds(glyf)
        widths[name] = width, g.xMin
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
