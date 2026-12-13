import assert from 'node:assert/strict';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';

// Chrome과 Firefox에서 공통으로 사용하는 폰트 내장 번들을 검사합니다.
const script = { path: join(import.meta.dirname, '../dist/chrome/translate.js') };
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function fixture(t, html) {
    const page = await browser.newPage({ offline: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
        if (/^https?:/.test(request.url())) errors.push(request.url());
    });
    t.after(async () => {
        await page.close();
        assert.deepEqual(errors, []);
    });
    await page.setContent(html);
    await page.addScriptTag(script);
    return page;
}

test('updates menu text, phrases and attributes without changing input values', async t => {
    const page = await fixture(t, `
        <button title="Log out on this device." data-block-reason="ANONYMOUS USERS CANNOT SET RECORDS">PLAY</button>
        <input placeholder="USERNAME" value="HOME">
        <main></main>`);
    const button = page.locator('button');
    const input = page.locator('input');
    assert.equal(await button.textContent(), '플레이');
    assert.equal(await button.getAttribute('title'), '이 기기에서만 로그아웃해요.');
    assert.equal(await button.getAttribute('data-block-reason'), '익명으로는 기록을 세울 수 없어요');
    assert.equal(await input.getAttribute('placeholder'), '닉네임');

    await page.evaluate(() => {
        const button = document.querySelector('button');
        button.firstChild.data = 'JOIN';
        button.title = 'Log out on all devices.';
        button.dataset.blockReason = 'ANONYMOUS USERS CANNOT EDIT THEIR ACCOUNTS';
        document.querySelector('input').placeholder = 'six digits';
        document.querySelector('main').innerHTML = '<div><b>BACK</b><span class="rank_sub">TOP 12.5%</span></div>';
    });
    assert.equal(await button.textContent(), '참여하기');
    assert.equal(await button.getAttribute('title'), '모든 기기에서 로그아웃해요.');
    assert.equal(await button.getAttribute('data-block-reason'), '익명으로는 계정 정보를 수정할 수 없어요');
    assert.equal(await input.getAttribute('placeholder'), '숫자 6자리');
    assert.equal(await input.inputValue(), 'HOME');
    assert.equal(await page.textContent('main b'), '뒤로');
    assert.equal(await page.textContent('.rank_sub'), '상위 12.5%');
    await page.locator('.rank_sub').evaluate(node => { node.firstChild.data = 'TOP 3%'; });
    assert.equal(await page.textContent('.rank_sub'), '상위 3%');
});

test('preserves names, room names and player messages while translating system chat', async t => {
    const page = await fixture(t, `
        <div id="me_username">PLAY</div><div id="room_content_name">JOIN</div>
        <div class="chat_message"><h1>HOME</h1><p><strong>BACK</strong></p></div>
        <div class="notification snotifydm"><p>Chat has been enabled.</p></div>
        <div class="chat_message system"><p>Chat has been enabled.</p></div>`);
    const content = page.locator('#me_username, #room_content_name, h1, p');
    const messages = ['Chat has been enabled.', '채팅을 사용할 수 있어요.'];
    assert.deepEqual(await content.allTextContents(), ['PLAY', 'JOIN', 'HOME', 'BACK', ...messages]);
    await page.evaluate(() => {
        document.querySelector('#me_username').firstChild.data = 'JOIN';
        document.querySelector('.chat_message strong').firstChild.data = 'PLAY';
        document.querySelector('.chat_message p').insertAdjacentHTML('beforeend', '<span>HOME</span>');
    });
    assert.deepEqual(await content.allTextContents(), ['JOIN', 'JOIN', 'HOME', 'PLAYHOME', ...messages]);
});

test('keeps the account element and its listener when translating a logout dialog twice', async t => {
    const page = await fixture(t, '<div id="dialogs"></div>');
    await page.locator('#dialogs').evaluate(dialogs => {
        dialogs.innerHTML = `<div class="oob_modal">
            <h1>LOG OUT ALL?</h1>
            <p>log out all devices logged into <span class="inline_self">PLAY</span>, including this one? this will disconnect you everywhere - use it if you forgot to log out somewhere.</p>
        </div>`;
        dialogs.querySelector('.inline_self').addEventListener('click', () => { dialogs.dataset.clicked = 'yes'; });
    });
    const body = await page.textContent('#dialogs p');
    assert.equal(await page.textContent('#dialogs h1'), '모든 기기에서 로그아웃할까요?');
    assert.equal(await page.textContent('.inline_self'), 'PLAY');
    assert.match(body, /모든 기기/);
    assert.match(body, /로그아웃/);
    assert.doesNotMatch(body.replace('PLAY', ''), /[a-z]/i);
    await page.addScriptTag(script);
    assert.equal(await page.locator('#tetrio-korean-patch').count(), 1);
    assert.equal(await page.textContent('#dialogs p'), body);
    await page.locator('.inline_self').click();
    assert.equal(await page.getAttribute('#dialogs', 'data-clicked'), 'yes');
});

test('keeps the client warning visible and limits bundled fonts to Korean text', async t => {
    const page = await fixture(t, `
        <div id="sigliatrip_idiot_message">THIS TETR.IO CLIENT HAS BEEN MODIFIED</div>
        <div class="chat_message"><p>PLAY 한글 123</p></div>`);
    const warning = page.locator('#sigliatrip_idiot_message');
    assert.ok(await warning.isVisible());
    assert.equal(await warning.textContent(), '수정된 TETR.IO 클라이언트를 사용 중이에요');
    const family = node => getComputedStyle(node).fontFamily;
    assert.match(await warning.evaluate(family), /^C, HUN,/);
    assert.match(await page.locator('.chat_message p').evaluate(family), /^PFW, StackChatKR,/);
    for (const name of ['HUN', 'StackChatKR']) {
        const faces = await page.evaluate(async name => {
            const load = text => document.fonts.load('16px ' + name, text);
            return [(await load('한글')).map(face => face.status), (await load('PLAY 123!')).length];
        }, name);
        assert.deepEqual(faces, [['loaded'], 0], name);
    }
});

test('chat renders Hangul with Orbit Regular and leaves Latin text to the game', async t => {
    const page = await fixture(t, '<div class="chat_message"><p>GG! 한글 ㅋㅋ</p></div>');
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const session = await page.context().newCDPSession(page);
    await session.send('DOM.enable');
    await session.send('CSS.enable');
    const { root } = await session.send('DOM.getDocument');
    const { nodeId } = await session.send('DOM.querySelector', { nodeId: root.nodeId, selector: '.chat_message p' });
    const { fonts } = await session.send('CSS.getPlatformFontsForNode', { nodeId });
    assert.deepEqual(fonts.filter(font => font.isCustomFont).map(font => [font.postScriptName, font.glyphCount]),
        [['OrbitAlignedKR-Regular', 4]]);
});

test('keeps inline buttons, countries, chat names and animated card letter nodes', async t => {
    const letters = [...'LAST STAND'].map(char => char === ' ' ? '<span class="zsrnsp"></span>' :
        '<span class="zsrnc"><span>' + char + '</span></span>').join('');
    const page = await fixture(t, `
        <div id="config_account_country"><img class="flag" src="/res/flags/kr.svg" title="KOREA, REPUBLIC OF"> KOREA, REPUBLIC OF</div>
        <div id="zenith_deck_reversename">${letters}</div>
        <div class="electron_jump">open in&nbsp;<span class="cheeky">TETRIO</span>&nbsp;DESKTOP</div>
        <p id="data_spectate">spectating <span>JOIN</span> VS <span>PLAY</span></p>
        <div class="leveltag" title="45% towards next level"></div>
        <div id="roomprepare_detail">3 / 5 players loaded</div>`);
    assert.equal((await page.textContent('#config_account_country')).trim(), '대한민국');
    assert.equal(await page.getAttribute('img.flag','title'), '대한민국');
    assert.equal(await page.textContent('#zenith_deck_reversename'), '최후의 항전');
    assert.equal(await page.locator('.zsrnc > span').count(), 9);
    assert.equal(await page.textContent('.electron_jump'), 'TETRIO 데스크톱에서 열기');
    assert.equal(await page.locator('.cheeky').count(), 1);
    assert.equal(await page.textContent('#data_spectate'), '관전 중 · JOIN VS PLAY');
    assert.equal(await page.getAttribute('.leveltag','title'), '다음 레벨까지 45% 진행');
    assert.equal(await page.textContent('#roomprepare_detail'), '3 / 5명 준비 완료');
});
