"""Build regular and condensed Config companions from Pretendard JP 1.3.9."""
from hashlib import sha256
from pathlib import Path
import re
from runpy import run_path
from sys import argv
from urllib.request import urlopen

# Reuse the same Hangul-only subset, naming and metrics code as HUN and PFW.
build = run_path(str(Path(__file__).with_name('web-fonts.py')))['build']
base = ('https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/'
        'packages/pretendard-jp/dist/web/static/woff2/')

# Config Regular and Bold are declared as 500 and 900 in the game.
# Its capitals span 1372/2048 em and center on 686/2048. Target slightly
# taller Hangul (including final consonants) with the same optical center.
faces = [
    ('Medium', '6928e2b9476ef12187c2892b986d7b7f86be7a7cc7f92d517cba3b3cece192b4',
     'config-medium-ko.woff2', .845, 68, (1870, 511, 0, 1372)),
    ('Bold', '3c926898801c5ef97af081151566f7038ac529de88c77d212ea5f2037309dad2',
     'config-bold-ko.woff2', .83, 79, (1923, 519, 0, 1372)),
]

# CC is used for long social statuses and the season badge caption. Include
# the UI's vocabulary and Hangul compatibility jamo without adding a second
# full pair of 11,172-syllable fonts to every extension.
def ui_charset():
    src = Path(__file__).resolve().parents[1] / 'src'
    files = [*src.glob('ko/*.json'), *src.glob('*.json'), src / 'interface.css',
             *(src / f'{name}.js' for name in ('runtime', 'phrases', 'context', 'cards'))]
    chars = {chr(code) for code in range(0x3131, 0x318F)}
    for path in files:
        chars.update(re.findall('[가-힣]', path.read_text(encoding='utf-8')))
    return chars


def build_condensed(data, weight, scale, lift, chars):
    # Measured CC/C advance ratio in both weights is ~0.804. Both cap
    # heights are 0.67 em. Match CC's 975/-255 line box in the Korean em.
    output = f'config-condensed-{weight.lower()}-ko.woff2'
    build(data, 'StackConfigCondensedKR' + weight, output,
          (scale * .804, 0, 0, scale, 0, lift), (1997, 522, 0, 1372), charset=chars)
    print(output)


if __name__ == '__main__':
    chars = ui_charset()
    for weight, expected, output, scale, lift, metrics in faces:
        name = 'PretendardJP-' + weight + '.woff2'
        data = (Path(argv[1]) / name).read_bytes() if len(argv) > 1 else urlopen(base + name, timeout=60).read()
        if sha256(data).hexdigest() != expected:
            raise ValueError('Unexpected font: ' + name)
        build(data, 'StackConfigKR' + weight, output, (scale, 0, 0, scale, 0, lift), metrics)
        print(output)
        build_condensed(data, weight, scale, lift, chars)
