import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib';
import { patchBytes } from '../scripts/signed-loader.mjs';
import signed from '../src/plus-signed.cjs';

const { createUpdater } = signed;
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const hash = data => createHash('sha256').update(data).digest('hex');
const upstream = {
    version: '0.28.5', desktop: 11,
    zipUrl: 'https://gitlab.com/UniQMG/tetrio-plus/-/releases/electron-0.28.5-tetrio-v11/downloads/tetrio-plus_v0.28.5_for_desktop_v11.asar.zip',
    zipHash: hash('zip'), zipSize: 14613415, asarHash: hash('asar'), asarSize: 53989128,
    recipeHash: hash('recipe'), recipeSize: 495455, resultHash: hash('result'), resultSize: 53877068,
};
const config = {
    publicKey: publicKey.export({ type: 'spki', format: 'pem' }),
    version: upstream.version, asarHash: upstream.asarHash, sequence: 0,
};
const embedded = await patchBytes();
const builtin = JSON.parse(brotliDecompressSync(embedded));
const edited = {
    ...builtin,
    ui: builtin.ui.replace('"멀티플레이어"', '"멀티플레이어 확인"'),
    game: builtin.game.replace('"싱글"', '"더블"'),
};
assert.ok(edited.ui !== builtin.ui && edited.game !== builtin.game);
const update = brotliCompressSync(Buffer.from(JSON.stringify(edited)), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 3 },
});
const manifestPath = '/plus/v2/manifest.json';

function manifest(bytes = update, changes = {}) {
    const payload = Buffer.from(JSON.stringify({
        schema: 2, desktop: 11, sequence: 1,
        patch: { hash: hash(bytes), size: bytes.length }, upstream, ...changes,
    }));
    return {
        payload: payload.toString('base64'),
        signature: sign(null, payload, privateKey).toString('base64'),
    };
}

function cache(t) {
    const dir = fs.mkdtempSync(join(tmpdir(), 'plus-signed-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return dir;
}

// Record requests outside the updater's error handling. An unexpected request
// must fail the test even when the runtime correctly recovers from a fetch error.
async function launch(dir, { envelope, body, headers, expected = builtin, download } = {}) {
    const requests = [];
    const updater = createUpdater({
        fs, dir, config, embedded,
        async fetch(url, init) {
            const target = new URL(url);
            requests.push({ target, method: init?.method ?? 'GET' });
            if (!envelope) throw Error('offline');
            if (target.pathname.endsWith(manifestPath)) return Response.json(envelope);
            if (body && target.pathname.endsWith('.bin')) return new Response(body, { headers });
            throw Error('unexpected request');
        },
    });
    const handlers = new Map();
    updater.register((name, pattern, handler) => {
        assert.ok(!handlers.has(pattern));
        handlers.set(pattern, handler);
    });
    const origin = 'https://tetr.io';
    const paths = ['/js/tetrio.js', '/res/font/hun.png', '/res/font/hun.fnt'];
    assert.deepEqual(new Set(handlers.keys()), new Set(paths.map(path => origin + path + '*')));
    const enabled = Promise.all([...handlers.values()].map(handler => handler.enabledFor({}, {})));
    await updater.ready;
    assert.ok((await enabled).every(Boolean));
    assert.equal(updater.main, null);
    const sample = '// res/font/hun.fnt zenithRevivePrompts\ncreate("SINGLE");';
    async function rewrite(path) {
        const handler = handlers.get(origin + path + '*');
        assert.ok(await handler.enabledFor({}, {}));
        let output;
        await handler.onStop({}, origin + path + '?hv=test', sample, value => { output = value; });
        return output;
    }
    const [script, png, fnt] = await Promise.all(paths.map(rewrite));
    await updater.done;
    assert.equal(script.type, 'text/javascript');
    assert.ok(script.data.includes(expected.ui));
    assert.ok(script.data.includes(expected === builtin ? 'create("싱글")' : 'create("더블")'));
    assert.ok(png.data === expected.png && fnt.data === expected.fnt);
    assert.equal(requests.length, download ? 2 : 1);
    assert.ok(requests.every(({ method, target }) => method === 'GET' && target.protocol === 'https:'));
    assert.ok(requests[0].target.pathname.endsWith(manifestPath));
    if (download) assert.ok(requests[1].target.pathname.endsWith('/' + hash(download) + '.bin'));
}

test('PLUS signed filters share one manifest and one patch, then work offline from the cache', async t => {
    const dir = cache(t);
    const envelope = manifest();
    await launch(dir, { envelope, body: update, expected: edited, download: update });
    await launch(dir, { envelope, expected: edited });
    await launch(dir, { expected: edited });
});

test('PLUS uses its embedded snapshot offline or after a signature or payload change', async t => {
    const dir = cache(t);
    await launch(dir);
    const envelope = manifest();
    const signature = Buffer.from(envelope.signature, 'base64');
    signature[0] ^= 1;
    await launch(dir, { envelope: { ...envelope, signature: signature.toString('base64') } });
    await launch(dir, { envelope: { ...envelope, payload: manifest(update, { sequence: 2 }).payload } });
});

test('PLUS rejects a damaged binary before updating the cache and allows a clean retry', async t => {
    const dir = cache(t);
    const body = Buffer.from(update);
    body[body.length - 1] ^= 1;
    const envelope = manifest();
    await launch(dir, { envelope, body, download: update });
    // The substitute is valid Brotli and has the requested size. Only the digest differs.
    await launch(dir, { envelope: manifest(body), body: update, download: body });
    await launch(dir);
    await launch(dir, { envelope, body: update, expected: edited, download: update });
});

test('Pages gzip overhead is allowed but decoded patch bytes stay strictly bounded', async t => {
    const dir = cache(t);
    const headers = { 'content-encoding': 'gzip', 'content-length': String(update.length + 583) };
    const envelope = manifest();
    await launch(dir, { envelope, body: Buffer.concat([update, Buffer.from([0])]), headers, download: update });
    await launch(dir, { envelope, body: update, headers, expected: edited, download: update });
    await launch(dir, { expected: edited });
});

test('PLUS rejects signed releases for a different desktop without fetching the patch', async t => {
    const dir = cache(t);
    await launch(dir, { envelope: manifest(update, { desktop: 12 }) });
    await launch(dir, { envelope: manifest(update, { upstream: { ...upstream, desktop: 12 } }) });
});

test('PLUS ignores a correctly signed rollback and preserves the last good snapshot', async t => {
    const dir = cache(t);
    const envelope = manifest(update, { sequence: 2 });
    await launch(dir, { envelope, body: update, expected: edited, download: update });
    await launch(dir, { envelope: manifest(embedded), body: embedded, expected: edited });
    await launch(dir, { expected: edited });
});

test('PLUS advances the signed sequence when bytes are unchanged and rejects stale or conflicting releases', async t => {
    const dir = cache(t);
    await launch(dir, { envelope: manifest(), body: update, expected: edited, download: update });
    await launch(dir, { envelope: manifest(update, { sequence: 3 }), expected: edited });
    for (const sequence of [2, 3]) {
        await launch(dir, { envelope: manifest(embedded, { sequence }), expected: edited });
    }
    await launch(dir, { expected: edited });
});

test('PLUS verifies cached bytes before use and restores the previous signed patch offline', async t => {
    const dir = cache(t);
    await launch(dir, { envelope: manifest(), body: update, expected: edited, download: update });
    const envelope = manifest(embedded, { sequence: 2 });
    await launch(dir, { envelope });
    const repeated = manifest(embedded, { sequence: 3 });
    await launch(dir, { envelope: repeated });
    const file = join(dir, hash(embedded) + '.bin');
    const corrupted = fs.readFileSync(file);
    corrupted[0] ^= 1;
    fs.writeFileSync(file, corrupted);
    await launch(dir, { expected: edited });
    // The matching signed manifest can repair the damaged slot on the next start.
    await launch(dir, { envelope: repeated });
    await launch(dir);
});

test('PLUS does not replace a working pair on a duplicate launch or a failed first start', async t => {
    const dir = cache(t);
    await launch(dir, { envelope: manifest(), body: update, expected: edited, download: update });
    const archive = Buffer.from('staged PLUS archive');
    const newer = {
        ...upstream, version: '0.28.6', asarHash: hash('next'), resultHash: hash(archive), resultSize: archive.length,
        zipUrl: upstream.zipUrl.replaceAll('0.28.5', '0.28.6'),
    };
    const file = join(dir, newer.resultHash + '.asar');
    fs.renameSync(join(dir, 'current.json'), join(dir, 'previous.json'));
    fs.writeFileSync(join(dir, 'current.json'), JSON.stringify(manifest(embedded, { sequence: 2, upstream: newer })));
    fs.writeFileSync(file, archive);
    fs.writeFileSync(join(dir, hash(embedded) + '.bin'), embedded);
    let requests = 0;
    const start = () => createUpdater({ fs, dir, config, embedded, fetch: async () => {
        requests++;
        throw Error('offline');
    } });
    const duplicate = start();
    assert.equal(duplicate.main, join(file, 'main.js'));
    duplicate.cancel();
    await duplicate.done;
    assert.equal(fs.existsSync(file + '.trial'), false);
    const incomplete = start();
    assert.equal(incomplete.main, join(file, 'main.js'));
    await incomplete.done;
    assert.equal(requests, 0);
    assert.ok(fs.existsSync(file + '.trial'));
    // No filters registered. A new launch must use the last working patch.
    await launch(dir, { expected: edited });
    assert.ok(fs.existsSync(file + '.trial'));
});

test('a second desktop instance cannot install an update in parallel', async t => {
    const dir = cache(t);
    const updater = createUpdater({ fs, dir, config, embedded, fetch: async () => Response.json(manifest(embedded)) });
    updater.cancel();
    await updater.done;
    assert.deepEqual(fs.readdirSync(dir), []);
});
