import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { createPackage } from '@electron/asar';
import { zipSync } from 'fflate';
import { releaseUrls, selectRelease, unpackAsar, verifyUpstreamAsar } from '../scripts/plus-upstream.mjs';

function release(version, overrides = {}) {
    const { zipUrl, packageUrl } = releaseUrls(version);
    const tag = 'electron-' + version + '-tetrio-v11';
    return {
        tag_name: tag, name: tag, released_at: '2025-01-01T00:00:00Z', upcoming_release: false,
        assets: { links: [{ name: zipUrl.split('/').at(-1), url: packageUrl, direct_asset_url: zipUrl }] },
        ...overrides,
    };
}

test('PLUS resolves numeric stable Desktop v11 tags and rejects downgrades', () => {
    const list = [release('0.28.10'), release('0.28.9'), release('0.28.5')];
    for (const changes of [
        { upcoming_release: true }, { released_at: '2999-01-01' }, { prerelease: true },
        { name: '0.29.0 release candidate' }, { name: '0.29.0 beta2' },
        { tag_name: 'electron-0.29.0-rc1-tetrio-v11' }, { tag_name: 'electron-0.29.0-tetrio-v12' },
        { tag_name: 'electron-0.28.3-tetrio-v11' }, { tag_name: 'electron-0.29.0-tetrio-v11/other' },
    ]) {
        const bad = release('0.29.0', changes);
        assert.equal(selectRelease([bad, ...list]), '0.28.10');
        assert.throws(() => selectRelease([bad]), /No stable/);
    }
    assert.throws(() => releaseUrls('0.28.3'));
    assert.throws(() => releaseUrls('0.28.6/../../etc'));
});

test('PLUS requires both official GitLab URLs for the newest eligible release', () => {
    const { zipUrl, packageUrl } = releaseUrls('0.28.5');
    assert.equal(zipUrl, 'https://gitlab.com/UniQMG/tetrio-plus/-/releases/electron-0.28.5-tetrio-v11/downloads/tetrio-plus_v0.28.5_for_desktop_v11.asar.zip');
    assert.equal(packageUrl, 'https://gitlab.com/api/v4/projects/UniQMG%2Ftetrio-plus/packages/generic/release-assets/electron-0%2E28%2E5-tetrio-v11/tetrio-plus_v0%2E28%2E5_for_desktop_v11%2Easar%2Ezip');
    const ok = release('0.28.5');
    for (const key of ['url', 'direct_asset_url']) {
        for (const replacement of ['gitlab.com.evil.example', 'gitlab.com/other-project']) {
            const bad = release('0.28.6');
            const link = bad.assets.links[0];
            link[key] = link[key].replace('gitlab.com', replacement);
            assert.throws(() => selectRelease([ok, bad]), /Unexpected GitLab/);
        }
    }
    const bad = release('0.28.6');
    bad.assets.links.push(bad.assets.links[0]);
    assert.throws(() => selectRelease([ok, bad]), /Unexpected GitLab/);
});

test('PLUS only unpacks one bounded regular app.asar, validating its CRC', () => {
    const data = Buffer.from('test');
    const zip = entries => Buffer.from(zipSync(entries, { level: 0 }));
    const valid = zip({ 'app.asar': data });
    assert.ok(data.equals(unpackAsar(valid)));
    for (const name of ['../app.asar', '/app.asar', 'nested/app.asar', '..\\app.asar']) {
        assert.throws(() => unpackAsar(zip({ [name]: data })), /Unexpected ZIP/);
        assert.throws(() => unpackAsar(zip({ 'app.asar': data, [name]: data })), /Unexpected ZIP/);
    }
    const central = valid.indexOf(Buffer.from([80, 75, 1, 2]));
    const link = Buffer.from(valid);
    link.writeUInt32LE(0xa1ff0000, central + 38);
    assert.throws(() => unpackAsar(link), /Unexpected ZIP/);
    const large = Buffer.from(valid);
    large.writeUInt32LE(512 * 1024 * 1024, central + 24);
    assert.throws(() => unpackAsar(large), /Unexpected ZIP/);
    valid[38] ^= 1;
    assert.throws(() => unpackAsar(valid), /Corrupt/);
});

test('PLUS verifies the actual ASAR packages and loader without executing any bundled script', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'plus-upstream-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const root = join(dir, 'in');
    const bootstrap = 'source/bootstrap/electron/createRewriteFilter.js';
    const textures = 'source/filters/generic-texture-request-filter.js';
    const pkg = JSON.stringify({ name: 'tetrio-desktop', version: '11.0.0', main: 'main.js' });
    const fake = 'not a real desktop';
    const vanilla_hash = createHash('sha1').update(fake).digest('hex');
    const entries = {
        'package.json': pkg, 'package.json.orig': pkg,
        'tetrioplus/package.json': '{"name":"tetrioplus","version":"0.28.6"}',
        'tetrioplus/manifest.json': '{"version":"0.28.6"}',
        'app.asar.vanilla': fake,
        'main.js': "throw Error(); require('./tetrioplus/source/electron/electron-main')",
        'tetrioplus/desktop-manifest.js': JSON.stringify({ vanilla_hash, scripts: [bootstrap, textures] }),
        ['tetrioplus/' + bootstrap]: 'function createRewriteFilter(name, url, options) {}',
        ['tetrioplus/' + textures]: '',
        'tetrioplus/source/electron/electron-main.js':
            "manifest.browser_specific_settings.desktop_client.scripts; eval(megascript.join('')); await handler.options.onStop()",
    };
    let sequence = 0;
    async function archive(changes = {}) {
        for (const [key, content] of Object.entries({ ...entries, ...changes })) {
            const file = join(root, key);
            await mkdir(dirname(file), { recursive: true });
            await writeFile(file, content);
        }
        const file = join(dir, ++sequence + '.asar');
        await createPackage(root, file);
        return file;
    }
    const sample = await archive();
    assert.throws(() => verifyUpstreamAsar(sample, '0.28.5'), /Unexpected PLUS 0.28.5/);
    assert.throws(() => verifyUpstreamAsar(sample, '0.28.7'), /PLUS version/);
    assert.throws(() => verifyUpstreamAsar(sample, '0.28.6'), /vanilla image mismatch/);
    for (const [change, reason] of [
        [{ 'app.asar.vanilla': 'changed' }, /vanilla_hash/],
        [{ 'package.json.orig': pkg.replace('11.0.0', '12.0.0') }, /Unsupported Desktop/],
        [{ 'tetrioplus/desktop-manifest.js': JSON.stringify({ scripts: [textures, bootstrap] }) }, /filter order/],
        [{ 'tetrioplus/source/electron/electron-main.js': '' }, /script loader/],
        [{ ['tetrioplus/' + bootstrap]: '' }, /rewrite API/],
        [{ 'tetrioplus/source/filters/korean-patch.js': 'exists' }, /previously patched/],
    ]) {
        const file = await archive(change);
        assert.throws(() => verifyUpstreamAsar(file, '0.28.6'), reason);
    }
});
