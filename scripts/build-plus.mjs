import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { createPackage, extractAll } from '@electron/asar';
import { releaseUrls, verifyUpstreamAsar } from './plus-upstream.mjs';

// Metadata for the previously verified PLUS 0.28.5 / Desktop v11 release.
const originalRelease = {
    version: '0.28.5', desktop: 11, asarSize: 53989128,
    asarHash: '95fd0c18fa501f85a8ea61a89b1273f69a2fefef288196f141fd5856b96289d4',
};
const filter = 'tetrioplus/source/filters/korean-patch.js';
const bridge = "require(require('node:path').join(require('electron').app.getAppPath(), 'korean-bootstrap.cjs')).register(createRewriteFilter);\n";

export async function plusPlan(input, metadata, overlay) {
    const release = metadata ? JSON.parse(await readFile(metadata, 'utf8')) : originalRelease;
    assert.equal(release.desktop, 11, 'PLUS Desktop v11 버전을 확인하세요.');
    const { asarSize, asarHash } = verifyUpstreamAsar(input, release.version);
    if (release.zipUrl !== undefined) assert.equal(release.zipUrl, releaseUrls(release.version).zipUrl);
    if (release.asarSize !== undefined) assert.equal(asarSize, release.asarSize, 'PLUS 원본 크기가 다릅니다.');
    assert.equal(asarHash, release.asarHash, 'PLUS 원본 SHA-256이 다릅니다.');

    const textures = '"source/filters/generic-texture-request-filter.js"';
    const changes = new Map([
        ['tetrioplus/desktop-manifest.js', [textures, '"source/filters/korean-patch.js",\n    ' + textures]],
    ]);
    let additions;
    if (overlay) {
        // Keep the installed launcher and the uninstaller on their original paths.
        changes.set('tetrioplus/source/electron/electron-main.js', [
            "preload: path.join(app.getAppPath(), 'tetrioplus/source/electron/electron-browser-polyfill.js')",
            "preload: path.join(__dirname, 'electron-browser-polyfill.js')",
        ]);
        additions = new Map([[filter, Buffer.from(bridge)]]);
    } else {
        const { installationFiles } = await import('./signed-loader.mjs');
        additions = await installationFiles(metadata ? release : undefined);
        assert.ok(additions.has('korean-bootstrap.cjs') && additions.has(filter), 'PLUS 로더 파일이 없습니다.');
        changes.set('package.json', ['"main": "main.js"', '"main": "korean-bootstrap.cjs"']);
    }
    for (const [name, bytes] of additions) {
        assert.ok(!changes.has(name) && !name.includes('\\') && name.split('/').every(s => s && s !== '.' && s !== '..'), name);
        assert.ok(Buffer.isBuffer(bytes) && bytes.length, name);
        if (/\.[cm]?js$/.test(name)) new Script(bytes.toString('utf8'), { filename: name });
    }
    return { release, additions, changes };
}

// Compare the whole anchor once, then replace only its differing bytes. The
// offline recipe can copy every common prefix and suffix from the user's ASAR.
export function spliceFor(data, [before, after]) {
    const anchor = Buffer.from(before);
    const replacement = Buffer.from(after);
    const pos = data.indexOf(anchor);
    assert.ok(pos >= 0 && data.lastIndexOf(anchor) === pos, 'PLUS 원본에서 교체 위치를 특정할 수 없습니다. ' + before);
    let prefix = 0, suffix = 0;
    while (suffix < Math.min(anchor.length, replacement.length)
        && anchor.at(-1 - suffix) === replacement.at(-1 - suffix)) suffix++;
    while (prefix < Math.min(anchor.length, replacement.length) - suffix && anchor[prefix] === replacement[prefix]) prefix++;
    const start = pos + prefix, end = pos + anchor.length - suffix;
    const insert = replacement.subarray(prefix, replacement.length - suffix);
    const result = Buffer.concat([data.subarray(0, start), insert, data.subarray(end)]);
    return { start, end, insert, result };
}

export async function protectOutput(output, inputs) {
    if (!existsSync(output)) return;
    const dest = await stat(output);
    for (const input of inputs.filter(Boolean)) {
        const src = await stat(input);
        if (src.dev === dest.dev && src.ino === dest.ino) {
            throw new Error('원본 파일을 덮어쓸 수 없어요. 다른 출력 경로를 지정하세요.');
        }
    }
}

async function build(args) {
    const overlay = args.at(-1) === '--overlay';
    if (overlay) args.pop();
    const [input, destination, metadata] = args;
    if (!input || args.length > 3 || args.some(arg => arg.startsWith('--'))) {
        throw new Error('사용법: node scripts/build-plus.mjs <원본 app.asar> [출력 app.asar] [upstream.json] [--overlay]');
    }
    const output = destination ? resolve(destination) : resolve(import.meta.dirname, '../dist/plus/app.asar');
    await protectOutput(output, [input, metadata]);
    const { additions, changes } = await plusPlan(input, metadata, overlay);
    await mkdir(dirname(output), { recursive: true });
    const temp = await mkdtemp(join(dirname(output), '.build-plus-'));
    try {
        const root = join(temp, 'app');
        extractAll(input, root);
        for (const [name, edit] of changes) {
            const file = join(root, name);
            await writeFile(file, spliceFor(await readFile(file), edit).result);
        }
        for (const [name, bytes] of additions) {
            const file = join(root, name);
            await mkdir(dirname(file), { recursive: true });
            await writeFile(file, bytes, { flag: 'wx' });
        }
        const archive = join(temp, 'app.asar');
        await createPackage(root, archive);
        await rename(archive, output);
        console.log(output);
    } finally {
        await rm(temp, { recursive: true, force: true });
    }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await build(process.argv.slice(2));
