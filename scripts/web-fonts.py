"""Build the Hangul-only PFW and HUN companions. Requires fonttools[woff]."""
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import re
from sys import argv
from urllib.request import urlopen

from fontTools import subset
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

SOURCE = "https://fastly.jsdelivr.net/gh/projectnoonnu/noonfonts_2310@1.0/Orbit-Regular.woff2"
SHA256 = "dfc367807c95a703262fa452892e524d8b21c579faf88b8eecbcb69a2e4045d9"
ROOT = Path(__file__).resolve().parents[1]


def build(data, family, output, transform, metrics, units_per_em=None, charset=None):
    font = TTFont(BytesIO(data), recalcTimestamp=False)
    options = subset.Options()
    options.hinting = False
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 8, 9, 13, 14]
    subsetter = subset.Subsetter(options=options)
    # Hanna Air maps thousands of unsupported syllables to empty glyphs.
    # Leave them out of the cmap so the next font can render them.
    cmap = font.getBestCmap()
    hangul = [*range(0x3131, 0x318F), *range(0xAC00, 0xD7A4)]
    if charset is not None:
        hangul = [u for u in hangul if chr(u) in charset]
    subsetter.populate(unicodes=[c for c in hangul if c in cmap and font["glyf"][cmap[c]].numberOfContours])
    subsetter.subset(font)

    glyph_set = font.getGlyphSet()
    outlines = {}
    for name in font.getGlyphOrder():
        recording = DecomposingRecordingPen(glyph_set)
        glyph_set[name].draw(recording)
        pen = TTGlyphPen(None)
        recording.replay(TransformPen(pen, transform))
        outlines[name] = pen.glyph()
    for name, glyph in outlines.items():
        font["glyf"][name] = glyph
        glyph.recalcBounds(font["glyf"])
        advance = round(font["hmtx"][name][0] * transform[0])
        font["hmtx"][name] = (advance, glyph.xMin)

    if units_per_em is not None:
        font["head"].unitsPerEm = units_per_em
    hhea, os2 = font["hhea"], font["OS/2"]
    hhea.ascent = os2.sTypoAscender = os2.usWinAscent = metrics[0]
    hhea.descent = os2.sTypoDescender = -metrics[1]
    os2.usWinDescent = metrics[1]
    hhea.lineGap = os2.sTypoLineGap = metrics[2]
    os2.sCapHeight = metrics[3]
    for record in font["name"].names:
        if record.nameID in (1, 3, 4, 6):
            record.string = family if record.nameID == 1 else family + "-" + font["name"].getDebugName(2)
    font.flavor = "woff2"
    font.save(ROOT / "fonts" / output)


if __name__ == "__main__":
    chat = Path(argv[1]).read_bytes() if len(argv) > 1 else urlopen(SOURCE, timeout=30).read()
    if sha256(chat).hexdigest() != SHA256:
        raise ValueError("Unexpected source font. Check its metrics before updating the hash.")
    # Preserve Orbit Regular's outlines and advances. Change only its em size
    # and the y origin. PFW's own ascent, descent and cap height are 1000,
    # 300 and 700 in a 1200-unit em. Match its line box without touching PFW.
    em = 1330
    metrics = tuple(round(value * em / 1200) for value in (1000, 300, 0, 700))
    build(chat, "OrbitAlignedKR", "chat-ko.woff2", (1, 0, 0, 1, 0, 80), metrics, units_per_em=em)
    # HUN capitals span 0..1540/2048 em. Account for the optical center of
    # mixed phrases, including the extra whitespace in syllables such as 오.
    menu = (ROOT / "TETRIO_KOFONT_GENERATOR/BMHANNAAir_ttf.ttf").read_bytes()
    build(menu, "StackMenuKR", "menu-ko.woff2", (1.015, 0, 0, 1.015, 0, 80), (728, 210, 150, 752))

    # Preserve the original 110% BMHANNAAirDMJ setting for rank resets
    # and join dates only. Keep the center fixed while increasing the size.
    phrases = (ROOT / "src/phrases.js").read_text(encoding="utf-8")
    time_lines = [line for line in phrases.splitlines() if "LEADERBOARD CYCLE" in line or "JOINED (" in line]
    durations = (ROOT / "src/context.js").read_text(encoding="utf-8").split("function durationKo", 1)[1].split("const penaltyPanels", 1)[0]
    chars = set(re.findall("[가-힣]", durations + "".join(time_lines)))
    build(menu, "StackTimerKR", "time-ko.woff2", (1.10, 0, 0, 1.10, 0, 55),
          (728, 210, 150, 752), charset=chars)
