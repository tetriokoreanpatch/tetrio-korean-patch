import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { compileFunction } from 'node:vm';

const read = file => readFile(new URL('../' + file, import.meta.url), 'utf8');

export async function desktopFilter({ ui, png, fnt }) {
    const [game, data, validator, updater, runtime, font] = await Promise.all([
        read('src/game.js'), read('plus/catalog-v1.json'), read('src/plus-validate.js'),
        read('src/plus-update.js'), read('src/plus-runtime.js'), read('TETRIO_KOFONT_GENERATOR/output/hun.fnt'),
    ]);
    const codes = [...font.matchAll(/^char\s+id=\s*(\d+)/gm)].map(match => Number(match[1]));
    const builtin = JSON.parse(data);
    const check = compileFunction(validator + '\nreturn validKoreanCatalog;', ['require'])(createRequire(import.meta.url));
    if (Buffer.byteLength(data) > 1024 * 1024 || !check(builtin, builtin, new Set(codes))) {
        throw Error('PLUS 내장 사전과 HUN 글꼴을 확인하세요.');
    }
    const head = ui.indexOf('const TRANSLATIONS =');
    const tail = ui.indexOf('const fontFace =');
    const end = game.indexOf('// GitHub Pages loader');
    const slot = '// @game-strings';
    if (head < 0 || tail <= head || end < 0 || !game.slice(0, end).includes(slot)) {
        throw Error('UI 또는 게임 번역의 사전 경계를 확인하세요.');
    }
    const vars = { builtin, uiHead: ui.slice(0, head), uiTail: ui.slice(tail), png, fnt };
    return [
        ...Object.entries(vars).map(([name, value]) => 'const ' + name + ' = ' + JSON.stringify(value) + ';'),
        'const glyphs = new Set(' + JSON.stringify(codes) + ');',
        game.slice(0, end).replace(slot, 'const { counters, effects, floors, units, prompts, headers } = currentGame;'),
        validator, updater, runtime,
    ].join('\n');
}
