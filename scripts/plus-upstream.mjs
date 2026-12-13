// Verify a public PLUS release without loading any code from its archive.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
import { getRawHeader } from '@electron/asar';
import { unzipSync } from 'fflate';

const project = 'https://gitlab.com/UniQMG/tetrio-plus';
const api = 'https://gitlab.com/api/v4/projects/UniQMG%2Ftetrio-plus';
const baseline = '0.28.5';
const zipPin = '274fa7f7f9f322e811af64b14a0b2a1107ba6da5c599871d71321a5cea876fd1';
const asarPin = '95fd0c18fa501f85a8ea61a89b1273f69a2fefef288196f141fd5856b96289d4';
const vanillaPin = '114eb3f035f7fe275fb58a3d5588f198637b55a74a18be64b66cc41a8f26813d';
const MiB = 1024 * 1024;
const maxZip = 32 * MiB, maxAsar = 96 * MiB;
const sha = (data, algorithm = 'sha256') => createHash(algorithm).update(data).digest('hex');
const stable = /^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2}$/;

function compare(a, b) {
    const x = a.split('.').map(Number), y = b.split('.').map(Number);
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

export function releaseUrls(version) {
    assert.ok(typeof version === 'string' && stable.test(version) && compare(version, baseline) >= 0, 'Unsupported PLUS version');
    const tag = 'electron-' + version + '-tetrio-v11';
    const file = 'tetrio-plus_v' + version + '_for_desktop_v11.asar.zip';
    return {
        zipUrl: project + '/-/releases/' + tag + '/downloads/' + file,
        packageUrl: api + '/packages/generic/release-assets/' + (tag + '/' + file).replaceAll('.', '%2E'),
    };
}

export function selectRelease(releases) {
    const candidates = [];
    for (const item of releases) {
        const version = /^electron-([0-9.]+)-tetrio-v11$/.exec(item.tag_name)?.[1];
        if (!version || !stable.test(version) || compare(version, baseline) < 0) continue;
        if (item.upcoming_release !== false || !(Date.parse(item.released_at) <= Date.now())) continue;
        if (item.prerelease || /\b(?:pre[- ]?release|release[- ]?candidate|alpha|beta|nightly|rc|preview|experimental)\d*\b/i.test(item.name)) continue;
        candidates.push({ version, item });
    }
    const chosen = candidates.sort((a, b) => compare(b.version, a.version))[0];
    assert.ok(chosen, 'No stable TETR.IO PLUS Desktop v11 release');
    const { version, item } = chosen;
    const { zipUrl, packageUrl } = releaseUrls(version);
    const files = item.assets.links.filter(a => a.name === zipUrl.split('/').at(-1));
    assert.ok(files.length === 1 && files[0].url === packageUrl && files[0].direct_asset_url === zipUrl,
        'Unexpected GitLab release asset');
    return version;
}

async function download(url, limit, redirect) {
    // GitLab redirects the public release link to this project's package registry.
    const options = { redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(90_000) };
    let response = await fetch(url, options);
    if (response.status === 302 && redirect) {
        await response.body?.cancel();
        assert.equal(response.headers.get('location'), redirect, 'Unexpected GitLab redirect');
        response = await fetch(redirect, options);
    }
    assert.equal(response.status, 200, 'GitLab HTTP ' + response.status);
    assert.ok(Number(response.headers.get('content-length')) <= limit, 'Download too large');
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
        size += chunk.length;
        assert.ok(size <= limit, 'Download too large');
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

// Never extract a ZIP path. Only the single regular app.asar entry is permitted.
export function unpackAsar(zip) {
    assert.ok(zip.length <= maxZip && zip.length >= 38 && zip.readUInt32LE(0) === 0x04034b50 &&
        zip.readUInt16LE(26) === 8 && zip.toString('utf8', 30, 38) === 'app.asar', 'Unexpected ZIP entry');
    let expected;
    const files = unzipSync(zip, {
        filter(entry) {
            const kind = entry.attrs >>> 28;
            assert.ok(!expected && entry.name === 'app.asar' && (kind === 0 || kind === 8) &&
                entry.originalSize > 0 && entry.originalSize <= maxAsar, 'Unexpected ZIP entry');
            expected = entry.originalSize;
            return true;
        },
    });
    const bytes = files['app.asar'];
    assert.ok(bytes && bytes.length === expected && crc32(bytes) === zip.readUInt32LE(14), 'Corrupt app.asar ZIP');
    return bytes;
}

// Validate all paths, links, extents and file digests before any downstream extractAll().
function indexAsar(file, bytes) {
    const { header, headerSize } = getRawHeader(file);
    const data = bytes.subarray(8 + headerSize);
    const files = new Map(), links = [], paths = new Set();
    let total = 0;
    function walk(items, prefix) {
        for (const [name, item] of Object.entries(items)) {
            const key = prefix + name;
            assert.ok(/^[\w@.+()[\] -]+$/.test(name) && !/[. ]$/.test(name) && !item.unpacked &&
                !paths.has(key.toLowerCase()), 'Unsafe ASAR path');
            paths.add(key.toLowerCase());
            if (item.link !== undefined) {
                assert.ok(Object.keys(item).length === 1 && key.startsWith('node_modules/') &&
                    key.includes('/.bin/') && item.link.startsWith('node_modules/'), 'Unsafe ASAR link');
                links.push(item.link);
            } else if (item.files) {
                walk(item.files, key + '/');
            } else {
                const start = Number(item.offset);
                total += item.size;
                assert.ok(Number.isSafeInteger(start) && String(start) === item.offset && start >= 0 &&
                    Number.isSafeInteger(item.size) && item.size >= 0 && start + item.size <= data.length &&
                    total <= maxAsar, 'Invalid ASAR extent');
                const content = data.subarray(start, start + item.size);
                assert.ok(item.integrity?.algorithm === 'SHA256' && item.integrity.hash === sha(content),
                    'Invalid ASAR file digest');
                files.set(key, content);
            }
        }
    }
    walk(header.files, '');
    for (const target of links) assert.ok(files.has(target), 'Invalid ASAR link target');
    return files;
}

export function verifyUpstreamAsar(file, version) {
    releaseUrls(version);
    assert.ok(statSync(file).size <= maxAsar, 'ASAR too large');
    const bytes = readFileSync(file);
    const asarHash = sha(bytes);
    if (version === baseline) assert.equal(asarHash, asarPin, 'Unexpected PLUS 0.28.5 ASAR');
    const files = indexAsar(file, bytes);
    const text = key => {
        assert.ok(files.has(key), 'Missing ' + key);
        return files.get(key).toString('utf8');
    };
    for (const key of ['package.json', 'package.json.orig']) {
        const pkg = JSON.parse(text(key));
        assert.ok(pkg.name === 'tetrio-desktop' && pkg.version === '11.0.0' && pkg.main === 'main.js', 'Unsupported Desktop client');
    }
    const plus = JSON.parse(text('tetrioplus/package.json'));
    const manifest = JSON.parse(text('tetrioplus/manifest.json'));
    assert.ok(plus.name === 'tetrioplus' && plus.version === version && manifest.version === version,
        'PLUS version mismatch');

    const desktop = text('tetrioplus/desktop-manifest.js');
    const hooks = /"scripts"\s*:\s*(\[[^\]]*\])/.exec(desktop);
    assert.ok(hooks, 'Missing PLUS filters');
    const scripts = JSON.parse(hooks[1]);
    const bootstrap = 'source/bootstrap/electron/createRewriteFilter.js';
    const textures = 'source/filters/generic-texture-request-filter.js';
    assert.ok(scripts.includes(bootstrap) && scripts.indexOf(bootstrap) < scripts.indexOf(textures) &&
        desktop.split(JSON.stringify(textures)).length === 2 && scripts.every(s => files.has('tetrioplus/' + s)) &&
        !files.has('tetrioplus/source/filters/korean-patch.js') && !files.has('tetrioplus/source/filters/OFL.txt'),
        'Incompatible PLUS filter order or previously patched package');
    assert.ok(text('main.js').includes("require('./tetrioplus/source/electron/electron-main')"));
    const loader = text('tetrioplus/source/electron/electron-main.js');
    assert.ok(loader.includes('manifest.browser_specific_settings.desktop_client.scripts') &&
        loader.includes("eval(megascript.join(''))") && loader.includes('await handler.options.onStop('),
        'Incompatible PLUS script loader');
    assert.ok(text('tetrioplus/' + bootstrap).includes('function createRewriteFilter(name, url, options)'),
        'Incompatible PLUS rewrite API');
    // PLUS declares SHA-1 for its uninstaller. Also pin the actual Desktop v11 bytes independently.
    const vanilla = files.get('app.asar.vanilla');
    const hashes = [...desktop.matchAll(/"vanilla_hash"\s*:\s*"([a-f0-9]{40})"/g)];
    assert.ok(vanilla && hashes.length === 1 && sha(vanilla, 'sha1') === hashes[0][1], 'Invalid PLUS vanilla_hash');
    assert.equal(sha(vanilla), vanillaPin, 'Desktop v11 vanilla image mismatch');
    assert.ok(text('main.js').includes('app.requestSingleInstanceLock()'));
    // Electron resolves loadFile relative to the installed launcher, even
    // when the next PLUS build is running from a separately cached ASAR.
    for (const [name, hash] of Object.entries({
        'index.html': '4769a4d1a372251a670a3aa5cf59b98b1ea115681aff28014d93a0a02883d57f',
        'error.html': '564b8917753d5bcae5b2289c6d610884746851c9761d8389ebcb79ef9d76b51c',
        'assets/osk.svg': 'adbe030615b0b2061b9ddafc71395e72e143e2e6a369d56275dfa7edcf22f670',
        'assets/error.png': '39f8a2e79689ab7dbbe34ec7721688b9d93618dbe11bdf2fe4c4f5bce80cabc1',
    })) assert.equal(sha(files.get(name)), hash, 'Desktop v11 launcher asset changed: ' + name);
    return { asarHash, asarSize: bytes.length };
}

async function main([destination, flag, localZip, ...extra]) {
    if (!destination || extra.length || (flag !== undefined && (flag !== '--zip' || !localZip))) {
        throw Error('Usage: node scripts/plus-upstream.mjs <destination> [--zip <official 0.28.5.zip>]');
    }
    const version = localZip ? baseline : selectRelease(JSON.parse(await download(api + '/releases?per_page=100', 4 * MiB)));
    const { zipUrl, packageUrl } = releaseUrls(version);
    if (localZip) assert.ok(statSync(localZip).size <= maxZip, 'ZIP too large');
    const zip = localZip ? readFileSync(localZip) : await download(zipUrl, maxZip, packageUrl);
    const zipHash = sha(zip);
    if (version === baseline) assert.equal(zipHash, zipPin, 'Unexpected PLUS 0.28.5 ZIP');
    const bytes = unpackAsar(zip);
    await mkdir(destination, { recursive: true });
    const temp = await mkdtemp(join(destination, '.upstream-'));
    try {
        const file = join(temp, 'app.asar');
        await writeFile(file, bytes);
        const metadata = { version, desktop: 11, zipUrl, zipHash, zipSize: zip.length, ...verifyUpstreamAsar(file, version) };
        await writeFile(join(temp, 'original.zip'), zip);
        await writeFile(join(temp, 'upstream.json'), JSON.stringify(metadata, null, 2) + '\n');
        await rename(join(temp, 'original.zip'), join(destination, 'original.zip'));
        await rename(file, join(destination, 'app.asar'));
        await rename(join(temp, 'upstream.json'), join(destination, 'upstream.json'));
        console.log(JSON.stringify(metadata));
    } finally {
        await rm(temp, { recursive: true, force: true });
    }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    await main(process.argv.slice(2));
}
