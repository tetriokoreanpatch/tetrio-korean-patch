"""Build the Hangul-only PFW and HUN companions. Requires fonttools[woff]."""
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from sys import argv
from urllib.request import urlopen

from fontTools import subset
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

SOURCE = "https://raw.githubusercontent.com/google/fonts/main/ofl/nanumgothiccoding/NanumGothicCoding-Bold.ttf"
SHA256 = "ac50d9e1a0ab656514ae0a514cb05b843127124ec755b6048d6a5c07a201d8f3"
ROOT = Path(__file__).resolve().parents[1]


def build(data, family, output, transform, metrics):
    font = TTFont(BytesIO(data), recalcTimestamp=False)
    options = subset.Options()
    options.hinting = False
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 8, 9, 13, 14]
    subsetter = subset.Subsetter(options=options)
    # Hanna Air maps thousands of unsupported syllables to empty glyphs.
    # Leave them out of the cmap so the next font can render them.
    cmap = font.getBestCmap()
    hangul = [*range(0x3131, 0x318F), *range(0xAC00, 0xD7A4)]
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
    # PFW capitals span 0..700/1200 em. '한' spans -143..791/1000.
    # Leave a little extra room for the internal strokes of dense syllables.
    build(chat, "StackChatKR", "chat-ko.woff2", (0.68, 0, 0, 0.64, 0, 86), (833, 250, 0, 583))
    # HUN capitals span 0..1540/2048 em. '에' spans -83..689/1000.
    menu = (ROOT / "TETRIO_KOFONT_GENERATOR/BMHANNAAir_ttf.ttf").read_bytes()
    build(menu, "StackMenuKR", "menu-ko.woff2", (0.98, 0, 0, 0.965, 0, 75), (728, 210, 150, 752))
