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
    assert.match(await warning.evaluate(family), /^C, sans-serif$/);
    assert.match(await page.locator('.chat_message p').evaluate(family), /^PFW, sans-serif$/);
    for (const name of ['HUN', 'PFW', 'C', 'CC']) {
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
    assert.equal(await page.textContent('#data_spectate'), 'JOIN VS PLAY · 관전 중');
    assert.equal(await page.getAttribute('.leveltag','title'), '다음 레벨까지 45% 진행');
    assert.equal(await page.textContent('#roomprepare_detail'), '3 / 5명 준비 완료');
});

test('distinguishes handling, counters, reset targets and navigation by the owning control', async t => {
    const page = await fixture(t, `
        <div id="handling_irs_hold">HOLD</div><div id="handling_ihs_hold"> HOLD </div>
        <div id="list_request_scroller"><div class="scroller_item" data-id="hold"><h1>HOLD</h1></div></div>
        <div class="room_config_spinner">hold</div><div class="room_config_spinner">RESET</div>
        <b>HOLD</b><div id="handling_reset">RESET</div><div id="zen_destroy">RESET</div>
        <div id="reset_step2_button">RESET</div><div id="zenith_deck_reset">reset</div>
        <button id="entry_button">JOIN</button><button id="return_button">JOIN</button>
        <button id="social_dm_button_snipe"><img>JOIN</button>
        <button id="backtoroom">NEXT</button><button id="backtoleague">NEXT</button>
        <button id="config_account_avatar_remove">REMOVE</button>
        <button id="account_connection_discord_remove">REMOVE</button>`);
    assert.deepEqual(await page.locator('body > div:not(#list_request_scroller), h1, b').allTextContents(),
        ['누르고 있기', ' 누르고 있기 ', '홀드 횟수', 'hold', 'RESET', '홀드', '기본값 복원', '진행 초기화', '재설정', '모두 해제']);
    assert.deepEqual(await page.locator('button').allTextContents(),
        ['접속하기', '접속하기', '방 참가', '방으로', '리그로', '제거', '연동 해제']);
    await page.locator('#list_request_scroller').evaluate(list => {
        list.innerHTML = '<div data-id="RANDOMbattle"></div><div class="scroller_item" data-id="hold"><h1>HOLD</h1></div>';
    });
    assert.equal(await page.textContent('#list_request_scroller h1'), 'HOLD');
});

test('keeps a confirmation sentence, account name and copyable ban ID intact', async t => {
    const page = await fixture(t, `
        <div id="deletion_step1_form"><h1>delete your account</h1></div>
        <div id="deletion_step2_form"><h1>delete your account</h1></div>
        <div id="dialogs"><div class="oob_modal"></div></div>
        <p class="modal_also">ban id <span style="user-select: all;"><span>BAN!</span>PLAY</span></p>`);
    const modal = page.locator('.oob_modal');
    await modal.evaluate(el => {
        el.innerHTML = '<p>delete your account <span class="inline_self">RESET</span> and all attached data?</p>';
    });
    assert.deepEqual(await page.locator('h1').allTextContents(), ['계정 삭제', '계정 삭제']);
    assert.equal(await modal.textContent(), 'RESET 계정과 관련 데이터를 모두 삭제할까요?');
    assert.equal(await page.textContent('.inline_self'), 'RESET');
    assert.equal(await page.textContent('.modal_also > span'), 'BAN!PLAY');
});

test('distinguishes season notices, match intros, rank status and technical errors', async t => {
    const page = await fixture(t, `
        <div id="pair_intro_p1">GET READY FOR</div><div id="pair_intro_p2">THE NEXT BATTLE</div>
        <div id="dialogs"><div class="oob_modal patchnotes wide_modal"><h2>GET READY FOR</h2><h1>SEASON 2</h1></div></div>
        <div id="enter_matchmaking"><p>UNRANKED</p></div><button>UNRANKED</button>
        <div id="notifications"><div><p>the sound effects could not be loaded due to an error: failed to fetch</p></div></div>`);
    assert.deepEqual(await page.locator('[id^=pair_intro], h2, h1, p, button').allTextContents(),
        ['다음 대결을', '준비하세요', '곧 시작합니다', '시즌 2', '랭크 미반영', '랭크 없음', '효과음 파일을 내려받지 못했어요.']);
    await page.locator('#notifications p').evaluate(el => {
        el.textContent = 'the sound effects could not be loaded due to an error: decoder e12';
    });
    assert.equal(await page.textContent('#notifications p'), '효과음을 불러오지 못했어요. (decoder e12)');
});

test('replay headings preserve names, mode styling, HUN separators and round glyphs', async t => {
    const page = await fixture(t, `
        <div id="data_replay">watching <span>PLAY</span> play <span>CUSTOM GAME</span></div>
        <div id="data_spectate">spectating <span>ZEN &amp; SEARCH</span></div>
        <div id="following_spectate">following <b>HOLD</b></div>
        <div class="ig_chat_message system"><p>Now spectating JOIN</p></div>
        <div class="ig_chat_message chat_message"><p>Now spectating JOIN</p></div>`);
    const replay = page.locator('#data_replay');
    assert.equal(await replay.textContent(), 'PLAY 님의 사용자 지정 게임 — 관전 중');
    assert.equal(await page.textContent('#data_spectate'), 'ZEN & SEARCH · 관전 중');
    assert.equal(await page.textContent('#following_spectate'), 'HOLD · 따라가는 중');
    assert.equal(await page.textContent('.system p'), 'JOIN 관전 중');
    assert.equal(await page.textContent('.chat_message p'), 'Now spectating JOIN');
    await replay.evaluate(el => {
        el.innerHTML = 'watching <span>ZEN</span> VS <span>PLAY</span>, round <span>2</span>äÓ';
        window.players = [...el.children];
        document.querySelector('#data_spectate').innerHTML = 'spectating <span>25</span> PLAYERS';
        document.querySelector('#following_spectate').innerHTML = 'waiting for <b>BACK</b>';
    });
    assert.equal(await replay.textContent(), 'ZEN VS PLAY 라운드 2äÓ — 관전 중');
    assert.ok(await replay.evaluate(el => window.players.every((player, i) => player === el.children[i])));
    assert.equal(await page.textContent('#data_spectate'), '25명 · 관전 중');
    assert.equal(await page.textContent('#following_spectate'), 'BACK · 기다리는 중');
    await replay.evaluate(el => { el.innerHTML = 'watching <span>JOIN</span> VS <span>BLITZ</span>'; });
    assert.equal(await replay.textContent(), 'JOIN VS BLITZ — 관전 중');
    await replay.evaluate(el => { el.innerHTML = 'watching <span>HOME</span> play <span>ZEN</span>'; });
    assert.equal(await replay.textContent(), 'HOME 님의 젠 — 관전 중');
});

test('frame numbers update only on the replay clock, including rewind and reset', async t => {
    const page = await fixture(t, `
        <div id="replaytools_timestamp">0:00.000<span>frame 0</span></div>
        <div id="now_playing"><span>frame 0</span></div>
        <p>FRAME 1256</p>`);
    const time = page.locator('#replaytools_timestamp');
    assert.equal(await time.textContent(), '0:00.000프레임 0');
    for (const frame of ['frame 1256', 'FRAME 1257', 'frame 1234567', 'frame 1', 'frame 0']) {
        await time.evaluate((el, value) => { el.innerHTML = '0:20.950<span>' + value + '</span>'; }, frame);
        assert.equal(await time.textContent(), '0:20.950프레임 ' + frame.split(' ')[1]);
    }
    assert.equal(await page.textContent('#now_playing'), 'frame 0');
    assert.equal(await page.textContent('p'), 'FRAME 1256');
});

test('limits custom time and supporter play to their own controls', async t => {
    const page = await fixture(t, `
        <div id="custom_content_container"><label class="room_config_label">time</label><i data-index="objective_time"></i></div>
        <div class="supporter-perk"><img src="/res/supporter-perk-duo.png">play <span>DUO QUICK PLAY</span>, a co-op quick play climb (only one player needs supporter)</div>
        <p> play </p>`);
    assert.equal(await page.textContent('label'), '시간');
    assert.equal(await page.textContent('.supporter-perk'), '듀오 빠른 플레이에서 함께 탑 오르기 (한 명만 서포터여도 돼요)');
    assert.equal(await page.textContent('p'), ' play ');
});

test('C, PFW and HUN resolve Hangul by game face and weight, including a fallback list', async t => {
    const page = await fixture(t, `
        <style>
            .info {font:500 22px C}
            #performancemeter {font-family:HUN}
            .keybind_custom {font-family:PFW}
        </style>
        <div id="sigliatrip_idiot_message"><h1>수정된 클라이언트</h1><p>팀에서 지원하지 않아요</p></div>
        <div class="info">업적 설명</div><div id="config_account_supporter_bar">후원 중</div>
        <div id="performancemeter"><div id="performancemeter_sigliatrip">경고</div></div>
        <div class="keybind_custom">한글</div>
        <div id="tetra_zenithtimer">LEADERBOARD CYCLES IN 3 HOURS</div>
        <div id="dialogs"><div class="tetra_modal"><h3>JOINED 3 MONTHS AGO</h3></div></div>
    `);
    assert.equal(await page.textContent('#tetra_zenithtimer'), '리더보드 초기화까지 3시간');
    assert.equal(await page.textContent('#dialogs h3'), '3개월 전 가입');
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const session = await page.context().newCDPSession(page);
    await session.send('DOM.enable');
    await session.send('CSS.enable');
    const {root} = await session.send('DOM.getDocument');
    for (const [selector, face] of [
        ['h1','StackConfigKRBold'], ['p','StackConfigKRMedium'], ['.info','StackConfigKRMedium'],
        ['#config_account_supporter_bar','StackConfigKRMedium'],
        ['#performancemeter_sigliatrip','StackMenuKR'], ['.keybind_custom','OrbitAlignedKR'],
        ['#tetra_zenithtimer','StackTimerKR'], ['#dialogs h3','StackTimerKR'],
    ]) {
        const {nodeId} = await session.send('DOM.querySelector', {nodeId:root.nodeId, selector});
        const {fonts} = await session.send('CSS.getPlatformFontsForNode', {nodeId});
        assert.deepEqual(fonts.filter(f => f.isCustomFont).map(f => f.familyName), [face], selector);
    }
});

test('CC follows game selection, narrows only Hangul and keeps Config heights and weights', async t => {
    const page = await fixture(t, `
        <style>
            #social_status { font: 500 16px C }
            #social_status.cc { font-family: CC }
        </style>
        <div id="social_status" class="cc">Found a <b>TETRA LEAGUE</b> match <img src="/res/status/busy.png"></div>
        <span style="font:500 18px CC, sans-serif">Earn a badge that reflects your final placement!</span>
    `);
    assert.equal(await page.textContent('span'), '최종 순위에 맞는 배지를 받아 보세요!');
    const session = await page.context().newCDPSession(page);
    await session.send('DOM.enable');
    await session.send('CSS.enable');
    const { root } = await session.send('DOM.getDocument');
    async function koreanFace(selector, family) {
        await page.evaluate(async () => {
            document.body.getBoundingClientRect();
            await document.fonts.ready;
        });
        const { nodeId } = await session.send('DOM.querySelector', { nodeId: root.nodeId, selector });
        const { fonts } = await session.send('CSS.getPlatformFontsForNode', { nodeId });
        assert.deepEqual(fonts.filter(f => f.isCustomFont).map(f => f.familyName), [family], selector);
    }
    await koreanFace('span', 'StackConfigCondensedKRMedium');
    await koreanFace('#social_status b', 'StackConfigCondensedKRBold');
    await page.locator('#social_status').evaluate(node => node.classList.remove('cc'));
    await koreanFace('#social_status b', 'StackConfigKRBold');
    const rows = await page.evaluate(async () => {
        const canvas = document.createElement('canvas').getContext('2d');
        async function measure(family, weight) {
            canvas.font = weight + ' 100px ' + family;
            const text = '테트라리그상대를찾았어요공개사용자지정방에서대기중';
            await document.fonts.load(canvas.font, text);
            const m = canvas.measureText(text);
            return [m.width, m.actualBoundingBoxAscent, m.actualBoundingBoxDescent];
        }
        return Promise.all([500, 900].map(async w => [await measure('C', w), await measure('CC', w)]));
    });
    for (const [regular, condensed] of rows) {
        assert.ok(Math.abs(condensed[0] / regular[0] - .804) < .002);
        assert.deepEqual(condensed.slice(1), regular.slice(1));
    }
});
