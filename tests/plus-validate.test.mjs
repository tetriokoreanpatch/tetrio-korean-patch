import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const load = path => JSON.parse(read(path));
const validate = runInNewContext(read('src/plus-validate.js') + '\nvalidKoreanCatalog', { require: createRequire(import.meta.url) });
const glyphs = new Set([...read('TETRIO_KOFONT_GENERATOR/output/hun.fnt').matchAll(/^char id=(\d+)/gm)].map(m => Number(m[1])));
const ui = {};
for (const file of readdirSync(new URL('src/ko/', root)).sort()) {
    if (file.endsWith('.json') && file !== 'tooltips.json') Object.assign(ui, load('src/ko/' + file));
}
const groups = ['counters', 'effects', 'floors', 'units', 'prompts', 'headers'];
const builtin = {
    ui, tooltips: load('src/ko/tooltips.json'), context: load('src/context-ko.json'),
    game: Object.fromEntries(groups.map(group => [group, load('src/game-ko/' + group + '.json')])),
};
function catalog(change = () => {}) {
    const data = structuredClone(builtin);
    change(data);
    const revision = createHash('sha256').update(JSON.stringify(data)).digest('hex');
    return { schema: 1, revision, ...data };
}
const valid = data => validate(data, builtin, glyphs);

test('the real catalog and bitmap font pass, including little hearts, placeholders and game controls', () => {
    assert.ok(glyphs.size > 0);
    assert.ok(valid(catalog()));
    assert.ok(valid(catalog(d => {
        d.ui['ANOTHER LABEL'] = '새 문구';
        d.tooltips['Another hint'] = '새로운 설명';
        d.game.counters.hold = '블록';
        d.context.HOLD[Object.keys(d.context.HOLD)[0]] = '홀드 중';
    })));
});

test('schema and digest must describe the exact catalog', () => {
    const good = catalog();
    for (const data of [null, [], 0, 'text', {}, { ...good, schema: '1' }, { ...good, extra: true },
        { ...good, revision: '0'.repeat(64) }, { ...good, revision: 1 }, { ...good, revision: good.revision + 'x' }]) {
        assert.equal(valid(data), false);
    }
    good.ui['ANOTHER LABEL'] = '변경';
    assert.equal(valid(good), false);
});

test('trusted source keys cannot disappear or acquire new selectors or game fields', () => {
    for (const change of [
        d => delete d.ui[Object.keys(d.ui)[0]],
        d => delete d.tooltips[Object.keys(d.tooltips)[0]],
        d => delete d.context.HOLD,
        d => { d.context.HOLD = {}; },
        d => { d.context.HOLD['body *'] = '전체'; },
        d => { d.context.NEW = d.context.HOLD; },
        d => { d.game.extra = {}; },
        d => { d.game.effects.NEW = '홀드'; },
        d => delete d.game.headers.HOLD,
    ]) assert.equal(valid(catalog(change)), false);
});

test('rejects malformed dictionaries, prototype names, markup, script delimiters and oversized entries', () => {
    for (const key of ['__proto__', 'constructor', 'prototype', 'toString', '', 'x'.repeat(513), '<img>']) {
        assert.equal(valid(catalog(d => { d.ui = { ...d.ui, [key]: '새 문구' }; })), false);
    }
    for (const value of [' ', [], null, false, 1, {}, '가'.repeat(513), '<img src=x>', '</script>', 'javascript:alert(1)',
        '\u202e', '\u0000', '\u2028', '\ud800', '\x60', '\\x22', '$' + '{name}']) {
        assert.equal(valid(catalog(d => { d.tooltips.NEW = value; })), false, JSON.stringify(value));
    }
    assert.equal(valid(catalog(d => { d.ui['<message deleted>'] = '<삭제된 메시지><svg>'; })), false);
    assert.equal(valid(catalog(d => { d.ui = []; })), false);
    assert.equal(valid(catalog(d => { Object.setPrototypeOf(d.ui, { inherited: 'x' }); })), false);
    const data = catalog();
    Object.defineProperty(data.game, 'headers', { get() { throw Error('accessor'); } });
    assert.equal(valid(data), false);
});

test('game labels cannot escape JavaScript, invent control tokens or request missing glyphs', () => {
    for (const change of [
        d => { d.game.counters.hold = '";alert(1);//'; },
        d => { d.game.units.day = '$' + '{Date.now()}'; },
        d => { d.game.headers.HOLD = '</script>'; },
        d => { d.game.effects.SINGLE = '싱글\\n'; },
        d => { d.game.effects['%%PIECE%%-spin'] = '스핀'; },
        d => { d.game.effects['ALL\\nCLEAR'] = '올\n클리어'; },
        d => { d.game.prompts['Clear a Quad'] = '쿼드\n하기'; },
        d => { d.game.floors['the hotel'] = '힣'; },
    ]) assert.equal(valid(catalog(change)), false);
    const limited = new Set(glyphs);
    limited.delete('홀'.codePointAt(0));
    assert.equal(validate(catalog(), builtin, limited), false);
    assert.equal(validate(catalog(), builtin), false);
});
