import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';

test('uses diagnostic status translations only in the F8 panel', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ offline: true });
    await page.setContent(`
        <button>OK</button><span id="dirtyflag_gfx">OK</span>
        <span id="dirtyflag_net">RIBBON'D</span><span id="dirtyflag_client">DIRTY</span>`);
    await page.addScriptTag({ path: join(import.meta.dirname, '../dist/chrome/translate.js') });
    assert.equal(await page.textContent('button'), '확인');
    assert.equal(await page.textContent('#dirtyflag_gfx'), '정상');
    assert.equal(await page.textContent('#dirtyflag_net'), '재연결됨');
    assert.equal(await page.textContent('#dirtyflag_client'), '재시작 필요');
    await page.locator('#dirtyflag_gfx').evaluate(el => { el.textContent = 'DIRTY (medium)'; });
    assert.equal(await page.textContent('#dirtyflag_gfx'), '재시작 필요 (medium)');
});

test('localizes dynamic room, account and report text without replacing controls', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ offline: true });
    await page.setContent(`
        <div id="about_line">BY <a>osk</a></div>
        <div class="credit_title">ALUMNI</div>
        <div class="soundtest_root"><b>Queue......: </b><span>Track A</span></div>
        <div class="room_config_item room_config_spinner" id="game-presets" data-items="default,DEFAULT,default room">custom</div>
        <div id="diyusi_enemies"><h1>3 TARGETING YOU</h1></div>
        <div class="quickjoin">joining room <span>#PLAY</span></div>
        <div id="config_account_totp_tokens">you have <b>7</b>/8 recovery codes remaining.</div>
        <div id="electron_ota_info_right">Update from v2.0 to v<b>2.2</b></div>
        <div id="electron_ota_info_left">2.10 / 42.00 MiB downloaded</div>
        <div class="room_guide_addendum"></div>
        <div id="dialogs"></div>`);
    const count = await page.$('#config_account_totp_tokens b');
    await page.addScriptTag({ path: join(import.meta.dirname, '../dist/chrome/translate.js') });
    assert.equal(await page.textContent('#about_line'), '제작 osk');
    assert.equal(await page.textContent('.credit_title'), '이전 참여자');
    assert.equal(await page.textContent('.soundtest_root'), '대기열: Track A');
    const preset = page.locator('#game-presets');
    assert.equal(await preset.innerHTML(), 'custom');
    assert.equal(await preset.getAttribute('data-tetrio-ko-selection'), '사용자 지정');
    await preset.evaluate(el => { el.innerHTML = 'default'; });
    assert.equal(await preset.innerHTML(), 'default');
    assert.equal(await preset.getAttribute('data-tetrio-ko-selection'), '기본');
    await preset.evaluate(el => { el.firstChild.data = 'unknown'; });
    assert.equal(await preset.getAttribute('data-tetrio-ko-selection'), null);
    assert.equal(await page.textContent('#diyusi_enemies h1'), '3명이 나를 조준 중');
    assert.equal(await page.textContent('.quickjoin'), '#PLAY 방에 입장 중');
    const quickJoin = page.locator('.quickjoin');
    for (const [action, expected] of [['opening replay', '리플레이 PLAY 여는 중'], ['supporting', 'PLAY 님 후원 중']]) {
        await quickJoin.evaluate((node, action) => {
            node.innerHTML = action + ' <span></span>';
            node.querySelector('span').textContent = 'PLAY';
        }, action);
        assert.equal(await quickJoin.textContent(), expected);
        assert.equal(await quickJoin.locator('span').textContent(), 'PLAY');
    }
    await count.evaluate(node => { node.textContent = '6'; });
    assert.equal(await page.textContent('#config_account_totp_tokens'), '복구 코드 8개 중 6개 남았어요.');
    assert.equal(await page.textContent('#electron_ota_info_right'), 'v2.0에서 v2.2 버전으로 업데이트');
    assert.equal(await page.textContent('#electron_ota_info_left'), '2.10 / 42.00 MiB 다운로드 완료');

    const guide = page.locator('.room_guide_addendum');
    await guide.evaluate(node => {
        node.textContent = 'you just joined ROYALE - you will spectate the next game in this lobby. please wait for the current game to finish. feel free to spectate or play ZEN while waiting!';
    });
    assert.match(await guide.textContent(), /^로얄에 참여했어요\..+다음 게임을 관전해요\./);
    await guide.evaluate(node => {
        node.textContent = 'you just created an online game - the game will start whenever you press START. good luck!';
    });
    assert.match(await guide.textContent(), /^온라인 방을 만들었어요\. 시작 버튼을/);

    const scenarios = [
        ['joined ROYALE', 'the next game will start automatically. please wait just a moment longer!', '자동으로 시작'],
        ['joined an online game', 'the next game will start automatically.  please wait just a moment longer!', '자동으로 시작'],
        ['joined an online game', 'the HOST can start the game once two players are in the room (and not spectating)!', '방장이 게임을 시작'],
        ['created an online game', 'you can start the game once two players are in the room (and not spectating)!', '직접 게임을 시작'],
        ['joined an online game', 'the game will start whenever the HOST presses START. good luck!', '방장이 시작 버튼을'],
    ];
    for (const [action, message, expected] of scenarios) {
        await guide.evaluate((node, value) => { node.textContent = value; }, `you just ${action} - ${message}`);
        const result = await guide.textContent();
        assert.ok(result.includes(expected), result);
        assert.doesNotMatch(result, /[a-z]/i);
    }

    await page.locator('#dialogs').evaluate(node => {
        node.innerHTML = `<div class="oob_modal ban_modal"><h1>REPORT PLAY for CHEATING</h1>
            <p>please explain briefly why you are reporting PLAY for CHEATING to the TETR.IO moderators below. repeatedly placing false reports may result in a ban.<br><textarea>PLAY</textarea></p></div>`;
    });
    assert.equal(await page.textContent('#dialogs h1'), 'PLAY 님 신고 · 부정행위');
    assert.match(await page.textContent('#dialogs p'), /^PLAY 님을 신고.+부정행위.+허위 신고/);
    assert.equal(await page.inputValue('#dialogs textarea'), 'PLAY');
});
