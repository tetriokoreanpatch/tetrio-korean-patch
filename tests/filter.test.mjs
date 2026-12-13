import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { bundledFilter } from '../scripts/bundle-filter.mjs';

const read = path => readFileSync(new URL('../' + path, import.meta.url));
const origin = 'https://tetr.io';
const game = origin + '/js/tetrio.js?hv=test';
const atlas = 'TETRIO_KOFONT_GENERATOR/output/';
const files = ['hun.png', 'hun.fnt'];

// 실제 게임 대신 표시 함수의 인자와 과제 객체만 재현합니다.
const sample = [
    '// 한글 res/font/hun.fnt zenithRevivePrompts',
    'create("SINGLE"); create("60\\f3S LEFT"); create("30\\f3S LEFT");',
    'create(`CLUTCH \\fc3X\\f5${this.S.clutchCount}`);',
    'create(this._prompts[0].label.toUpperCase());',
    'create(this._activePrompt.label.toLowerCase());',
    'create(this._prompts[1].label.toUpperCase());',
].join('\n');

function checkGame(code) {
    const labels = [];
    const prompt = label => Object.freeze({ label });
    runInNewContext(code, {
        document: { getElementById: () => ({}) }, // PLUS의 UI는 이미 설치된 상태
        create: label => labels.push(label),
        S: { clutchCount: 7 },
        _prompts: [prompt('Clear 40 Lines'), prompt('new task')],
        _activePrompt: prompt('Clear a Single\nusing an O-Piece'),
    });
    assert.equal(labels[0], '싱글');
    assert.match(labels[1], /^60\f3초/);
    assert.match(labels[2], /^30\f3초/);
    assert.equal(labels[3], '클러치 \fc3X\f57');
    assert.match(labels[4], /40줄/);
    assert.match(labels[5], /o 블록.*\n.*싱글/);
    assert.equal(labels[6], 'NEW TASK');
}

function desktop(script, fetch) {
    const filters = new Map();
    runInNewContext(script, {
        Buffer, fetch,
        createRewriteFilter: (_, pattern, options) => filters.set(pattern, options),
    });
    return filters;
}

const v10 = read('tetrioplus.js').toString();
const loadLocal = url => new Response(read(url.split('/tetrio-korean-patch/')[1]));

for (const version of [10, 11]) {
    test(`PLUS v${version} delivers executable Korean UI and matching font bytes`, async () => {
        const filters = version === 10 ? desktop(v10, loadLocal) : desktop(await bundledFilter());
        async function rewrite(path) {
            const filter = filters.get(origin + path + '*');
            assert.ok(await filter.enabledFor({}, {}));
            let result;
            await filter.onStop({}, origin + path + '?hv=test', sample, value => { result = value; });
            return result;
        }
        const script = await rewrite('/js/tetrio.js');
        assert.equal(script.type, 'text/javascript');
        assert.equal(script.encoding, 'text');
        checkGame(script.data);
        assert.ok(script.data.includes('테트라 리그'));
        if (version === 11) assert.ok(script.data.includes(read('fonts/chat-ko.woff2').toString('base64')));
        for (const file of files) {
            const { type, encoding, data } = await rewrite('/res/font/' + file);
            assert.equal(type, file === 'hun.png' ? 'image/png' : 'application/octet-stream');
            assert.equal(encoding, 'base64-data-url');
            assert.ok(data.startsWith('data:' + type + ';base64,'));
            assert.ok(Buffer.from(data.split(',')[1], 'base64').equals(read(atlas + file)));
        }
    });
}

test('PLUS v10 keeps the original game and fonts if any asset fails', async () => {
    for (const failure of [() => { throw Error('offline'); }, () => new Response('error page')]) {
        const filters = desktop(v10, url => url.endsWith('hun.png') ? failure() : loadLocal(url));
        for (const filter of filters.values()) assert.equal(await filter.enabledFor({}, {}), false);
    }
});

function chrome() {
    class XHR {
        open(method, url) { this.responseURL = new URL(url, origin).href; }
        get response() { return this.body; }
        get responseText() { return this.body; }
    }
    const manifest = JSON.parse(read('dist/chrome/manifest.json'));
    const main = manifest.content_scripts.find(entry => entry.world === 'MAIN');
    assert.equal(main.run_at, 'document_start');
    const context = { XMLHttpRequest: XHR, URL, document: { baseURI: origin }, location: { origin } };
    for (const path of main.js) runInNewContext(read('dist/chrome/' + path).toString(), context);
    return (url, method = 'GET') => {
        const xhr = new XHR();
        xhr.open(method, url);
        return Object.assign(xhr, { body: sample, status: 200, readyState: 4 });
    };
}

test('Chrome MAIN translates only the completed game request once', () => {
    const request = chrome();
    for (const url of ['/api/users', 'https://example.org/js/tetrio.js', game + '&bypass-tetrio-plus']) {
        assert.equal(request(url).responseText, sample);
    }
    assert.equal(request(game, 'POST').response, sample);
    const xhr = request('/js/tetrio.js?hv=test');
    xhr.readyState = 3;
    assert.equal(xhr.responseText, sample);
    xhr.readyState = 4;
    checkGame(xhr.response);
    assert.equal(xhr.responseText, xhr.response);
    assert.equal(request(game).response, sample);
});

test('Chrome preserves errors, redirects, non-text and unknown builds', () => {
    for (const change of [
        { status: 404 }, { responseURL: origin + '/' },
        { body: new ArrayBuffer(1) }, { body: 'create("SINGLE")' },
    ]) {
        const xhr = Object.assign(chrome()(game), change);
        assert.equal(xhr.response, xhr.body);
    }
});

async function firefox(url, body, overrides = {}) {
    const output = [];
    const stream = { write: chunk => output.push(Buffer.from(chunk)), close: () => { stream.closed = true; } };
    const webRequest = {
        onBeforeRequest: { addListener(listener, { urls }) {
            if (urls.some(pattern => url.startsWith(pattern.replace(/\*$/, '')))) listener({ url });
        } },
        filterResponseData: () => stream,
    };
    const context = { browser: { webRequest }, Blob, URL, TextEncoder, atob, ...overrides };
    const manifest = JSON.parse(read('dist/firefox/manifest.json'));
    for (const path of manifest.background.scripts) runInNewContext(read('dist/firefox/' + path).toString(), context);
    if (!stream.ondata) return body;
    for (const chunk of [body.subarray(0, 4), body.subarray(4)]) stream.ondata({ data: chunk });
    await stream.onstop();
    assert.ok(stream.closed);
    return Buffer.concat(output);
}

test('Firefox reassembles split UTF-8, bypasses unrelated requests and restores bytes on error', async () => {
    const body = Buffer.from(sample);
    const script = (await firefox(game, body)).toString();
    checkGame(script);
    assert.ok(script.includes('한글'));
    for (const url of [origin + '/api/users', game + '&bypass-tetrio-plus']) {
        assert.deepEqual(await firefox(url, body), body);
    }
    const invalid = Buffer.of(0xff, 0x80, 0, 0, 0x81);
    class BrokenEncoder { encode() { throw Error('failed'); } }
    assert.deepEqual(await firefox(game, invalid, { TextEncoder: BrokenEncoder }), invalid);
});

test('Both extensions provide the same alpha atlas and Korean glyph metrics', async () => {
    for (const file of files) {
        const expected = read(atlas + file);
        assert.ok(read('dist/chrome/' + file).equals(expected));
        assert.ok((await firefox(origin + '/res/font/' + file + '?hv=test', Buffer.of(1))).equals(expected));
    }
    const png = read(atlas + 'hun.png');
    const fnt = read(atlas + 'hun.fnt').toString();
    const palette = png.indexOf('tRNS');
    if (png[25] === 3) {
        assert.ok(palette > 0, 'indexed PNG needs a transparency palette');
        const alpha = png.subarray(palette + 4, palette + 4 + png.readUInt32BE(palette - 4));
        assert.ok(alpha.includes(0) && alpha.some(a => a > 0 && a < 255), 'SDF requires intermediate alpha');
    } else {
        assert.ok([4, 6].includes(png[25]), 'PNG alpha channel');
    }
    assert.ok(fnt.includes(`scaleW=${png.readUInt32BE(16)} scaleH=${png.readUInt32BE(20)}`));
    const ids = new Set([...fnt.matchAll(/^char id=(\d+)/gm)].map(match => Number(match[1])));
    const source = v10.split('// GitHub Pages loader')[0].replace(/^\s*\/\/.*$/gm, '');
    for (const char of new Set(source.match(/[가-힣]/g))) {
        assert.ok(ids.has(char.codePointAt(0)), '인게임 글꼴에서 빠진 글자 ' + char);
    }
});

test('Firefox leaves an unrecognized game response untouched', async () => {
    const source = Buffer.from('create("SINGLE");');
    assert.deepEqual(await firefox(game, source), source);
});

test('v11 loads one catalog per launch for both UI and in-game text, with offline fallback', async t => {
    const { createRequire } = await import('node:module');
    const require = createRequire(import.meta.url);
    const { tmpdir } = require('node:os');
    const fs = require('node:fs');
    const path = require('node:path');
    const crypto = require('node:crypto');
    const dir = fs.mkdtempSync(path.join(tmpdir(), 'plus-catalog-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const next = JSON.parse(read('plus/catalog-v1.json'));
    next.ui.MULTIPLAYER = '멀티플레이 확인';
    next.game.effects.SINGLE = '더블';
    const { ui, tooltips, context, game } = next;
    next.revision = crypto.createHash('sha256').update(JSON.stringify({ ui, tooltips, context, game })).digest('hex');
    const filter = await bundledFilter();
    async function launch(payload) {
        let count = 0;
        const handlers = new Map();
        runInNewContext(filter, {
            Buffer, setTimeout, clearTimeout, TextDecoder, AbortController,
            app: { getPath: () => dir }, path, fs, crypto, require,
            createRewriteFilter(name, url, handler) { handlers.set(url, handler); },
            async fetch(url) {
                assert.equal(url, 'https://tetriokoreanpatch.github.io/tetrio-korean-patch/plus/catalog-v1.json');
                count++;
                if (!payload) throw Error('offline');
                return new Response(JSON.stringify(payload));
            },
        });
        await Promise.all([...handlers.values()].map(h => h.enabledFor()));
        let result;
        await handlers.get(origin + '/js/tetrio.js*').onStop({}, '', sample, v => { result = v.data; });
        assert.equal(count, 1);
        assert.ok(result.includes('멀티플레이 확인') && result.includes('create("더블")'));
        assert.ok(!result.includes('tetrio-korean-patch/plus/catalog-'));
    }
    await launch(next);
    await launch(null);
    await launch({ ...next, revision: '0'.repeat(64) });
});
