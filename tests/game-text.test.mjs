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
        assert.equal(hud._ticker.text, '15 \fc3명 플레이 중');
    }
});

test('the floor number, lookup and color escapes survive changed variable names', () => {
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
