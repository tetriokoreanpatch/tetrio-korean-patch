'use strict';
const path = require('node:path');
const { createHash, randomUUID, verify } = require('node:crypto');
const { brotliDecompressSync } = require('node:zlib');
const { Script, createContext } = require('node:vm');
const { rebuildPlus } = require('./plus-archive.cjs');

const root = 'https://tetriokoreanpatch.github.io/tetrio-korean-patch/plus/v2/';
const MiB = 1024 * 1024;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
function check(ok) {
    if (!ok) throw Error('Invalid PLUS update');
}
function checkBlob(hash, size, limit) {
    check(typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash));
    check(Number.isSafeInteger(size) && size > 0 && size <= limit);
}
function matchBytes(bytes, hash, size) {
    check(bytes.length === size && digest(bytes) === hash);
    return bytes;
}
function cmp(a, b) {
    const parts = b.split('.').map(Number);
    return a.split('.').reduce((result, n, i) => result || Number(n) - parts[i], 0);
}
function readManifest(wire, config) {
    check(wire.length <= 8192);
    const envelope = JSON.parse(wire);
    const bytes = Buffer.from(envelope.payload, 'base64');
    const signature = Buffer.from(envelope.signature, 'base64');
    check(signature.length === 64 && verify(null, bytes, config.publicKey, signature));
    const data = JSON.parse(bytes);
    const { schema, desktop, sequence, patch, upstream: u } = data;
    check(schema === 2 && desktop === 11 && u.desktop === desktop);
    check(Number.isSafeInteger(sequence) && sequence > 0 && sequence >= config.sequence);
    check(typeof u.version === 'string' && /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(u.version));
    check(cmp(u.version, config.version) > 0 ||
        (u.version === config.version && u.asarHash === config.asarHash));
    const tag = 'electron-' + u.version + '-tetrio-v11';
    const name = 'tetrio-plus_v' + u.version + '_for_desktop_v11.asar.zip';
    check(u.zipUrl === 'https://gitlab.com/UniQMG/tetrio-plus/-/releases/' + tag + '/downloads/' + name);
    checkBlob(patch.hash, patch.size, 8 * MiB);
    checkBlob(u.zipHash, u.zipSize, 32 * MiB);
    checkBlob(u.recipeHash, u.recipeSize, 12 * MiB);
    checkBlob(u.asarHash, u.asarSize, 96 * MiB);
    checkBlob(u.resultHash, u.resultSize, 96 * MiB);
    return data;
}

async function get(fetch, url, limit, timeout, upstream = null) {
    const signal = AbortSignal.timeout(timeout);
    const opts = { signal, redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer' };
    let res = await fetch(url, opts);
    if (upstream && res.status === 302) {
        const next = new URL(res.headers.get('location'), url);
        const filename = url.slice(url.lastIndexOf('/') + 1);
        const expected = '/api/v4/projects/UniQMG/tetrio-plus/packages/generic/release-assets/electron-' +
            upstream.version + '-tetrio-v11/' + filename;
        check(next.origin === 'https://gitlab.com' && !next.username && !next.password &&
            !next.search && !next.hash && decodeURIComponent(next.pathname) === expected);
        await res.body?.cancel();
        res = await fetch(next.href, opts);
    }
    check(res.status === 200 && !res.redirected);
    // Fetch returns decoded chunks. Pages may gzip even a Brotli bundle,
    // making the encoded Content-Length slightly larger than the signed size.
    if (!res.headers.has('content-encoding')) check(Number(res.headers.get('content-length')) <= limit);
    let size = 0;
    const chunks = [];
    for await (const part of res.body) {
        size += part.byteLength;
        check(size <= limit);
        chunks.push(part);
    }
    return Buffer.concat(chunks, size);
}

function compile(bytes) {
    const raw = brotliDecompressSync(bytes, { maxOutputLength: 20 * MiB });
    const { game, ui, png, fnt } = JSON.parse(raw);
    check([game, ui, png, fnt].every(item => typeof item === 'string' && item.length > 0));
    check(png.startsWith('data:image/png;base64,iVBORw0KGgo') &&
        fnt.startsWith('data:application/octet-stream;base64,') &&
        Buffer.from(fnt.split(',')[1], 'base64').includes('file="hun.png"'));
    check(ui.includes('tetrio-korean-patch') && ui.includes('const TRANSLATIONS ='));
    new Script(ui);
    // Only authenticated transforms reach this point. Give them text, never
    // Electron objects, filesystem handles or a network API.
    const context = createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false } });
    new Script(game).runInContext(context, { timeout: 1000 });
    const call = new Script('translateGame(input)');
    function translate(src) {
        context.input = src;
        try {
            const result = call.runInContext(context, { timeout: 2500 });
            check(typeof result === 'string' && result.length > 0 && result.length < src.length + 4 * MiB);
            return result;
        } finally { context.input = ''; }
    }
    new Script(translate('create("SINGLE");'));
    return { ui, translate, png, fnt };
}

function createUpdater({ fs, dir, config, embedded, fetch }) {
    const fallback = compile(embedded);
    const patchName = m => m.patch.hash + '.bin';
    const overlayName = m => m.upstream.resultHash + '.asar';
    const location = name => path.join(dir, name);
    const local = (name, limit) => {
        const stat = fs.lstatSync(location(name));
        check(stat.isFile() && stat.size <= limit);
        return fs.readFileSync(location(name));
    };
    function save(name, bytes) {
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        const tmp = location(randomUUID() + '.part');
        try {
            fs.writeFileSync(tmp, bytes, { flag: 'wx', mode: 0o600 });
            fs.renameSync(tmp, location(name));
        } finally {
            try { fs.unlinkSync(tmp); } catch {}
        }
    }
    function cached(name) {
        try {
            const wire = local(name, 8192);
            return { wire, manifest: readManifest(wire, config) };
        } catch { return null; }
    }

    const slots = [cached('current.json'), cached('previous.json')].filter(Boolean)
        .sort((a, b) => b.manifest.sequence - a.manifest.sequence);
    let selected = null, main = null, baseline = fallback, pending = '', cancelled = false;
    const original = m => m.upstream.asarHash === config.asarHash;
    const seen = slots[0]?.manifest;
    // A new PLUS archive must register its filters successfully on its first
    // launch. A crash before registration leaves the trial marker on disk.
    for (const slot of slots) {
        try {
            const m = slot.manifest;
            const patch = compile(matchBytes(local(patchName(m), m.patch.size), m.patch.hash, m.patch.size));
            if (!original(m)) {
                const name = overlayName(m);
                check(!fs.existsSync(location(name + '.trial')));
                matchBytes(local(name, m.upstream.resultSize), m.upstream.resultHash, m.upstream.resultSize);
                if (!fs.existsSync(location(name + '.ok'))) {
                    save(name + '.trial', Buffer.from('pending'));
                    pending = name;
                }
                main = path.join(location(name), 'main.js');
            }
            baseline = patch;
            selected = slot;
            break;
        } catch {} // Also verify the previous release before selecting it.
    }

    function prune(next) {
        const keep = new Set();
        for (const m of [next, cached('previous.json')?.manifest]) if (m) {
            keep.add(patchName(m));
            const archive = overlayName(m);
            for (const suffix of ['', '.trial', '.ok']) keep.add(archive + suffix);
        }
        for (const name of fs.readdirSync(dir)) {
            if (/^[a-f0-9]{64}\.(bin|asar(\.(ok|trial))?)$/.test(name) && !keep.has(name)) {
                try { fs.unlinkSync(location(name)); } catch {}
            }
        }
    }

    async function refresh() {
        const wire = await get(fetch, root + 'manifest.json', 8192, 2500);
        const m = readManifest(wire, config);
        const u = m.upstream;
        if (cancelled || pending) return baseline;
        if (seen) {
            check(m.sequence >= seen.sequence && cmp(u.version, seen.upstream.version) >= 0);
            if (m.sequence === seen.sequence) {
                check(wire.equals(slots[0].wire));
                if (selected === slots[0]) return baseline;
            }
        }
        const running = selected?.manifest;
        const stage = !original(m) && u.resultHash !== running?.upstream.resultHash;
        const hash = m.patch.hash;
        const existing = running?.patch.hash === hash;
        const stored = existing ? null : digest(embedded) === hash ? embedded :
            await get(fetch, root + patchName(m), m.patch.size, 30000);
        const update = existing ? baseline : compile(matchBytes(stored, hash, m.patch.size));
        if (stage) {
            const name = overlayName(m);
            check(!fs.existsSync(location(name + '.trial')));
            const recipe = await get(fetch, root + u.recipeHash + '.json', u.recipeSize, 30000);
            matchBytes(recipe, u.recipeHash, u.recipeSize);
            const zip = await get(fetch, u.zipUrl, u.zipSize, 90000, u);
            const bytes = rebuildPlus(zip, recipe, u);
            save(name, bytes);
        }
        // Commit last. Until this point the previous pair remains selectable.
        if (stored) save(patchName(m), stored);
        // Even an unchanged build advances the anti-replay counter. Keep the
        // previous distinct pair available in case the current files break.
        if (selected && (!existing || stage)) save('previous.json', selected.wire);
        save('current.json', wire);
        prune(m);
        return stage ? baseline : update;
    }

    // Never switch the game code underneath an already loaded font atlas.
    // A slow transfer continues in the background for the next game launch.
    // Leave the last working pair untouched until this PLUS build has
    // actually loaded. It already has the patch fetched with its archive.
    const done = pending ? Promise.resolve(baseline) : refresh().catch(() => baseline);
    let timer;
    const ready = Promise.race([
        done, new Promise(resolve => { timer = setTimeout(() => resolve(baseline), 2800); }),
    ]).finally(() => clearTimeout(timer));

    function register(createRewriteFilter) {
        let selectedAssets;
        const enabledFor = async () => !!(await ready);
        createRewriteFilter('Koreanify', 'https://tetr.io/js/tetrio.js*', {
            enabledFor,
            async onStop(storage, url, source, callback) {
                if (!source.includes('res/font/hun.fnt') || !source.includes('zenithRevivePrompts')) return;
                const assets = await ready;
                for (const active of selectedAssets ? [selectedAssets] : new Set([assets, baseline, fallback])) {
                    let result;
                    try {
                        result = active.translate(source) + '\n' + active.ui;
                        new Script(result);
                    } catch { continue; }
                    selectedAssets = active;
                    callback({ type: 'text/javascript', encoding: 'text', data: result });
                    return;
                }
            },
        });
        for (const [ext, type] of [['png', 'image/png'], ['fnt', 'application/octet-stream']]) {
            createRewriteFilter('Korean Font ' + ext, 'https://tetr.io/res/font/hun.' + ext + '*', {
                enabledFor,
                async onStop(storage, url, source, callback) {
                    const assets = await ready;
                    selectedAssets ??= assets;
                    callback({ type, encoding: 'base64-data-url', data: selectedAssets[ext] });
                },
            });
        }
        if (pending) {
            try {
                save(pending + '.ok', Buffer.from('registered'));
                fs.unlinkSync(location(pending + '.trial'));
                pending = '';
            } catch {}
        }
    }
    // A duplicate desktop process exits before the filters run. Only remove
    // the trial this process created, never a failed launch from an earlier run.
    function cancel() {
        cancelled = true;
        if (pending) {
            try { fs.unlinkSync(location(pending + '.trial')); } catch {}
            pending = '';
        }
    }
    return { ready, done, main, register, cancel };
}

module.exports = { createUpdater, readManifest, compile };
