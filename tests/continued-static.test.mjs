import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';

const script = { path: join(import.meta.dirname, '../dist/chrome/translate.js') };

test('translates Zen, revive and raw-input labels only at their display locations', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ offline: true });
    await page.setContent(
        '<style>#zen_panel::before, #other::before {content:"ZEN"}</style>' +
        '<div id="zen_panel"><div id="zen_panel_content"></div></div><div id="other"></div>' +
        '<div id="waterfall"><div><p>GOODBYE.<br><span>you can no longer revive</span></p></div></div>' +
        '<span id="rawinput_state">on</span><aside><p>GOODBYE.</p><span>on</span><span>off</span></aside>');
    const detail = await page.$('#waterfall span');
    await page.addScriptTag(script);
    const before = el => getComputedStyle(el, '::before').content;
    assert.equal(await page.locator('#zen_panel').evaluate(before), '"젠"');
    assert.equal(await page.locator('#other').evaluate(before), '"ZEN"');
    assert.equal(await page.innerText('#waterfall p'), '작별이에요.\n더 이상 부활할 수 없어요');
    assert.ok(await detail.evaluate(el => el.isConnected));
    const state = page.locator('#rawinput_state');
    assert.equal(await state.textContent(), '켬');
    await state.evaluate(el => { el.textContent = 'off'; });
    assert.equal(await state.textContent(), '끔');
    assert.deepEqual(await page.locator('aside > *').allTextContents(), ['GOODBYE.', 'on', 'off']);
});

test('translates new system notices while preserving direct messages and the official URL', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ offline: true });
    await page.setContent('<div id="notifications"></div>');
    await page.addScriptTag(script);
    const messages = [
        'you did a thing!',
        'this replay is outdated and may not play properly',
        'your keybinds were reset due to an update. please re-enter them!',
        'your session is being hijacked! DO NOT LOG IN. please make sure you are on https://tetr.io/! if you are, please check your device against malware.',
    ];
    await page.locator('#notifications').evaluate((container, messages) => {
        for (const text of messages) {
            for (const kind of ['notification', 'notification snotifydm']) {
                const notice = document.createElement('div');
                notice.className = kind;
                notice.appendChild(document.createElement('p')).textContent = text;
                container.append(notice);
            }
        }
    }, messages);
    const [achievement, replay, controls, warning] =
        await page.locator('#notifications .notification:not(.snotifydm) > p').allTextContents();
    assert.equal(achievement, '뭔가 해냈어요!');
    assert.match(replay, /이전 버전.+제대로 재생되지 않을 수/);
    assert.match(controls, /초기화.+다시 지정/);
    assert.match(warning, /세션 탈취.+절대 로그인하지 마세요.+https:\/\/tetr\.io\/ .+악성 코드.+검사/);
    assert.deepEqual(await page.locator('#notifications .snotifydm > p').allTextContents(), messages);
});

test('the two Escape Artist criteria stay distinct and the hidden cards use the original mod names', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ offline: true });
    const mods = '"Double Hole Garbage", "Messier Garbage" and "All-Spin" mods';
    const criteria = [
        'garbage lines cleared using Spins while using the ' + mods,
        'highest floor discovered while using the ' + mods,
        'highest floor discovered with the reversed "Volatile Garbage" mod',
        'highest floor discovered with the reversed "New Mod" mod',
        'Reach floor 3 in all eight reversed mods',
        'Type a message containing "gg" within 10 seconds after spectating a Quick Play world record being broken',
    ];
    await page.setContent('<div class="achievement_info_name">GRAND AUDIENCE</div>' +
        '<div id="now_playing">GRAND AUDIENCE</div><aside>GRAND AUDIENCE</aside>' +
        criteria.map(text => '<div class="achievement_info_object">' + text + '</div>').join(''));
    await page.addScriptTag(script);
    const results = await page.locator('.achievement_info_object').allTextContents();
    assert.match(results[0], /스핀으로 지운 쓰레기 줄 수$/);
    assert.match(results[1], /도달한 최고층$/);
    assert.equal(results[2], '‘변덕스러운 쓰레기’ 카드를 뒤집어 도달한 최고층');
    assert.equal(results[3], criteria[3]);
    assert.match(results[4], /8종으로 각각 3층/);
    assert.match(results[5], /관전하고 10초 안에 “gg”/);
    assert.equal(await page.textContent('.achievement_info_name'), '역사의 증인');
    assert.deepEqual(await page.locator('#now_playing, aside').allTextContents(), ['GRAND AUDIENCE','GRAND AUDIENCE']);
});
