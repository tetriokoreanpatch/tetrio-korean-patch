// Build a recipe from the user's original ranges and the verified Korean additions.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { getRawHeader } from '@electron/asar';
import { plusPlan, protectOutput, spliceFor } from './build-plus.mjs';

const [input, reference, target, metadata] = process.argv.slice(2);
if (!target || process.argv.length > 6 || !/\.(html|json)$/.test(target)) {
    throw Error('사용법: node scripts/build-plus-offline.mjs <원본.asar> <검증된.asar> <출력.html|오버레이.json> [upstream.json]');
}
const overlay = target.endsWith('.json');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

function entries(path, bytes) {
    const { header, headerSize } = getRawHeader(resolve(path));
    const offset = 8 + headerSize;
    const files = new Map();
    const links = new Map();
    function walk(items, prefix) {
        for (const [name, item] of Object.entries(items)) {
            const key = prefix + name;
            if (item.files) walk(item.files, key + '/');
            else if (item.link !== undefined) links.set(key, item.link);
            else {
                assert.ok(!item.unpacked && Number.isSafeInteger(+item.offset) && +item.offset >= 0, key);
                const start = offset + Number(item.offset);
                assert.ok(Number.isSafeInteger(item.size) && item.size >= 0 && start + item.size <= bytes.length, key);
                const data = bytes.subarray(start, start + item.size);
                if (item.integrity) assert.equal(item.integrity.hash, sha(data), key);
                files.set(key, { start, data, executable: !!item.executable });
            }
        }
    }
    walk(header.files, '');
    return { files, links, directory: bytes.subarray(0, offset) };
}

await protectOutput(target, [input, reference, metadata]);
const { release, additions, changes } = await plusPlan(input, metadata, overlay);
const original = await readFile(input);
assert.equal(sha(original), release.asarHash);
const patched = await readFile(reference);
const source = entries(input, original);
const result = entries(reference, patched);
assert.deepEqual(result.links, source.links, 'PLUS 심볼릭 링크가 달라졌습니다.');
assert.deepEqual([...result.files.keys()].sort(), [...source.files.keys(), ...additions.keys()].sort());
for (const name of changes.keys()) assert.ok(source.files.has(name), name);

// Literals are limited to the new ASAR directory, additions and exact edits.
// In particular, unchanged portions of the launcher, manifest and preload
// script are all referenced by their offsets in the original ASAR.
const parts = [result.directory.toString('base64')];
function copy(start, size) {
    if (size === 0) return;
    const last = parts.at(-1);
    if (Array.isArray(last) && last[0] + last[1] === start) last[1] += size;
    else parts.push([start, size]);
}
let cursor = result.directory.length;
for (const [name, { start, data, executable }] of [...result.files].sort((a, b) => a[1].start - b[1].start)) {
    const old = source.files.get(name);
    assert.equal(executable, old?.executable ?? false, name);
    if (additions.has(name)) {
        assert.ok(data.equals(additions.get(name)), '패치 파일이 빌드 소스와 다릅니다. ' + name);
        parts.push(data.toString('base64'));
    } else if (changes.has(name)) {
        const edit = spliceFor(old.data, changes.get(name));
        assert.ok(data.equals(edit.result), '허용 범위 밖의 원본 변경 ' + name);
        copy(old.start, edit.start);
        parts.push(edit.insert.toString('base64'));
        copy(old.start + edit.end, old.data.length - edit.end);
    } else {
        assert.ok(data.equals(old.data), '예상하지 않은 파일 변경 ' + name);
        if (!data.length || start + data.length <= cursor) continue; // Duplicate ASAR extents.
        copy(old.start, old.data.length);
    }
    assert.equal(start, cursor, name);
    cursor += data.length;
}
assert.equal(cursor, patched.length);
const check = Buffer.concat(parts.map(p => Array.isArray(p)
    ? original.subarray(p[0], p[0] + p[1]) : Buffer.from(p, 'base64')));
assert.ok(check.equals(patched), '오프라인 패치 재구성에 실패했습니다.');
const recipe = { originalHash: release.asarHash, size: original.length, resultHash: sha(patched), parts };
let output = JSON.stringify(recipe);
if (!overlay) {
    const page = await readFile(new URL('./plus-offline.html', import.meta.url), 'utf8');
    assert.equal(page.split('@@RECIPE@@').length, 2);
    assert.ok(page.includes('@@VERSION@@'));
    output = page.replaceAll('@@VERSION@@', release.version).replace('@@RECIPE@@', () => output);
}
await mkdir(dirname(resolve(target)), { recursive: true });
await writeFile(target, output);
console.log(target, 'SHA-256', recipe.resultHash);
