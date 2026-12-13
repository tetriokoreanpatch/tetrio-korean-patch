// Generate a patch recipe, never embed files from the upstream Desktop package.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { getRawHeader } from '@electron/asar';
import { bundledFilter } from './bundle-filter.mjs';

const [input, reference, target] = process.argv.slice(2);
if (!target || process.argv.length !== 5 || !target.endsWith('.html')) {
    throw Error('사용법: node scripts/build-plus-offline.mjs <원본.asar> <검증된.asar> <출력.html>');
}
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const originalHash = '95fd0c18fa501f85a8ea61a89b1273f69a2fefef288196f141fd5856b96289d4';
const filter = 'tetrioplus/source/filters/korean-patch.js';
const manifest = 'tetrioplus/desktop-manifest.js';
const additions = new Map([
    [filter, Buffer.from('(() => {\n' + await bundledFilter() + '\n})();\n')],
    ['tetrioplus/source/filters/OFL.txt', await readFile(new URL('../fonts/OFL.txt', import.meta.url))],
]);

function entries(path, bytes) {
    const { header, headerSize } = getRawHeader(resolve(path));
    const offset = 8 + headerSize;
    const files = new Map();
    function walk(items, prefix) {
        for (const [name, item] of Object.entries(items)) {
            const key = prefix + name;
            if (item.files) walk(item.files, key + '/');
            else if (item.link === undefined && item.size > 0) {
                assert.ok(!item.unpacked && Number.isSafeInteger(+item.offset), key);
                const start = offset + Number(item.offset);
                files.set(key, { start, data: bytes.subarray(start, start + item.size) });
            }
        }
    }
    walk(header.files, '');
    return { files, directory: bytes.subarray(0, offset) };
}

const original = await readFile(input);
assert.equal(sha(original), originalHash, 'PLUS 0.28.5 / Desktop v11 원본이 필요합니다.');
const patched = await readFile(reference);
const source = entries(input, original);
const result = entries(reference, patched);
assert.deepEqual([...result.files.keys()].sort(), [...source.files.keys(), ...additions.keys()].sort());

// Pairs refer to a range of the user's original file. Only the rebuilt ASAR
// directory, one new manifest line, the Korean filter and its OFL are literals.
const parts = [result.directory.toString('base64')];
function copy(start, size) {
    const last = parts.at(-1);
    if (Array.isArray(last) && last[0] + last[1] === start) last[1] += size;
    else parts.push([start, size]);
}
let cursor = result.directory.length;
for (const [name, { start, data }] of [...result.files].sort((a, b) => a[1].start - b[1].start)) {
    const old = source.files.get(name);
    if (additions.has(name)) {
        assert.ok(data.equals(additions.get(name)), '패치 파일이 빌드 소스와 다릅니다. ' + name);
        parts.push(data.toString('base64'));
    } else if (name === manifest) {
        const line = Buffer.from('"source/filters/korean-patch.js",\n    ');
        const index = data.indexOf(line);
        assert.ok(index > 0 && Buffer.concat([data.subarray(0, index), data.subarray(index + line.length)]).equals(old.data));
        copy(old.start, index);
        parts.push(line.toString('base64'));
        copy(old.start + index, old.data.length - index);
    } else {
        assert.ok(data.equals(old.data), '예상하지 않은 파일 변경 ' + name);
        if (start + data.length <= cursor) continue; // ASAR may share identical extents.
        copy(old.start, old.data.length);
    }
    assert.equal(start, cursor, name);
    cursor += data.length;
}
assert.equal(cursor, patched.length);
const check = Buffer.concat(parts.map(p => Array.isArray(p)
    ? original.subarray(p[0], p[0] + p[1]) : Buffer.from(p, 'base64')));
assert.ok(check.equals(patched), '오프라인 패치 재구성에 실패했습니다.');
const recipe = { originalHash, size: original.length, resultHash: sha(patched), parts };
const page = await readFile(new URL('./plus-offline.html', import.meta.url), 'utf8');
assert.equal(page.split('@@RECIPE@@').length, 2);
await mkdir(dirname(resolve(target)), { recursive: true });
await writeFile(target, page.replace('@@RECIPE@@', () => JSON.stringify(recipe)));
console.log(target, 'SHA-256', recipe.resultHash);
