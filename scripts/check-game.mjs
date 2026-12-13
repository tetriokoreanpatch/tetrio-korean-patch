// npm run build 이후 node scripts/check-game.mjs /path/to/tetrio.js
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { parse } from 'acorn';

if (process.argv.length !== 3) {
    console.error('사용법: node scripts/check-game.mjs <로컬 tetrio.js 경로>');
    process.exit(1);
}

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const catalog = async name => JSON.parse(await read('src/game-ko/' + name + '.json'));
const counters = await catalog('counters');
const effects = await catalog('effects');
const prompts = await catalog('prompts');
const headers = await catalog('headers');

// 저장소에서 빌드한 변환 함수만 실행한다. 클라이언트는 전후 모두 문자열로 분석한다.
const patch = await read('tetrioplus.js');
const end = patch.indexOf('function registerKoreanFilters(');
assert.ok(end > 0, '먼저 npm run build를 실행하세요.');
const localFilter = patch.slice(0, end);
const translate = runInNewContext(localFilter + '\ntranslateGame');
const original = await readFile(process.argv[2], 'utf8');
const translated = translate(original);
assert.ok(original.includes('res/font/hun.fnt'), '게임 글꼴 경로 변경');
assert.ok(translate(translated) === translated, '두 번째 변환에서 게임 코드가 다시 변경됨');

const panels = { next: 'NEXT', hold: 'HOLD', replaytag: 'REPLAY' };
function inspect(source) {
    const tables = new Map();
    const hooks = [];
    const playerMessages = [];
    const text = node => source.slice(node.start, node.end);
    const name = node => node?.name ?? node?.value;
    function record(key, value) {
        assert.ok(!tables.has(key), '중복된 게임 정의 ' + key);
        tables.set(key, value);
    }
    function visit(node) {
        const assignment = node.type === 'AssignmentExpression';
        const key = assignment ? name(node.left.property) : name(node.key);
        const value = assignment ? node.right : node.value;
        if (key === 'DisplayCounters') {
            assert.equal(value.type, 'ObjectExpression', '카운터 테이블 형식 변경');
            record(key, value.properties.map(p => [name(p.key), p.value.value]));
        } else if (key === 'Strings' && value?.type === 'ObjectExpression') {
            const names = value.properties.find(p => name(p.key) === 'cleartypes');
            if (names) {
                assert.equal(names.value.type, 'ArrayExpression', '클리어 표 형식 변경');
                record('cleartypes', names.value.elements.map(n => n.value));
            }
        } else if (key === 'zenithRevivePrompts') {
            assert.equal(value.type, 'ArrayExpression', '부활 과제 형식 변경');
            record(key, value.elements.map(row => row.elements?.[3]?.value));
            record('promptSource', text(value));
        } else if (assignment && Object.hasOwn(panels, key) && value.type === 'ClassExpression'
            && text(node.left.object).endsWith('.generic.ns')) {
            record(key, text(value));
        }
        if (node.type === 'VariableDeclarator' && ['__tetrioKoQueue', '__tetrioKoPrompts'].includes(node.id.name)) {
            record(node.id.name, JSON.parse(text(node.init.arguments.at(-1))));
        }
        if (node.type === 'CallExpression') {
            if (node.callee.name === '__tetrioKoQueue') hooks.push(node.arguments.at(-1)?.value);
            const fx = node.callee.object;
            if (name(node.callee.property) === 'create' && name(fx?.callee?.property) === 'fx'
                && fx.arguments[0]?.value === 'timeleft') {
                const label = node.arguments[0]?.value;
                if (typeof label === 'string' && /PLAYERS LEFT|명 남음/.test(label)) playerMessages.push(label);
            }
        }
        for (const child of Object.values(node)) {
            if (Array.isArray(child)) {
                for (const item of child) if (item?.type) visit(item);
            } else if (child?.type) visit(child);
        }
    }
    visit(parse(source, { ecmaVersion: 'latest' }));
    function get(key) {
        assert.ok(tables.has(key), '게임 정의를 찾지 못함 ' + key);
        return tables.get(key);
    }
    return { get, hooks, playerMessages };
}

const before = inspect(original);
const after = inspect(translated);
function korean(dictionary, key) {
    assert.ok(Object.hasOwn(dictionary, key) && /[가-힣]/.test(dictionary[key]), '번역 누락 ' + JSON.stringify(key));
    return dictionary[key];
}

const entries = before.get('DisplayCounters');
assert.ok(entries.length, '카운터가 비어 있음');
assert.deepEqual(after.get('DisplayCounters'), entries.map(([k, v]) => [k, korean(counters, v)]),
    '카운터 키·순서 또는 표시 번역이 일치하지 않음');

// 배열 인덱스는 게임 규칙입니다. 번역 과정에서 정렬하거나 줄 수를 덧붙이지 않습니다.
const clears = before.get('cleartypes');
assert.ok(clears.length >= 22 && clears[0] === 'VOID' && clears[21] === 'KAGARIS', '특수 클리어 위치 변경');
assert.deepEqual(after.get('cleartypes'), clears.map(key => korean(effects, key)), '클리어 이름 또는 순서 불일치');
const references = source => source.match(/\.Strings\.cleartypes\[[^\]]+\]/g) ?? [];
assert.ok(references(original).some(site => site.includes('.clutchCount')), '클러치의 클리어 이름 참조 변경');
assert.deepEqual(references(original), references(translated), '클리어 조건 또는 참조 변경');

// 원래 과제 표는 그대로 두고 표시할 때만 번역 사전을 참조해야 한다.
const labels = before.get('zenithRevivePrompts');
assert.ok(labels.length, '부활 과제 목록이 비어 있음');
assert.ok(before.get('promptSource') === after.get('promptSource'), '원본 부활 과제가 변경됨');
const lookup = after.get('__tetrioKoPrompts');
for (const label of labels) assert.equal(lookup[label], korean(prompts, label), '부활 과제 번역 불일치 ' + label);
const sites = source => source.match(/this\.(?:_prompts\[\d+\]|_activePrompt)\.label\.to(?:Upper|Lower)Case\(\)/g) ?? [];
const uses = sites(original);
assert.ok(uses.some(s => s.startsWith('this._prompts[')) && uses.some(s => s.startsWith('this._activePrompt.')),
    '두 종류의 부활 과제 표시 지점을 확인하세요.');
assert.equal(sites(translated).length, 0, '원문 그대로 표시되는 부활 과제가 있음');
const restored = translated.replace(/\(__tetrioKoPrompts\[(this\.(?:_prompts\[\d+\]|_activePrompt)\.label)\] \?\? \1\)/g, '$1');
assert.deepEqual(sites(restored), uses, '부활 과제 렌더링 지점 또는 원문 대체 처리 변경');

assert.deepEqual(after.get('__tetrioKoQueue'), headers, '헤더 번역 사전 불일치');
assert.deepEqual(after.hooks.sort(), Object.values(panels).sort(), '보드 헤더 호출 누락 또는 중복');
for (const [type, key] of Object.entries(panels)) {
    korean(headers, key);
    const body = before.get(type);
    const sprite = body.match(/this\.(\w+)=new ([\w$]+)\.(?:NineSlicePlane|Sprite)\(this\.options\.texture[,)]/);
    assert.ok(sprite, '보드 헤더 렌더러 변경 ' + key);
    const call = ',__tetrioKoQueue(this.' + sprite[1] + ',' + sprite[2] + ',"' + key + '")';
    const patched = after.get(type);
    assert.ok(patched.includes(call) && patched.replace(call, '') === body, '헤더 적용 위치 불일치 ' + key);
}

assert.ok(before.playerMessages.length, '잔여 인원 안내를 찾지 못함');
const remaining = before.playerMessages.map(label => {
    const match = label.match(/^(\d+) \fc3PLAYERS LEFT$/);
    assert.ok(match, '잔여 인원 원문 형식 변경');
    return match[1] + '\fc3명 남음';
});
assert.deepEqual(after.playerMessages, remaining, '잔여 인원 숫자·색상 또는 번역 변경');

// 글꼴 생성기와 동일하게 주석과 배포용 로더를 제외한 한글을 검사한다.
const font = await read('TETRIO_KOFONT_GENERATOR/output/hun.fnt');
const glyphs = new Set();
for (const row of font.matchAll(/^char id=(\d+)\s+.*?width=(\d+)\s+height=(\d+)/gm)) {
    const char = String.fromCodePoint(Number(row[1]));
    if (char === ' ' || (Number(row[2]) && Number(row[3]))) glyphs.add(char);
}
const hangul = new Set(localFilter.replace(/^\s*\/\/.*$/gm, '').match(/[가-힣]/g));
assert.ok(hangul.size, '게임용 한글 없음');
// 과제에는 영문 조각 이름과 숫자도 들어가며, 클라이언트가 대소문자를 바꾼다.
const hud = [...after.get('DisplayCounters').map(([, text]) => text), ...labels.map(key => lookup[key]),
    ...after.get('cleartypes'), ...remaining.map(text => text.replace('\fc3', ''))].join('');
const required = new Set([...hangul, ...hud.toUpperCase(), ...hud.toLowerCase()]);
const missing = [...required].filter(c => c !== '\n' && !glyphs.has(c));
assert.equal(missing.length, 0, '게임 글꼴에 없는 글자 ' + missing.join(''));

console.log(JSON.stringify({
    syntax: 'ok', clearNames: clears.length, counters: entries.length, prompts: labels.length, promptSites: uses.length,
    headers: after.hooks, remainingPlayers: remaining.length, hangul: hangul.size, missing,
}, null, 2));
