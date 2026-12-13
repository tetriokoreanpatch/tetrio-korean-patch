"""Build output/hun.{fnt,png} from the original HUN atlas and tetrioplus.js."""
import re
from pathlib import Path

import numpy as np
from fontTools.ttLib import TTFont
from PIL import Image, ImageFont
from scipy.ndimage import distance_transform_edt

ROOT = Path(__file__).resolve().parent
FONT = ROOT / "BMHANNAAir_ttf.ttf"
SIZE = 1024
CELL = 52
CENTER_Y = 20  # HUN의 대문자는 y=0..40에 그려집니다.
SPREAD = 3.5
SCALE = 9  # 홀수 배율이면 픽셀 중심을 정확히 샘플링할 수 있습니다.


def game_characters():
    source = (ROOT.parent / "tetrioplus.js").read_text(encoding="utf-8")
    # 개발자용 주석과 네트워크 오류 문구는 게임에 그리지 않습니다.
    game = source.split("// GitHub Pages loader", 1)[0]
    game = re.sub(r"^\s*//.*", "", game, flags=re.MULTILINE)
    chars = sorted(set(re.findall("[가-힣]", game)))
    with TTFont(FONT) as font:
        cmap = font.getBestCmap()
        missing = {ord(c) for c in chars if ord(c) not in cmap or not font['glyf'][cmap[ord(c)]].numberOfContours}
    if not chars or missing:
        raise ValueError("한글 글리프를 확인하세요: " + "".join(map(chr, sorted(missing))))
    return chars


def glyph_sdf(font, char):
    mask = font.getmask(char, mode="L")
    ink = Image.frombytes("L", mask.size, bytes(mask)).crop(mask.getbbox())
    advance = round(font.getlength(char) / SCALE)
    xoffset = (advance - CELL) // 2
    side = CELL * SCALE
    x = round((advance / 2 - xoffset) * SCALE - ink.width / 2)
    y = (side - ink.height) // 2
    if min(x, y, side - x - ink.width, side - y - ink.height) < 4 * SCALE:
        raise ValueError(f"{char}: SDF 여백이 부족합니다.")
    canvas = Image.new("L", (side, side))
    canvas.paste(ink, (x, y))
    inside = np.asarray(canvas) >= 128

    # 픽셀 중심 간의 거리를 경계까지의 거리로 바꾸고, HUN 셰이더의
    # ±3.5px 범위를 알파 0..255로 매핑합니다. 윤곽은 알파 0.5입니다.
    distance = distance_transform_edt(inside) - distance_transform_edt(~inside)
    d = distance[SCALE // 2::SCALE, SCALE // 2::SCALE]
    d = (d - np.sign(d) * 0.5) / SCALE
    alpha = np.rint(np.clip(0.5 + d / (2 * SPREAD), 0, 1) * 255).astype(np.uint8)
    return Image.fromarray(alpha), advance, xoffset


def cells(original):
    for y in range(0, SIZE - CELL + 1, CELL):
        left = original.width if y < original.height else 0
        for x in range(left, SIZE - CELL + 1, CELL):
            yield x, y


def build():
    original = Image.open(ROOT / "hun.png").convert("RGBA")
    source = (ROOT / "hun.fnt").read_text(encoding="utf-8")
    lines = [line.rstrip() for line in source.splitlines()]
    start = lines.index("kernings count=0")
    original_count = sum(line.startswith("char id=") for line in lines)
    chars = game_characters()
    slots = list(cells(original))
    if len(chars) > len(slots):
        raise ValueError(f"한글 {len(chars)}자에 필요한 공간이 부족합니다. SIZE를 늘려 주세요.")

    # 한나체 Air를 51px로 그리면 일반적인 받침 글자의 높이가 40px입니다.
    font = ImageFont.truetype(str(FONT), 51 * SCALE, layout_engine=ImageFont.Layout.BASIC)
    atlas = Image.new("L", (SIZE, SIZE))
    atlas.paste(original.getchannel("A"), (0, 0))
    new_rows = []
    for char, (x, y) in zip(chars, slots):
        image, advance, xoffset = glyph_sdf(font, char)
        atlas.paste(image, (x, y))
        new_rows.append(
            f"char id={ord(char)} x={x} y={y} width={CELL} height={CELL} "
            f"xoffset={xoffset} yoffset={CENTER_Y - CELL // 2} xadvance={advance} page=0 chnl=0"
        )

    lines[0] = lines[0].replace("unicode=0", "unicode=1")
    lines[1] = re.sub(r"scaleW=\d+ scaleH=\d+", f"scaleW={SIZE} scaleH={SIZE}", lines[1])
    lines[3] = f"chars count={original_count + len(chars)}"
    lines[start:start] = new_rows

    # 원본은 투명한 검정과 알파가 다른 흰색만 사용하므로 팔레트로 무손실 저장합니다.
    atlas.putpalette([0, 0, 0] + [255] * (255 * 3))
    atlas.info["transparency"] = bytes(range(256))
    if atlas.crop((0, 0, *original.size)).convert("RGBA").tobytes() != original.tobytes():
        raise ValueError("원본 HUN 픽셀과 일치하지 않습니다.")
    output = ROOT / "output"
    output.mkdir(exist_ok=True)
    atlas.save(output / "hun.png", optimize=True)
    (output / "hun.fnt").write_bytes(("\n".join(lines) + "\n").encode("utf-8"))
    print(f"{SIZE}×{SIZE} HUN {original_count}자 + 한글 {len(chars)}자")


if __name__ == "__main__":
    build()
