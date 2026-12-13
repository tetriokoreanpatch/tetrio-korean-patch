import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const read = path => readFileSync(join(import.meta.dirname, '..', path), 'utf8');
const script = read('dist/chrome/translate.js');
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function fixture(t, html) {
    const page = await browser.newPage({ offline: true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
    await page.setContent('<style>body{font-family:HUN}</style>' + html);
    await page.addScriptTag({ content: script });
    return page;
}

test('translated punctuation renders without remapping game letters, score codes or HUN ornaments', async t => {
    const page = await fixture(t, `
        <div id="controls">BTN CROSS</div><i>BTN TRIANGLE</i>
        <div id="waterfall"><div><p>JOIN ko'd by PLAY!</p></div></div>
        <div class="chat_message"><p>BTN CROSS</p></div>
        <div id="now_playing">‘×’ → ✕</div>`);
    assert.equal(await page.textContent('#controls'), '✕ 버튼');
    assert.equal(await page.textContent('i'), '△ 버튼');
    assert.equal(await page.textContent('#waterfall p'), 'PLAY → JOIN KO!');
    assert.equal(await page.textContent('.chat_message'), 'BTN CROSS');
    assert.equal(await page.textContent('#now_playing'), '‘×’ → ✕');
    assert.equal(await page.locator('#now_playing[data-tetrio-ko-marks]').count(), 0);
    assert.equal(await page.locator('#waterfall [data-tetrio-ko-marks]').count(), 1);
    await page.evaluate(async () => {
        if ((await document.fonts.load('48px StackKoreanMarks', 'PLAY 123!×—•Ǳä')).length) throw Error('range');
        const ctx = document.createElement('canvas').getContext('2d');
        ctx.font = '48px StackKoreanMarks';
        for (const char of '~‘’“”←↑→↓♥○□△✕') {
            const faces = await document.fonts.load(ctx.font, char);
            if (faces.length !== 1 || ctx.measureText(char).actualBoundingBoxAscent <= 0) throw Error(char);
        }
    });
});

test('standings, matching time and replay stats keep numeric spans, spacing and units', async t => {
    const page = await fixture(t, `
        <div id="mm_avgtime_time">1 <span>MINUTE</span> 1 <span>SECOND</span></div>
        <div class="playerresult"><div class="record_result">12 <span>POINTS</span></div></div>
        <div class="record_extra"><span>101</span> pieces - <span>2</span>F</div>
        <div id="replaytools_seekbar_tip"><div class="seekbar_tip_issue"><b>1</b> finesse piece</div></div>
        <div class="achievement_info_rank">top 0.023% (#1,234) <span title="date">12/13</span></div>
        <div class="rank_sub">2,145 points improvement • last PB was 2일 ago</div>
        <div class="record_ts"><span>54</span> achievements</div>
        <p>POINTS</p>`);
    assert.equal(await page.textContent('#mm_avgtime_time'), '1분 1초');
    assert.equal(await page.textContent('.record_result'), '12점');
    assert.equal(await page.textContent('.record_extra'), '101개 블록 - 2F');
    assert.equal(await page.textContent('.seekbar_tip_issue'), '1개 블록에서 피네스 실수');
    assert.equal(await page.textContent('.achievement_info_rank'), '상위 0.023% (#1,234) 12/13');
    assert.equal(await page.textContent('.rank_sub'), '2,145점 향상 • 이전 최고 기록은 2일 전');
    assert.equal(await page.textContent('.record_ts'), '54개 업적');
    assert.equal(await page.textContent('p'), '점수');
    await page.evaluate(() => {
        document.querySelector('#mm_avgtime_time').innerHTML = '10+ <span>MINUTES</span>';
        document.querySelector('.rank_sub').textContent = 'last PB was 방금 ago';
    });
    assert.equal(await page.textContent('#mm_avgtime_time'), '10+분');
    assert.equal(await page.textContent('.rank_sub'), '이전 최고 기록은 방금');
});

test('names stay intact in notifications, an ally link, leaderboards and formatted gifts', async t => {
    const page = await fixture(t, `
        <div class="notification snotify"><h1><span>PLAY</span></h1><p>has gifted you <b>3 months</b> of <b>TETR.IO Supporter</b>!</p></div>
        <div class="notification modalnotify"><p></p></div>
        <div class="social_notification"><h1><span>JOIN</span></h1><p>has <b>friended you back</b></p></div>
        <div class="chat_message ig_chat_message chat_banner"><p><span class="tetra_pop" data-username="PLAY">PLAY</span> just gifted <b>1 month</b> of TETR.IO Supporter to <span class="tetra_pop" data-username="HOME">HOME</span>!</p></div>
        <div class="achievement_info_extra">together with <span class="achievement_info_extra_ally">BACK</span></div>
        <div class="achlb_owner">JOIN</div><div class="scoreslide_player"><p>SEARCH</p></div>
        <div class="referee_point"><p>HOME</p></div><div id="zenith_party_other_username">ZEN</div>
        <div id="zenith_party_self_username">LEAVE</div>
        <div class="chat_message ig_chat_message"><p>PLAY</p></div>`);
    assert.equal(await page.textContent('.snotify'), 'PLAYTETR.IO 서포터 3개월 이용권을 선물로 받았어요!');
    assert.equal(await page.textContent('.social_notification'), 'JOIN서로 친구가 됐어요');
    assert.equal(await page.textContent('.chat_banner p'), 'PLAY 님이 HOME 님에게 TETR.IO 서포터 1개월 이용권을 선물했어요!');
    assert.equal(await page.textContent('.achievement_info_extra'), '함께 플레이한 친구 · BACK');
    assert.deepEqual(await page.locator('.achlb_owner,.scoreslide_player p,.referee_point p,#zenith_party_other_username,#zenith_party_self_username,.chat_message:not(.chat_banner) p').allTextContents(),
        ['JOIN','SEARCH','HOME','ZEN','LEAVE','PLAY']);
    await page.locator('.modalnotify p').first().evaluate(el => { el.innerHTML = 'invited you to <b>ZEN</b><div class="notification_timeoutbar"></div>'; });
    assert.equal(await page.textContent('.modalnotify b'), 'ZEN');
});

test('Zenith player substitutions and KO bonus tags use the correct speaker and order', async t => {
    const page = await fixture(t, `<div id="waterfall"><div><p></p></div></div>
        <div id="notifications"><div class="notification"><p>you've unlocked the "NO HOLD", "PERMAFROST BOARD" mods!</p></div></div>`);
    const notice = page.locator('#waterfall p');
    const catalog = JSON.parse(read('src/ko/zenith.json'));
    for (const [key, value] of Object.entries(catalog).filter(([key]) => key.startsWith('%p'))) {
        await notice.evaluate((el, key) => { el.innerHTML = key.replace(/^%p\d/, 'JOIN') + '<br><span>123%</span>'; }, key);
        assert.equal(await notice.textContent(), value.replace(/^%p\d/, 'JOIN') + '123%');
        assert.equal(await notice.locator('br').count(), 1);
    }
    await notice.evaluate(el => { el.innerHTML = "PLAY ko'd HOME <span class=fire>25%</span>"; });
    assert.equal(await notice.textContent(), 'PLAY → HOME KO 25%');
    assert.equal(await notice.locator('.fire').textContent(), '25%');
    assert.equal(await page.textContent('#notifications p'), '“홀드 없음”, “영구 동토 보드” 모드를 잠금 해제했어요!');
});

test('supporter pricing keeps the currency and both discount amounts', async t => {
    const page = await fixture(t, `<div id="supporter_payment_price">
        <div>13 months <span>(1 year, 1 month)</span></div><span class="slashed_price">€10.50</span> €8.40
        <span class="offer special">20% OFF!</span> <span class="offer">save 25% in total by gifting</span>
    </div>`);
    assert.equal(await page.textContent('#supporter_payment_price div'), '13개월 (1년 1개월)');
    assert.deepEqual(await page.locator('.offer').allTextContents(), ['20% 할인!', '선물 시 총 25% 절약']);
    assert.equal(await page.textContent('.slashed_price'), '€10.50');
    assert.match(await page.textContent('#supporter_payment_price'), /€8\.40/);
});

test('all catalog icons, inline variables, and command examples survive translation', () => {
    for (const section of ['account','achievements','controls','match','menu','records','room','settings','social','system','tooltips','zenith']) {
        const catalog = JSON.parse(read('src/ko/' + section + '.json'));
        const marks = text => (text.match(/[ǱǕǹǾ•♥∞—]|%p[12]|(?<!\w)\/[A-Z]{2,}/g) || []).sort();
        for (const [source, target] of Object.entries(catalog)) assert.deepEqual(marks(target), marks(source), source);
    }
});

test('achievement floor order, issue numbers and mod icon titles depend on context', async t => {
    const page = await fixture(t, `
        <div class="achievement_info_value"><span>FLOOR</span> 9<div class="achievement_info_rank">top 1% (#3) </div></div>
        <div class="achlb_value"><span>FLOOR</span> 10</div>
        <div class="achlb_value"><span>ISSUE #</span> 10</div>
        <img src="/res/zenith-mods/pbicons/4.png" title="Snowball Board">
        <div id="now_playing" title="Snowball Board"></div>`);
    assert.equal(await page.textContent('.achievement_info_value'), '9층상위 1% (#3) ');
    assert.deepEqual(await page.locator('.achlb_value').allTextContents(), ['10층', '발급 번호 # 10']);
    assert.equal(await page.getAttribute('img', 'title'), '눈덩이 보드');
    assert.equal(await page.getAttribute('#now_playing', 'title'), 'Snowball Board');
});

test('social notifications keep the player name, time, signed TR and unrelated status', async t => {
    const page = await fixture(t, `<div class="social_notification">
        <p>The result of your match with <b><span>PLAY</span></b> (played 2026-10-01) has been nullified.<br>As a result, you have gained <b>+50 TR</b>.</p>
        <p>has <b>friended you back</b></p><p>has <b>an update</b></p>
    </div>`);
    assert.deepEqual(await page.locator('p').allTextContents(), [
        'PLAY 님과 진행한 경기(2026-10-01)의 결과가 무효 처리됐어요.이에 따라 +50 TR을 얻었어요.',
        '서로 친구가 됐어요', 'has an update'
    ]);
    assert.equal(await page.locator('p br').count(), 1);
});

test('room mode labels leave the actual key and the original click target intact', async t => {
    const page = await fixture(t, `<div class="room_config_item room_config_spinner" data-index="match.gamemode"
        data-items="versus,VERSUS,1v1;royale,BATTLE ROYALE,large room;practice,PRACTICE,2 players">versus</div>`);
    const item = page.locator('.room_config_spinner');
    assert.equal(await item.getAttribute('data-tetrio-ko-selection'), '대결');
    const sent = await item.evaluate(el => {
        const values = [];
        el.addEventListener('input', () => values.push(el.innerHTML));
        el.innerHTML = 'royale';
        el.dispatchEvent(new Event('input'));
        return values;
    });
    assert.deepEqual(sent, ['royale']);
    assert.equal(await item.getAttribute('data-tetrio-ko-selection'), '배틀 로얄');
    assert.equal(await item.innerHTML(), 'royale');
    await item.evaluate(el => el.replaceChildren());
    assert.equal(await item.getAttribute('data-tetrio-ko-selection'), null);
});
