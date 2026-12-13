import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Script } from 'node:vm';
import { createPackage, extractAll } from '@electron/asar';
import { bundledFilter } from './bundle-filter.mjs';

// https://gitlab.com/UniQMG/tetrio-plus/-/releases/electron-0.28.5-tetrio-v11
// 압축을 푼 원본 app.asar의 해시입니다. 다른 버전은 로더 구조부터 확인하세요.
const upstreamHash = '95fd0c18fa501f85a8ea61a89b1273f69a2fefef288196f141fd5856b96289d4';
const [input, destination] = process.argv.slice(2);
if (!input || process.argv.length > 4) {
    throw new Error('사용법: node scripts/build-plus.mjs <원본 app.asar> [출력 app.asar]');
}
const output = destination ? resolve(destination) : resolve(import.meta.dirname, '../dist/plus/app.asar');
if (existsSync(output)) {
    const [src, dest] = await Promise.all([stat(input), stat(output)]);
    if (src.dev === dest.dev && src.ino === dest.ino) {
        throw new Error('원본 파일을 덮어쓸 수 없어요. 다른 출력 경로를 지정하세요.');
    }
}
if (createHash('sha256').update(await readFile(input)).digest('hex') !== upstreamHash) {
    throw new Error('TETR.IO PLUS 0.28.5 (Desktop v11) ZIP에서 꺼낸 원본 app.asar가 필요해요.');
}

await mkdir(dirname(output), { recursive: true });
const temp = await mkdtemp(join(dirname(output), '.build-plus-'));
try {
    const root = join(temp, 'app');
    extractAll(input, root);
    const plus = join(root, 'tetrioplus');
    const manifestPath = join(plus, 'desktop-manifest.js');
    const manifest = await readFile(manifestPath, 'utf8');
    // PLUS에서 직접 지정한 HUN 글꼴은 기본 한국어 글꼴보다 우선합니다.
    const textures = '"source/filters/generic-texture-request-filter.js"';
    if (!manifest.includes(textures)) throw new Error('PLUS 필터 목록을 찾지 못했어요.');

    // PLUS는 모든 필터를 한 스코프에서 실행하므로 한국어 패치의 변수만 격리합니다.
    const filterPath = 'source/filters/korean-patch.js';
    const filter = `(() => {\n${await bundledFilter()}\n})();\n`;
    new Script(filter, { filename: filterPath });
    await writeFile(join(plus, filterPath), filter, { flag: 'wx' });
    await copyFile(new URL('../fonts/OFL.txt', import.meta.url), join(plus, 'source/filters/OFL.txt'));
    await writeFile(manifestPath, manifest.replace(textures, `"${filterPath}",\n    ${textures}`));

    // 모든 파일을 묶은 뒤에만 이전 빌드를 교체합니다.
    const archive = join(temp, 'app.asar');
    await createPackage(root, archive);
    await rename(archive, output);
    console.log(output);
} finally {
    await rm(temp, { recursive: true, force: true });
}
