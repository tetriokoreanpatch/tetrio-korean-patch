import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';

const script = { path: join(import.meta.dirname, '../dist/chrome/translate.js') };

test('social statuses keep both icon positions, mode emphasis and game-selected font on updates', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ offline: true });
    await page.setContent('<div id="social_status"></div><div class="social_relationship"><h1><span>PLAY</span></h1><p></p></div>');

    const cases = [
        ['Found a <b>TETRA LEAGUE</b> match', '테트라 리그 상대를 찾았어요'],
        ['In <b>TETRA LEAGUE</b> queue', '테트라 리그 대기 중'],
        ['In a <b>TETRA LEAGUE</b> game', '테트라 리그 경기 중'],
        ['Ending a <b>TETRA LEAGUE</b> game', '테트라 리그 경기 마무리 중'],
        ['Playing <b>40 LINES</b>', '40줄 플레이 중'],
        ['Playing <b>BLITZ</b>', '블리츠 플레이 중'],
        ['Playing <b>ZEN</b>', '젠 플레이 중'],
        ['Playing a <b>custom game</b>', '사용자 지정 게임 플레이 중'],
        ['Playing <b>QUICK PLAY</b>', '빠른 플레이 중'],
        ['Spectating <b>QUICK PLAY</b>', '빠른 플레이 관전 중'],
        ['Ending a <b>QUICK PLAY</b> game', '빠른 플레이 마무리 중'],
        ['In a public <b>custom room</b> lobby', '공개 사용자 지정 방에서 대기 중'],
        ['In a private <b>custom room</b> game', '비공개 사용자 지정 방에서 게임 중'],
        ['Spectating a public <b>custom room</b> game', '공개 사용자 지정 방 관전 중'],
        ['Ending a private <b>custom room</b> game', '비공개 사용자 지정 방 경기 마무리 중'],
        ['In an <b>online</b> lobby', '온라인 로비에 있음'],
        ['Spectating a <b>ROYALE</b> game', '로얄 관전 중'],
        ['In Menus', '메뉴에 있음'], ['Online', '온라인'], ['Away', '자리 비움'],
        ['Busy', '바쁨'], ['Offline', '오프라인'], ['Blocked', '차단함'],
        ['Not a friend', '친구가 아님'], ['Status unknown', '상태 알 수 없음'],
        ['Watching <b>UNKNOWN</b>', 'Watching UNKNOWN'],
        ['Found a <b>TETRA LEAGUE</b> match', '테트라 리그 상대를 찾았어요'],
    ];
    for (const [i, [html, expected]] of cases.entries()) {
        const expectedCC = await page.evaluate(html => {
            const self = document.querySelector('#social_status');
            const friend = document.querySelector('.social_relationship p');
            const icon = '<img src="/res/status/' + (html.includes('TETRA LEAGUE') ? 'busy' : 'online') + '.png">';
            self.innerHTML = html + ' ' + icon;
            friend.innerHTML = icon + ' ' + html;
            self.classList.toggle('cc', self.innerHTML.length >= 65);
            friend.parentElement.classList.toggle('cc', friend.innerHTML.length >= 70);
            window.statusNodes = [self, friend].map(el => [el.querySelector('img'), el.querySelector('b')]);
            return [self.className, friend.parentElement.className];
        }, html);
        if (!i) await page.addScriptTag(script);
        const actual = await page.evaluate(() => {
            const self = document.querySelector('#social_status');
            const friend = document.querySelector('.social_relationship p');
            return {
                labels: [self.textContent, friend.textContent],
                cc: [self.className, friend.parentElement.className],
                preserved: [self, friend].every((el, i) =>
                    window.statusNodes[i][0] === (i ? el.firstChild : el.lastChild) &&
                    window.statusNodes[i][1] === el.querySelector('b')),
            };
        });
        assert.deepEqual(actual, { labels: [expected + ' ', ' ' + expected], cc: expectedCC, preserved: true }, html);
    }
    assert.equal(await page.textContent('.social_relationship h1 span'), 'PLAY');
});

test('a mode name in a message or track stays untouched', async t => {
    const browser = await chromium.launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ offline: true });
    const label = 'Playing <b>ZEN</b>';
    await page.setContent('<div class="dm_chat_message"><p>' + label + '</p></div><div id="now_playing">' + label + '</div>');
    await page.addScriptTag(script);
    assert.deepEqual(await page.locator('p, #now_playing').allTextContents(), ['Playing ZEN', 'Playing ZEN']);
});
