import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../src/plus-update.js', import.meta.url), 'utf8');
const builtin = { schema: 1, revision: 'a'.repeat(64), ui: {}, tooltips: {}, context: {}, game: {} };
const update = { ...builtin, revision: 'b'.repeat(64), ui: { PLAY: '플레이' } };
const json = JSON.stringify(update);
const limit = 1024 * 1024;
const cache = path.join('profile', 'tetrio-korean-catalog-v1-' + builtin.revision + '.json');
const validate = data => data.schema === 1 && data.ui.PLAY === update.ui.PLAY;
const offline = () => { throw new Error('offline'); };

// VM 안에서는 실제 프로필, 네트워크, 외부 모듈에 접근할 수 없습니다.
function fixture() {
    const files = new Map();
    const fs = {
        createReadStream(file) {
            if (!files.has(file)) throw new Error('missing');
            return Readable.from([files.get(file)]);
        },
        promises: {
            async writeFile(file, data, options) {
                assert.equal(options.flag, 'wx');
                assert.equal(options.mode, 0o600);
                assert.equal(path.dirname(file), path.dirname(cache));
                assert.notEqual(file, cache);
                files.set(file, Buffer.from(data));
            },
            async rename(from, to) {
                assert.ok(files.has(from));
                files.set(to, files.get(from));
                files.delete(from);
            },
            async unlink(file) { files.delete(file); },
        },
    };
    const context = {
        fs, path, Buffer, TextDecoder, AbortController, setTimeout, clearTimeout,
        app: { getPath: key => { assert.equal(key, 'userData'); return 'profile'; } },
        crypto: { randomUUID: () => 'mock-id' }, fetch: offline,
    };
    const load = runInNewContext(script + '\nloadKoreanCatalog', context);
    return { files, context, load: (base = builtin, check = validate) => load(base, check) };
}

test('PLUS reads one fixed HTTPS endpoint, validates split UTF-8 and caches by bundled revision', async () => {
    const { files, context, load } = fixture();
    let request;
    context.fetch = (url, options) => {
        request = { url, options };
        const bytes = Buffer.from(json);
        const split = bytes.indexOf('플') + 1;
        return new Response(new ReadableStream({
            start(controller) {
                controller.enqueue(bytes.subarray(0, split));
                controller.enqueue(bytes.subarray(split));
                controller.close();
            },
        }));
    };
    assert.equal(JSON.stringify(await load()), json);
    assert.equal(request.url, 'https://tetriokoreanpatch.github.io/tetrio-korean-patch/plus/catalog-v1.json');
    assert.equal(request.options.method, 'GET');
    assert.equal(request.options.redirect, 'error');
    assert.equal(request.options.credentials, 'omit');
    assert.equal(request.options.referrerPolicy, 'no-referrer');
    assert.deepEqual(Object.keys(request.options.headers), ['Accept']);
    assert.deepEqual([...files.keys()], [cache]);
    assert.equal(files.get(cache).toString(), json);
    context.fetch = offline;
    assert.equal(JSON.stringify(await load()), json);
    const other = { ...builtin, revision: 'c'.repeat(64) };
    assert.equal(await load(other), other);
    assert.equal(await load(builtin, () => false), builtin);
    assert.equal(await load(builtin, () => { throw new Error('invalid'); }), builtin);
});

test('PLUS never replaces the last valid cache with an invalid or oversized download', async () => {
    const { files, context, load } = fixture();
    const old = Buffer.from(json);
    files.set(cache, old);
    for (const make of [
        () => new Response(json, { status: 302 }),
        () => new Response(json, { status: 500 }),
        () => new Response(json, { headers: { 'Content-Length': String(limit + 1) } }),
        () => new Response(' '.repeat(limit) + json),
        () => new Response(json.slice(1)),
        () => new Response('{"schema":2}'),
        () => new Response(Buffer.concat([Buffer.from('{"extra":"'), Buffer.of(255), Buffer.from('",'+json.slice(1))])),
    ]) {
        context.fetch = make;
        assert.equal(JSON.stringify(await load()), json);
        assert.equal(files.get(cache), old);
    }
    context.fetch = () => new Response(json);
    assert.equal(await load(builtin, () => { throw new Error('validation'); }), builtin);
    assert.equal(files.get(cache), old);
    context.fetch = offline;
    for (const data of ['broken', '{}', ' '.repeat(limit) + json]) {
        files.set(cache, Buffer.from(data));
        assert.equal(await load(), builtin);
    }
});

test('PLUS accepts exactly 1 MiB and keeps the old cache when rename fails', async () => {
    const { files, context, load } = fixture();
    const old = Buffer.from(json);
    files.set(cache, old);
    context.fetch = () => new Response(json + ' '.repeat(limit - Buffer.byteLength(json)));
    context.fs.promises.rename = async () => { throw new Error('read only'); };
    const result = await load(builtin, data => JSON.stringify(data) === json);
    assert.equal(JSON.stringify(result), json);
    assert.deepEqual([...files.keys()], [cache]);
    assert.equal(files.get(cache), old);
    context.app.getPath = () => { throw new Error('no profile'); };
    assert.equal(JSON.stringify(await load()), json);
    context.fetch = offline;
    assert.equal(await load(), builtin);
});

test('PLUS aborts stalled requests and bodies at 1800 ms without late cache writes', async () => {
    for (const stall of ['headers', 'body']) {
        const { context, files, load } = fixture();
        let delay, signal, unblock;
        context.setTimeout = (callback, ms) => { delay = ms; return setTimeout(callback, 5); };
        context.fetch = (_, options) => {
            signal = options.signal;
            if (stall === 'headers') return new Promise(resolve => { unblock = () => resolve(new Response(json)); });
            return new Response(new ReadableStream({
                start(controller) {
                    controller.enqueue(Buffer.from(json));
                    unblock = () => controller.close();
                },
            }));
        };
        assert.equal(await load(), builtin);
        assert.equal(delay, 1800);
        assert.ok(signal.aborted);
        unblock();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(files.size, 0);
    }
});
