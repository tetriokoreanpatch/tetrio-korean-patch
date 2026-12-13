import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import { bundledFilter, bundledUI } from './bundle-filter.mjs';

const root = join(import.meta.dirname, '..');
// 새 AMO 등록본은 기존 확장과 ID와 출력 경로를 분리합니다.
const newListing = process.argv.includes('--firefox-new-listing');
const browsers = newListing ? ['firefox'] : ['chrome', 'firefox'];
const common = {
    'translate.js': Buffer.from(await bundledUI()),
    'OFL.txt': await readFile(join(root, 'fonts/OFL.txt')),
};

for (const browser of browsers) {
    const input = join(root, 'extensions', browser);
    const dir = join(root, 'dist', newListing ? 'firefox-bicheondev' : browser);
    const files = { ...common, 'manifest.json': await readFile(join(input, 'manifest.json')) };
    const manifest = JSON.parse(files['manifest.json']);
    if (newListing) {
        const chrome = JSON.parse(await readFile(join(root, 'extensions/chrome/manifest.json')));
        manifest.name = chrome.name;
        manifest.description = chrome.description;
        manifest.browser_specific_settings.gecko.id = 'tetrio-korean-patch@bicheon.dev';
        files['manifest.json'] = Buffer.from(JSON.stringify(manifest, null, 2) + '\n');
    }
    const icon = await readFile(join(browser === 'chrome' ? input : join(root, 'extensions'), 'icon.png'));
    const size = browser === 'chrome' ? 128 : 512;
    if (icon.readUInt32BE(16) !== size || icon.readUInt32BE(20) !== size ||
        manifest.icons[size] !== 'icon.png') {
        throw new Error(browser + ' 아이콘 크기와 manifest.json을 확인하세요.');
    }
    files['icon.png'] = icon;
    if (browser === 'chrome') {
        const source = await readFile(join(root, 'tetrioplus.js'), 'utf8');
        const end = source.indexOf('function registerKoreanFilters(');
        if (end < 0) throw new Error('인게임 번역 함수를 찾지 못했어요.');
        const chrome = await readFile(join(input, 'ingame.js'), 'utf8');
        files['ingame.js'] = Buffer.from(`(() => {\n${source.slice(0, end)}${chrome}\n})();\n`);
        files['fonts.json'] = await readFile(join(input, 'fonts.json'));
        for (const file of ['hun.png', 'hun.fnt']) {
            files[file] = await readFile(join(root, 'TETRIO_KOFONT_GENERATOR/output', file));
        }
    } else {
        files['rewrite.js'] = await readFile(join(input, 'rewrite.js'));
        files['filter.js'] = Buffer.from(await bundledFilter({ contentScript: true }));
    }
    await mkdir(dir, { recursive: true });
    for (const [file, data] of Object.entries(files)) await writeFile(join(dir, file), data);
    const archive = dir + '.zip';
    await writeFile(archive, zipSync(files, { mtime: new Date(2000, 0, 1) }));
    console.log(archive);
}
