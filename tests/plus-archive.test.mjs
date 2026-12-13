import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { zipSync } from 'fflate';
import { rebuildPlus } from '../src/plus-archive.cjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => Buffer.from(JSON.stringify(value));
const source = Buffer.from('abcdef');
const literal = Buffer.from('안녕').toString('base64');
const result = Buffer.from('ef안녕abc');
const archive = Buffer.from(zipSync({ 'app.asar': source }));
const patch = {
    originalHash: hash(source), size: source.length, resultHash: hash(result),
    parts: [[4, 2], literal, [0, 3]],
};

// Tests of structural checks supply matching outer hashes for altered fixtures.
function rebuild({ zip = archive, recipe = json(patch), upstream = {} } = {}) {
    return rebuildPlus(zip, recipe, {
        version: '0.28.5', desktop: 11, zipUrl: 'https://example.invalid/plus.zip',
        zipHash: hash(zip), zipSize: zip.length, recipeHash: hash(recipe), recipeSize: recipe.length,
        asarHash: hash(source), asarSize: source.length, resultHash: hash(result), resultSize: result.length,
        ...upstream,
    });
}

test('PLUS combines noncontiguous source ranges and UTF-8 literals from exact byte views', () => {
    const padded = Buffer.concat([Buffer.of(0), archive, Buffer.of(0)]);
    const zip = new Uint8Array(padded.buffer, padded.byteOffset + 1, archive.length);
    const actual = rebuild({ zip });
    assert.deepEqual(actual, result);
    actual.fill(0);
    assert.deepEqual(Buffer.from(zip), archive);
    assert.deepEqual(rebuild(), result);
});

test('PLUS authenticates the two downloads before either parser runs and caps declared sizes', () => {
    const invalid = Buffer.of(255);
    assert.throws(() => rebuild({ zip: invalid, upstream: { recipeHash: hash(invalid) } }), /SHA-256/);
    assert.throws(() => rebuild({ recipe: invalid, upstream: { zipHash: hash(invalid) } }), /SHA-256/);
    assert.throws(() => rebuild({ recipe: invalid }), /utf-8/i);
    assert.throws(() => rebuild({ recipe: Buffer.from('{') }), SyntaxError);
    for (const key of ['zipSize', 'recipeSize', 'asarSize', 'resultSize']) {
        for (const value of [0, -1, 1.5, 2 ** 32, '10', NaN]) {
            assert.throws(() => rebuild({ upstream: { [key]: value } }), /limit|size/);
        }
    }
});

test('PLUS requires a single unencrypted DEFLATE entry named app.asar and matching headers', () => {
    for (const zip of [
        zipSync({ 'alt.asar': source }),
        zipSync({ 'app.asar': source, 'extra': source }),
        zipSync({ 'app.asar': source }, { level: 0 }),
        archive.subarray(0, -1),
        Buffer.concat([archive, Buffer.of(0)]),
    ]) assert.throws(() => rebuild({ zip }));

    const end = archive.length - 22;
    const central = archive.readUInt32LE(end + 16);
    for (const change of [
        b => b.writeUInt32LE(0, 0),
        b => b.writeUInt32LE(0, central),
        b => b.writeUInt16LE(1, end + 4),
        b => b.writeUInt32LE(1, central + 42),
        b => b.writeUInt16LE(0xa1ff, central + 40), // symbolic link
        b => b.writeUInt16LE(1, central + 30),
        b => b.writeUInt16LE(1, 28),
        b => b.writeUInt8(0xe1, 30), // same low seven bits as 'a'
        b => b.writeUInt8(0x62, central + 46),
        b => b.writeUInt32LE(1, 18),
        b => { b.writeUInt16LE(1, 6); b.writeUInt16LE(1, central + 8); },
        b => { b.writeUInt32LE(0, 14); b.writeUInt32LE(0, central + 16); },
    ]) {
        const zip = Buffer.from(archive);
        change(zip);
        assert.throws(() => rebuild({ zip }), /PLUS archive/);
    }
});

test('PLUS limits decompression to the signed size and rejects unused compressed bytes', () => {
    const bomb = Buffer.from(zipSync({ 'app.asar': Buffer.alloc(4096) }));
    const central = bomb.readUInt32LE(bomb.length - 6);
    bomb.writeUInt32LE(source.length, 22);
    bomb.writeUInt32LE(source.length, central + 24);
    assert.throws(() => rebuild({ zip: bomb }), { code: 'ERR_BUFFER_TOO_LARGE' });

    const start = archive.readUInt32LE(archive.length - 6);
    const zip = Buffer.concat([archive.subarray(0, start), Buffer.of(0), archive.subarray(start)]);
    zip.writeUInt32LE(start + 1, zip.length - 6);
    zip.writeUInt32LE(archive.readUInt32LE(18) + 1, 18);
    zip.writeUInt32LE(zip.readUInt32LE(18), start + 1 + 20);
    assert.throws(() => rebuild({ zip }), /DEFLATE size/);
});

test('PLUS validates exact recipe fields, source ranges and canonical base64', () => {
    for (const change of [
        { extra: true }, { size: 0 }, { originalHash: hash(result) }, { resultHash: hash(source) },
        { parts: null }, { parts: [] }, { parts: Array(65537).fill(0) },
    ]) assert.throws(() => rebuild({ recipe: json({ ...patch, ...change }) }), /recipe/);
    for (const part of [
        [-1, 2], [0.5, 2], [1, 1.1], [3, 0], [4, 3], [4, 2, 1], [0, Number.MAX_SAFE_INTEGER],
        {}, null, 0, '', literal + '!', literal + '=', literal + '\n',
    ]) {
        const parts = [part, ...patch.parts];
        assert.throws(() => rebuild({ recipe: json({ ...patch, parts }) }), /range|literal|base64/);
    }
});

test('PLUS verifies both ASAR digests and the exact output length independently of the recipe', () => {
    const bad = hash(Buffer.of(1));
    for (const [field, key] of [['originalHash', 'asarHash'], ['resultHash', 'resultHash']]) {
        const recipe = json({ ...patch, [field]: bad });
        assert.throws(() => rebuild({ recipe, upstream: { [key]: bad } }), /SHA-256/);
    }
    assert.throws(() => rebuild({ upstream: { resultSize: result.length - 1 } }), /overflow/);
    assert.throws(() => rebuild({ upstream: { resultSize: result.length + 1 } }), /incomplete/);
});
