"""Build the small companion for punctuation missing in the game's HUN face."""
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.svgLib.path import parse_path
from fontTools.pens.transformPen import TransformPen

# Original outlines, 1000 units/em. Align to the 0..752 cap height of HUN.
glyphs, metrics, cmap = {}, {}, {}
def add(char, advance, path, transform=None):
    name = f'uni{ord(char):04X}' if char else '.notdef'
    pen = TTGlyphPen(None)
    if path:
        parse_path(path, TransformPen(pen, transform) if transform else pen)
    glyph = pen.glyph()
    glyphs[name] = glyph
    glyph.recalcBounds(glyphs)
    metrics[name] = advance, getattr(glyph, 'xMin', 0)
    if char:
        cmap[ord(char)] = name

add('', 500, '')
add('~', 695, 'M55 302 Q140 531 365 414 Q521 331 569 446 L641 410 Q558 201 337 322 Q178 400 127 270 Z')
arrow = 'M75 330 H626 L435 139 L500 74 L802 376 L500 678 L435 613 L626 422 H75 Z'
add('→', 876, arrow)
add('←', 876, arrow, (-1, 0, 0, 1, 876, 0))
add('↑', 760, arrow, (0, 1, -1, 0, 756, -62))
add('↓', 760, arrow, (0, -1, 1, 0, 4, 814))
add('♥', 900, 'M450 5 Q50 320 50 525 Q50 735 260 735 Q380 735 450 615 Q520 735 640 735 Q850 735 850 525 Q850 320 450 5 Z')
add('○', 860, 'M430 740 Q581 740 688 633 Q794 527 794 376 Q794 225 688 119 Q581 12 430 12 Q279 12 172 119 Q66 225 66 376 Q66 527 172 633 Q279 740 430 740 Z M430 655 Q315 655 233 573 Q151 491 151 376 Q151 261 233 179 Q315 97 430 97 Q545 97 627 179 Q709 261 709 376 Q709 491 627 573 Q545 655 430 655 Z')
add('□', 860, 'M80 26 V726 H780 V26 Z M165 111 H695 V641 H165 Z')
add('△', 890, 'M30 28 L445 755 L860 28 Z M179 115 H711 L445 581 Z')
add('✕', 760, 'M45 130 L115 60 L380 325 L645 60 L715 130 L450 395 L715 660 L645 730 L380 465 L115 730 L45 660 L310 395 Z')
for char, width in [('‘',245),('’',245),('“',437),('”',437)]:
    path = 'M50 508 H180 V638 H117 L170 766 H110 L50 638 Z'
    if width > 300:
        path += ' M242 508 H372 V638 H309 L362 766 H302 L242 638 Z'
    add(char, width, path, (-1,0,0,-1,width,1274) if char in '’”' else None)

fb = FontBuilder(1000, isTTF=True)
fb.font.recalcTimestamp = False
fb.font['head'].created = fb.font['head'].modified = 3786912000
fb.setupGlyphOrder(list(glyphs))
fb.setupCharacterMap(cmap)
fb.setupGlyf(glyphs)
fb.setupHorizontalMetrics(metrics)
fb.setupHorizontalHeader(ascent=728, descent=-210, lineGap=150)
fb.setupOS2(sTypoAscender=728, sTypoDescender=-210, sTypoLineGap=150,
            usWinAscent=788, usWinDescent=210, sCapHeight=752)
fb.setupNameTable(dict(familyName='Stack Korean Marks', styleName='Regular',
                       fullName='Stack Korean Marks Regular', psName='StackKoreanMarks-Regular'))
fb.setupPost()
fb.font.flavor = 'woff2'
fb.save(Path(__file__).resolve().parents[1] / 'fonts/marks-ko.woff2')
