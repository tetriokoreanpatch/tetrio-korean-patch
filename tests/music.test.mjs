import assert from 'node:assert/strict';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function fixture(t, html) {
    const page = await browser.newPage({ offline: true });
    t.after(() => page.close());
    await page.setContent(html);
    await page.addScriptTag({ path: join(import.meta.dirname, '../dist/chrome/translate.js') });
    return page;
}

test('keeps track metadata and live titles intact while translating sound controls', async t => {
    const page = await fixture(t, `
        <div id="now_playing">PLAY</div><div id="now_playing_jp">ちか - 空中都市</div>
        <div id="bgmtweak">
            <h1 class="bgmtweak_header" data-id="user-song">MUSIC</h1>
            <div class="bgmtweak_option" title="Never play this song.">BAN</div>
        </div>
        <div class="soundtest_root">
            <h2>BGM</h2><b>Name: </b><span id="soundtest_currentsong_name">PLAY</span>
            <b>Name (Original): </b><span id="soundtest_currentsong_nameu">空中都市</span>
            <b>Artist: </b><span id="soundtest_currentsong_artist">SEARCH</span>
            <b>Artist (Original): </b><span id="soundtest_currentsong_artistu">ちか</span>
            <b>Genre: </b><span id="soundtest_currentsong_genre">INTERFACE</span>
            <b>Source: </b><span id="soundtest_currentsong_source">PLAY</span>
            <h2>Search</h2><span id="soundtest_searchquery">MUSIC</span>
            <div id="soundtest_searchitems"><div><span class="darkened">PLAY</span>空</div></div>
        </div>
        <div class="credit_owner"><div class="flex-item">PLAY<span class="jp_kana">守已</span></div></div>
        <div class="credit_owner"><div class="flex-item"><a class="credit_tm">PLAY</a><span class="jp_kana">AUDIO, MUSIC, PROGRAMMING</span></div></div>
        <a class="tetra_live_item" data-title="PLAY">HOME</a>
        <button data-title="PLAY">PLAY</button>`);
    assert.equal(await page.textContent('#now_playing'), 'PLAY');
    assert.equal(await page.textContent('#now_playing_jp'), 'ちか - 空中都市');
    assert.equal(await page.textContent('.bgmtweak_header'), 'MUSIC');
    assert.equal(await page.getAttribute('.bgmtweak_option', 'title'), '이 곡을 재생하지 않아요.');
    assert.deepEqual(await page.locator('.soundtest_root h2').allTextContents(), ['배경음악', '검색']);
    assert.deepEqual(await page.locator('.soundtest_root b').allTextContents(),
        ['곡명: ', '원제: ', '아티스트: ', '아티스트 원명: ', '장르: ', '출처: ']);
    assert.deepEqual(await page.locator('.soundtest_root span').allTextContents(),
        ['PLAY', '空中都市', 'SEARCH', 'ちか', 'INTERFACE', 'PLAY', 'MUSIC', 'PLAY']);
    assert.deepEqual(await page.locator('.credit_owner').allTextContents(),
        ['PLAY守已', 'PLAY오디오, 음악, 프로그래밍']);
    assert.equal(await page.getAttribute('.tetra_live_item', 'data-title'), 'PLAY');
    assert.equal(await page.getAttribute('button', 'data-title'), '플레이');
    assert.equal(await page.textContent('button'), '플레이');

    await page.evaluate(() => {
        document.querySelector('#soundtest_currentsong_nameu').firstChild.data = 'MUSIC';
        document.querySelector('#soundtest_currentsong_artistu').textContent = 'PLAY';
        document.querySelector('.tetra_live_item').dataset.title = 'BACK';
    });
    assert.equal(await page.textContent('#soundtest_currentsong_nameu'), 'MUSIC');
    assert.equal(await page.textContent('#soundtest_currentsong_artistu'), 'PLAY');
    assert.equal(await page.getAttribute('.tetra_live_item', 'data-title'), 'BACK');
});

test('distinguishes music tracks from playback modes and other uses of the shared selector', async t => {
    const page = await fixture(t, `
        <div class="music_picker" data-song="RANDOMcalm">RANDOM: CALM</div>
        <div id="list_request_scroller"></div>`);
    const picker = page.locator('.music_picker');
    const list = page.locator('#list_request_scroller');
    assert.equal(await picker.textContent(), '랜덤: 잔잔');
    await list.evaluate(node => {
        node.innerHTML = `
            <div class="scroller_item" data-id="RANDOM"><h1>RANDOM</h1><p>pick a completely random BGM for me</p></div>
            <div class="scroller_item" data-id="RANDOMcalm"><h1>RANDOM: CALM</h1></div>
            <div class="scroller_item" data-id="RANDOMbattle"><h1>RANDOM: BATTLE</h1></div>
            <div class="scroller_item" data-id="kuchu-toshi"><h1>空中都市</h1><p>ちか - INTERFACE</p></div>
            <div class="scroller_item" data-id="custom.mp3?song=1"><h1>PLAY</h1><p>SEARCH - CALM</p></div>
            <div class="scroller_item" data-id="custom.mp3?song=2"><h1>RANDOM</h1><p>PLAY - BATTLE</p></div>`;
    });
    assert.deepEqual(await list.locator('h1').allTextContents(),
        ['무작위', '랜덤: 잔잔', '랜덤: 배틀', '空中都市', 'PLAY', 'RANDOM']);
    assert.deepEqual(await list.locator('p').allTextContents(),
        ['전체 배경 음악 중 무작위 재생', 'ちか - INTERFACE', 'SEARCH - CALM', 'PLAY - BATTLE']);
    await picker.evaluate(node => {
        node.dataset.song = 'custom.mp3?song=1';
        node.textContent = 'PLAY';
    });
    assert.equal(await picker.textContent(), 'PLAY');
    await list.evaluate(node => {
        node.innerHTML = '<div class="scroller_item" data-id="retry"><h1>RETRY</h1></div>';
    });
    assert.equal(await list.textContent(), '재시도');
});
