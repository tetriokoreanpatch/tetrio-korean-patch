import assert from 'node:assert/strict';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function fixture(t, html) {
    const page = await browser.newPage({ offline: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    t.after(async () => {
        await page.close();
        assert.deepEqual(errors, []);
    });
    await page.setContent(html);
    await page.addScriptTag({ path: join(import.meta.dirname, '../dist/chrome/translate.js') });
    return page;
}

test('preserves moderation details and copied IDs and distinguishes expiry from indefinite bans', async t => {
    const page = await fixture(t, `
        <div id="blocked_warning">
            <p class="modal_also">#1: ban id <span style="user-select: all"><span>BAN!</span>PLAY</span></p>
            <p>your account was blocked at 2025-03-01 17:05 for the following reason:</p>
            <p class="banreason">PLAY<span class="context">SEARCH</span></p>
            <p>this ban expires in 2 hours.</p>
        </div>
        <div id="banned_warning"><p>this ban will not expire.</p></div>
        <div id="dialogs"><div class="oob_modal ban_modal"><p id="warn"></p></div></div>
        <div class="notification"><img src="res/icon/silenced.svg"><p><b>HOME</b><br>this silence expires in 10분.</p></div>
        <div class="dm_chat_message"><p>this silence expires in 10분.</p></div>`);
    assert.deepEqual(await page.locator('#blocked_warning > p').allTextContents(), [
        '#1: 제재 ID BAN!PLAY', '2025-03-01 17:05에 다음 사유로 계정에 차단 조치가 적용됐어요.',
        'PLAYSEARCH', '제재 만료까지 2시간',
    ]);
    assert.equal(await page.textContent('#banned_warning p'), '이 제재는 만료되지 않아요.');
    // 실제 경고창도 바깥 p에 innerHTML을 할당해 하위 문단이 생깁니다.
    await page.locator('#warn').evaluate(el => {
        el.innerHTML = '</p><p class="modal_also">warning id PLAY</p><p>you were warned at 2026. 9. 2. for the following reason:</p><p class="banreason">HOME</p>';
    });
    assert.deepEqual(await page.locator('#warn > p:not(:empty)').allTextContents(), [
        '경고 ID PLAY', '2026. 9. 2.에 다음 사유로 경고를 받았어요.', 'HOME',
    ]);
    assert.equal(await page.textContent('.notification p'), 'HOME채팅 제한 만료까지 10분');
    assert.equal(await page.textContent('.dm_chat_message p'), 'this silence expires in 10분.');
});

test('retains the time element when a season timer changes and preserves order and profile numbers', async t => {
    const page = await fixture(t, `
        <div id="league_tltimer">SEASON 2 ENDS <b>2 DAYS FROM NOW</b></div>
        <div id="tetra_tltimer">SEASON 3 STARTED <b>방금 AGO</b></div>
        <div id="pair_ft">FT11</div>
        <div class="tetra_modal_record_league"><h5>4<span class="ms">/10 rating games</span></h5></div>
        <table class="order_listing_item"><tr><td>Description</td><td><i>PLAY</i></td></tr>
            <tr><td>Created</td><td>11/19/2026, 10:42 AM, 2 hours ago</td></tr>
            <tr><td>Last updated</td><td>11/19/2026, 12:42 PM, 방금 ago</td></tr></table>`);
    assert.equal(await page.textContent('#league_tltimer'), '시즌 2 종료까지 2일');
    assert.equal(await page.textContent('#tetra_tltimer'), '방금 시즌 3 시작');
    await page.locator('#league_tltimer').evaluate(el => {
        el.innerHTML = 'SEASON 2 ENDED <b>1 SECOND AGO</b>';
        el.querySelector('b').addEventListener('click', () => { el.dataset.clicked = 'yes'; });
    });
    assert.equal(await page.textContent('#league_tltimer'), '1초 전 시즌 2 종료');
    await page.locator('#league_tltimer b').click();
    assert.equal(await page.getAttribute('#league_tltimer', 'data-clicked'), 'yes');
    assert.equal(await page.textContent('#pair_ft'), '11선승제');
    assert.equal(await page.textContent('h5'), '4/10 배치 경기');
    assert.deepEqual(await page.locator('tr td:last-child').allTextContents(), [
        'PLAY', '11/19/2026, 10:42 AM, 2시간 전', '11/19/2026, 12:42 PM, 방금',
    ]);
});

test('distinguishes per-match duration, date, network diagnostics and untouched account fields', async t => {
    const warning = 'You are temporarily unable to enter matchmaking again ';
    const tail = '. Please take this time to solve any connection issues and/or get a fresh mindset.';
    const page = await fixture(t, `
        <div class="social_notification"><p>${warning}for <b>5 minutes</b>${tail}</p></div>
        <div class="notification snotify"><p>${warning}until <b>01/02/2027, 05:00</b>${tail}</p></div>
        <div id="dialogs"><div class="oob_modal"><h1>DELETING PLAY</h1><p><input id="account_delete" value="PLAY"></p></div>
        <div class="oob_modal"><p>you were logged out manually. please log back in again.<span id="networkerror_fault_indicator"></span></p>
        <p class="modal_also">SOCKET ID: HOME<br>WORKER: PLAY<br>SPOOL: ---</p></div></div>
        <div id="notifications"><div class="notification"><p>Xbox controller connected</p>
            <p>this replay contains one or more unknown options 7</p></div></div>
        <p id="other">DELETING PLAY</p>`);
    assert.match(await page.textContent('.social_notification p'), /^5분 동안 매치메이킹/);
    assert.match(await page.textContent('.snotify p'), /^01\/02\/2027, 05:00까지 매치메이킹/);
    assert.equal(await page.textContent('h1'), 'PLAY 계정 삭제');
    assert.equal(await page.inputValue('#account_delete'), 'PLAY');
    assert.equal(await page.textContent('#other'), 'DELETING PLAY');
    assert.equal(await page.textContent('p:has(#networkerror_fault_indicator)'), '수동으로 로그아웃했어요. 다시 로그인해 주세요!');
    assert.equal(await page.textContent('.modal_also'), '소켓 ID: HOME워커: PLAY스풀: ---');
    assert.deepEqual(await page.locator('#notifications p').allTextContents(), [
        'Xbox 컨트롤러가 연결됐어요.', '이 리플레이에 알 수 없는 옵션이 7개 있어요.',
    ]);
});
