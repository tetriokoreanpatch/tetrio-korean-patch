// Build outside the signing job. No installer ever contains a signing secret,
// a complete upstream ASAR or the GitLab ZIP.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { extractFile } from '@electron/asar';
import { patchBytes } from './signed-loader.mjs';
import archive from '../src/plus-archive.cjs';
import signed from '../src/plus-signed.cjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const sequence = Number(process.env.GITHUB_RUN_ID);
assert.ok(Number.isSafeInteger(sequence) && sequence > 0, 'Missing release sequence');
const [input, output] = process.argv.slice(2).map(p => resolve(p));
const dir = join(output, 'plus');
const v2 = join(dir, 'v2');
const source = join(input, 'app.asar');
const metadata = join(input, 'upstream.json');
const upstream = JSON.parse(await readFile(metadata));
const patch = await patchBytes();
signed.compile(patch);
const work = await mkdtemp(join(input, '.build-'));
const run = (name, ...args) => execFileSync(process.execPath, [join(import.meta.dirname, name), ...args], { stdio: 'inherit' });
try {
    const installer = join(work, 'installer.asar');
    const overlay = join(work, 'overlay.asar');
    const recipePath = join(work, 'overlay.json');
    const page = join(dir, 'index.html');
    await mkdir(v2, { recursive: true });
    run('build-plus.mjs', source, installer, metadata);
    run('build-plus-offline.mjs', source, installer, page, metadata);
    assert.ok(extractFile(installer, 'korean-default.bin').equals(patch));
    const config = JSON.parse(extractFile(installer, 'korean-release.json'));
    assert.equal(config.sequence, sequence);
    assert.equal(config.publicKey, await readFile(join(dir, 'public-key.pem'), 'utf8'));
    run('build-plus.mjs', source, overlay, metadata, '--overlay');
    run('build-plus-offline.mjs', source, overlay, recipePath, metadata);
    const recipe = await readFile(recipePath);
    const result = await readFile(overlay);
    Object.assign(upstream, {
        recipeHash: sha(recipe), recipeSize: recipe.length,
        resultHash: sha(result), resultSize: result.length,
    });
    // Exercise the same ZIP parser, limits and byte ranges the app will use.
    const zip = await readFile(join(input, 'original.zip'));
    assert.ok(archive.rebuildPlus(zip, recipe, upstream).equals(result));
    const manifest = {
        schema: 2, desktop: 11, sequence,
        patch: { hash: sha(patch), size: patch.length }, upstream,
        installerHash: sha(await readFile(page)), commit: process.env.GITHUB_SHA,
    };
    await writeFile(join(v2, manifest.patch.hash + '.bin'), patch);
    await writeFile(join(v2, upstream.recipeHash + '.json'), recipe);
    await writeFile(join(v2, 'payload.json'), JSON.stringify(manifest));
    console.log('PLUS', upstream.version, 'patch SHA-256', manifest.patch.hash);
    // Don't invalidate the installer and client caches on every scheduled poll.
    let publish = true;
    if (process.env.GITHUB_EVENT_NAME === 'schedule') {
        const res = await fetch('https://tetriokoreanpatch.github.io/tetrio-korean-patch/plus/v2/manifest.json', {
            signal: AbortSignal.timeout(15000), redirect: 'error',
        });
        if (res.status !== 404) {
            assert.equal(res.status, 200);
            const current = signed.readManifest(await res.text(), { ...config, version: '0.0.0', sequence: 0 });
            assert.ok(current.sequence < sequence, 'A newer build has already been deployed');
            publish = current.commit !== manifest.commit || current.upstream.asarHash !== upstream.asarHash ||
                current.patch.hash !== manifest.patch.hash;
        }
    }
    if (process.env.GITHUB_OUTPUT) {
        await appendFile(process.env.GITHUB_OUTPUT, 'publish=' + (publish ? 'yes' : 'no') + '\n');
    }
} finally {
    await rm(work, { recursive: true, force: true });
}
