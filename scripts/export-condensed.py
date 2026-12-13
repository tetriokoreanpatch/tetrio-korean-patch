"""Export installable Hangul TTFs. Usage: python scripts/export-condensed.py OUTPUT"""
from argparse import ArgumentParser
from copy import deepcopy
from pathlib import Path
from shutil import copyfile

from fontTools.designspaceLib import DesignSpaceDocument
from fontTools.otlLib.builder import buildStatTable
from fontTools.ttLib import TTFont
from fontTools.varLib import build

from condensed import WIDTH, condense, separate_tips

FONTS = Path(__file__).resolve().parents[1] / 'fonts'
NARROW = round(100 * WIDTH, 3)


def name_font(font, family, style):
    """Keep the source copyright, designer credits and OFL records."""
    full = f'{family} {style}'
    ps = f'{family.replace(" ", "")}-{style}'
    names = font['name']
    records = {
        1: family, 2: 'Regular' if style == 'Medium' else style,
        3: f'{names.getDebugName(5)};{ps}', 4: full, 6: ps,
        16: family, 17: style,
    }
    if 'fvar' in font:
        records[25] = full.replace(' ', '')
    for key, value in records.items():
        names.removeNames(nameID=key)
        names.setName(value, key, 3, 1, 0x409)
    return ps


def export(regular, narrow, style, output):
    """Interpolate corrected outlines and horizontal advances. Use C line metrics."""
    doc = DesignSpaceDocument()
    doc.addAxisDescriptor(name='Width', tag='wdth', minimum=NARROW, default=100, maximum=100)
    for font, width, label in [(regular, 100, style), (narrow, NARROW, 'Condensed ' + style)]:
        point = {'Width': width}
        doc.addSourceDescriptor(name=label, font=font, location=point)
        doc.addInstanceDescriptor(styleName=label, location=point)
    # Keep exact endpoint deltas, including the stems and the four phantom points.
    variable, _, _ = build(doc, optimize=False)
    buildStatTable(variable, [
        dict(tag='wdth', name='Width', values=[
            dict(value=NARROW, name='Condensed'), dict(value=100, name='Normal', flags=2)]),
        dict(tag='wght', name='Weight', values=[dict(value=regular['OS/2'].usWeightClass, name=style)]),
    ])
    for font, family in [(narrow, 'Stack KR Condensed'), (variable, 'Stack KR Width')]:
        font.flavor = None
        font.recalcTimestamp = False
        filename = output / (name_font(font, family, style) + '.ttf')
        font.save(filename)
        print(filename)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    output = parser.parse_args().output
    output.mkdir(parents=True, exist_ok=True)
    copyfile(FONTS / 'OFL.txt', output / 'OFL.txt')
    for style in ('Medium', 'Bold'):
        regular = TTFont(FONTS / f'config-{style.lower()}-ko.woff2', recalcTimestamp=False)
        cmap = regular.getBestCmap()
        if not all(c in cmap for c in range(0xAC00, 0xD7A4)):
            raise ValueError('Missing Hangul syllables in ' + style)
        regular.flavor = None
        narrow = deepcopy(regular)
        condense(narrow)
        # Correct actual contacts at the wide end too, so the two outlines
        # do not close again during interpolation. Keep the game's C intact.
        glyf = regular['glyf']
        for code, name in cmap.items():
            separate_tips(glyf[name], chr(code), margin=.01)
            glyf[name].recalcBounds(glyf)
        export(regular, narrow, style, output)


if __name__ == '__main__':
    main()
