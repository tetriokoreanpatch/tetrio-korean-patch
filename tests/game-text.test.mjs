import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../tetrioplus.js', import.meta.url), 'utf8');
const translate = runInNewContext(source + '\ntranslateGame', { createRewriteFilter() {} });

test('counter keys, unrelated tables and unknown labels survive reordering', () => {
    const code = [
        'class Hud { static DisplayCounters = {kills_duo:"KO\'s", future:"speed",timer:"time",spp:"score"}; }',
        'Hud.DisplayCountersList = Object.keys(Hud.DisplayCounters);',
        'const options = {timer:"time",spp:"score"};',
        '({counters:Hud.DisplayCounters,keys:Hud.DisplayCountersList,options})',
    ].join('\n');
    const result = runInNewContext(translate(code));
    assert.deepEqual({ ...result.counters }, { kills_duo: 'KO 수', future: 'speed', timer: '시간', spp: '점수' });
    assert.deepEqual([...result.keys], ['kills_duo', 'future', 'timer', 'spp']);
    assert.deepEqual({ ...result.options }, { timer: 'time', spp: 'score' });
});

test('renamed countdown, combo, faults and ticker variables resolve in their own scope', () => {
    const code = translate([
        'board.fx($round.stride?"countdown_stride":"countdown").create("GO!");',
        'board.fx("combo").create(score2.stats.combo-1+" \\fc3COMBO");',
        'hud.UpdateCounterSubtitle("finesse",`${play$.finesse.faults} fault${1===play$.finesse.faults?"":"s"}`);',
        'hud._ticker.text=`${active} \\fc3PLAYING NOW`;',
    ].join('\n'));
    for (const stride of [true, false]) {
        const seen = [];
        const hud = {
            UpdateCounterSubtitle: (key, value) => seen.push([key, value]),
            _ticker: {},
        };
        const faults = stride ? 1 : 7;
        runInNewContext(code, {
            board: { fx: name => ({ create: label => seen.push([name, label]) }) },
            hud, $round: { stride }, score2: { stats: { combo: 9 } },
            play$: { finesse: { faults } }, active: 15,
        });
        assert.deepEqual(seen, [
            stride ? ['countdown_stride', '고!'] : ['countdown', '시작!'],
            ['combo', '8 \fc3콤보'],
            ['finesse', '실수 ' + faults + '개'],
        ]);
        assert.equal(hud._ticker.text, '15\fc3명 플레이 중');
    }
});

test('the floor number, lookup and text size escapes survive changed variable names', () => {
    const code = translate([
        'const names=["","HALL OF BEGINNINGS","THE HOTEL","NEW AREA"];',
        'row.topText.text=`floor ${index+1}`;',
        'board.fx("timeleft").create(`\\fc3FLOOR \\fc9${floor$}\\f3\\n\\n${names[floor$]}`);',
    ].join('\n'));
    const row = { topText: {} };
    const board = { fx: () => ({ create: text => { row.label = text; } }) };
    runInNewContext(code, { row, board, index: 1, floor$: 2 });
    assert.equal(row.topText.text, '2층');
    assert.equal(row.label, '\fc92\fc4층\f3\n\n호텔');
    runInNewContext(code, { row, board, index: 2, floor$: 3 });
    assert.equal(row.label, '\fc93\fc4층\f3\n\nNEW AREA');
});

test('only elapsed time labels change, including singular and rounded seconds', () => {
    const code = [
        'function elapsed(sec){const years=Math.floor(sec/31536000),mins=Math.floor(sec/60);',
        'return years>1?`${years} years`:mins>1?`${mins} minutes`:sec>1?`${Math.floor(sec)} seconds`:1===sec?`${sec} second`:"an instant"}',
        'elapsed',
    ].join('\n');
    const elapsed = runInNewContext(translate(code));
    assert.deepEqual([0, 1, 5.3, 180, 63072000].map(elapsed), ['방금', '1초', '5초', '3분', '2년']);
});

test('non-display data and unknown render shapes remain byte-identical', () => {
    const code = [
        'telemetry.create("GO!"); telemetry.create("ready"); telemetry.create("SINGLE");',
        'record({type:"SINGLE",result:"CLEAR!",event:"REVIVED!",timer:"time"});',
        'send(`${value} seconds`,`floor ${i+1}`,`${count} \\fc3PLAYING NOW`);',
        'number.toLocaleString("en-US"); date.toLocaleString();',
        'board.fx(timer()?"countdown_stride":"countdown").create("GO!");',
        'other.UpdateCounterSubtitle("score",`${t.finesse.faults} fault${1===t.finesse.faults?"":"s"}`);',
        'new Renderer.Text("BLIGHTED",{font:fonts.get("custom")});',
    ].join('\n');
    assert.equal(translate(code), code);
});

test('quoted Zenith combo names match the corresponding achievements', () => {
    const read = name => JSON.parse(readFileSync(new URL('../src/ko/' + name + '.json', import.meta.url), 'utf8'));
    const combos = read('zenith');
    const achievements = read('achievements');
    for (const name of [
        'A MODERN CLASSIC', 'DEADLOCK', 'DIVINE MASTERY', "EMPEROR'S DECADENCE",
        'SWAMP WATER', 'SWAMP WATER LITE', 'THE CON ARTIST', 'THE ESCAPE ARTIST',
        'THE GRANDMASTER', 'THE STARVING ARTIST',
    ]) {
        assert.ok(achievements[name], name);
        assert.equal(combos['"' + name + '"'], '"' + achievements[name] + '"', name);
    }
});

test('both L/J prompt displays preserve piece choices and line breaks', () => {
    const code = translate('[this._prompts[0].label.toUpperCase(),this._activePrompt.label.toLowerCase()]');
    for (const [label, expected] of [
        ['Clear 2 Triples\nusing L or J-Pieces', 'L이나 J 블록으로\n트리플 2번 하기'],
        ['Clear a Triple\nusing an L or J-Piece', 'L이나 J 블록으로\n트리플 하기'],
        ['Clear Garbage\nusing a L/J-Spin', 'L/J-스핀으로\n쓰레기 줄 지우기'],
        ['Clear an L/J-Spin', 'L/J-스핀 하기'],
        ['Clear an L/J-Spin Triple', 'L/J-스핀 트리플 하기'],
        ['Clear two L/J-Spin\nDoubles consecutively', 'L/J-스핀 더블을\n연속으로 두 번 하기'],
        ['Perform 2\nS/Z/L/J-Spins', 'S, Z, L, J 블록으로\n스핀 2번 하기'],
    ]) {
        const prompt = Object.freeze({ label });
        const result = runInNewContext(code, { _prompts: [prompt], _activePrompt: prompt });
        assert.deepEqual([...result], [expected, expected.toLowerCase()], label);
    }
});

test('timeleft player counts keep the size escape before the Korean counter', () => {
    const board = { fx: () => ({ create: text => text }) };
    for (const count of [100, 30, 10]) {
        const code = 'board.fx("timeleft").create("' + count + ' \\fc3PLAYERS LEFT")';
        assert.equal(runInNewContext(translate(code), { board }), count + '\fc3명 남음');
        const other = code.replace('timeleft', 'other');
        assert.equal(translate(other), other);
    }
});

test('effect tables keep line breaks, size resets and the piece placeholder', () => {
    const code = translate([
        '({tspins:{mini:"\\fc3MINI\\f5 %%PIECE%%-spin",normal:"%%PIECE%%-spin"},',
        'extra:{btb:"back-to-back",clear:"ALL\\nCLEAR",colorclear:"COLOR\\nCLEAR",zenlevel:"LEVEL\\nCOMPLETE"}})',
    ].join(''));
    const { tspins, extra } = runInNewContext(code);
    assert.equal(tspins.mini.replace('%%PIECE%%', 'T'), '\fc3미니\f5 T-스핀');
    assert.equal(tspins.normal.replace('%%PIECE%%', 'L'), 'L-스핀');
    assert.equal(extra.clear, '올\n클리어');
    assert.equal(extra.colorclear, '컬러\n클리어');
    assert.equal(extra.zenlevel, '레벨\n완료');
});

test('HUD effects preserve numbered countdowns, multipliers and dynamic totals', () => {
    const code = translate([
        'board.fx("timeleft").create("60\\f3S LEFT");',
        'board.fx("timeleft").create("30\\f3S LEFT");',
        'board.fx("clutch").create(`CLUTCH \\fc3X\\f5${this.S.clutchCount}`);',
        'hud.text=options.b2bcharging&&total>=3?"B2B \\fc3X":`B2B \\fc3X\\f5${total}`;',
    ].join('\n'));
    for (const b2bcharging of [true, false]) {
        const seen = [];
        const hud = {};
        const board = { fx: () => ({ create: text => seen.push(text) }) };
        runInNewContext(code, { board, hud, S: { clutchCount: 11 }, options: { b2bcharging }, total: 7 });
        assert.deepEqual(seen, ['60\f3초 남았습니다', '30\f3초 남았습니다', '클러치 \fc3X\f511']);
        assert.equal(hud.text, b2bcharging ? '백투백 \fc3X' : '백투백 \fc3X\f57');
    }
});

function hudClass(name, field, constructor, target = field) {
    return 'hud.generic.ns.' + name + '=class extends Base{create(){this.' + field +
        '=new Draw2.' + constructor + '(this.options.texture' + (constructor === 'Sprite' ? '' : ',1') +
        ');this.parent.H.tintables.push(this.' + target + ')}};';
}

test('HUD constructors pass the matching Korean title and registered sprite to the renderer', () => {
    // Replace only canvas painting to observe the callback installed by the game filter.
    const instrument = runInNewContext(source +
        '\nkoreanQueueLabels = labels => (sprite, renderer, key) => draw(sprite, renderer, labels[key]);\ntranslateGame',
        { createRewriteFilter() {} });
    const input = hudClass('next', 'nsp', 'NineSlicePlane') + hudClass('hold', 'nsp', 'NineSlicePlane') +
        hudClass('replaytag', 'spr', 'Sprite');
    const ns = {}, labels = [], tintables = [];
    const Draw2 = { NineSlicePlane: class {}, Sprite: class {} };
    class Base {
        options = { texture: {} };
        parent = { H: { tintables } };
    }
    runInNewContext(instrument(input), {
        hud: { generic: { ns } }, Draw2, Base,
        draw(sprite, renderer, label) {
            assert.equal(sprite, tintables.at(-1));
            assert.equal(renderer, Draw2);
            labels.push(label);
        },
    });
    for (const name of ['next', 'hold', 'replaytag']) new ns[name]().create();
    assert.deepEqual(labels, ['다음', '홀드', '리플레이']);
    assert.equal(translate(translate(input)), translate(input));
});

test('unknown HUD classes, constructors and mismatched sprite registrations stay untouched', () => {
    const input = [
        hudClass('preview', 'nsp', 'NineSlicePlane'),
        hudClass('next', 'nsp', 'Mesh'),
        hudClass('hold', 'nsp', 'Sprite'),
        hudClass('replaytag', 'spr', 'NineSlicePlane'),
        hudClass('hold', 'nsp', 'NineSlicePlane', 'spr'),
    ].join('');
    assert.equal(translate(input), input);
});

test('the same special name labels both clears and clutches, without translating unrelated strings', () => {
    const labels = JSON.parse(readFileSync(new URL('../src/game-ko/effects.json', import.meta.url)));
    const keys = 'VOID SINGLE DOUBLE TRIPLE QUAD PENTA HEXA HEPTA OCTA ENNEA DECA HENDECA DODECA TRIADECA TESSARADECA PENTEDECA HEXADECA HEPTADECA OCTADECA ENNEADECA EICOSA KAGARIS'.split(' ');
    const input = [
        'const table = {Strings:{cleartypes:' + JSON.stringify([...keys, 'UNKNOWN']) + '}};',
        'const songs = {cleartypes:["VOID","PENTA","KAGARIS"]};',
        'this.self.cm.constants=table;',
        'board.fx("clutch").create(`${this.self.cm.constants.Strings.cleartypes[this.S.clutchCount]} CLUTCH`);',
        'create("PENTA");',
        '({table,songs})',
    ].join('\n');
    for (let count = 2; count <= 10; count++) {
        const seen = [];
        const result = runInNewContext(translate(input), {
            self: { cm: {} }, S: { clutchCount: count },
            board: { fx: () => ({ create: label => seen.push(label) }) }, create: value => seen.push(value),
        });
        assert.deepEqual([...result.table.Strings.cleartypes], [...keys.map(k => labels[k]), 'UNKNOWN']);
        assert.deepEqual([...result.songs.cleartypes], ['VOID','PENTA','KAGARIS']);
        assert.deepEqual(seen, [labels[keys[count]] + ' 클러치', 'PENTA']);
    }
});

test('moving and cropped queue frames are not replaced, even when the source shape matches', () => {
    let fontRequests = 0;
    const localize = runInNewContext(source + '\nkoreanQueueLabels({NEXT:"다음"})', {
        createRewriteFilter() {}, document: { fonts: { check() { fontRequests++; return true; } } },
    });
    for (const extra of [{rotate:2}, {trim:{}}, {destroyed:true}, {animated:true}]) {
        const texture = {baseTexture:{valid:true}, ...extra};
        const sprite = {texture, ...(extra.animated && {textures:[texture, {}]})};
        localize(sprite, {}, 'NEXT');
        assert.equal(sprite.texture, texture);
    }
    assert.equal(fontRequests, 0);
});

test('the queue waits for Korean fonts and never writes a delayed result to a different sprite frame', async () => {
    let resolve;
    const loaded = new Promise(fn => { resolve = fn; });
    let reads = 0;
    const localize = runInNewContext(source + '\nkoreanQueueLabels({NEXT:"다음"})', {
        createRewriteFilter() {}, document: { fonts: {
            check() { return false; }, load(font, text) {
                assert.equal(font, '64px HUN');
                assert.equal(text, '다음');
                return loaded;
            },
        } },
    });
    const make = () => ({texture:{baseTexture:{valid:true,get resource(){reads++;return null;}}}});
    const kept = make(), replaced = make(), destroyed = make();
    for (const sprite of [kept,replaced,destroyed]) localize(sprite, {}, 'NEXT');
    assert.equal(reads, 0);
    destroyed.destroyed = true;
    replaced.texture = {};
    resolve();
    await loaded;
    assert.equal(reads, 1);
});
