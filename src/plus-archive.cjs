'use strict';

const { createHash } = require('node:crypto');
const { TextDecoder, types } = require('node:util');
const { crc32, inflateRawSync } = require('node:zlib');

const MiB = 1024 * 1024;
const filename = Buffer.from('app.asar');

function check(condition, step) {
    if (!condition) throw new Error('PLUS archive: ' + step);
}

function verify(bytes, size, hash) {
    check(bytes.length === size, 'size');
    check(createHash('sha256').update(bytes).digest('hex') === hash, 'SHA-256');
}

function download(bytes, size, hash, limit) {
    check(types.isUint8Array(bytes) && !types.isSharedArrayBuffer(bytes.buffer), 'input');
    check(size > 0 && size <= limit, 'download limit');
    const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    verify(buffer, size, hash);
    return buffer;
}

// Only the timestamp and Unix ownership fields used in the official ZIP.
// In particular, ZIP64 and alternate names are outside this format.
function checkExtras(extra) {
    const seen = new Set();
    while (extra.length) {
        check(extra.length >= 4, 'truncated extra field');
        const id = extra.readUInt16LE(0);
        const length = extra.readUInt16LE(2);
        check(!seen.has(id) && length + 4 <= extra.length, 'extra field');
        check((id === 0x5455 && [5, 9, 13].includes(length)) || (id === 0x7875 && length === 11), 'unsupported field');
        seen.add(id);
        extra = extra.subarray(4 + length);
    }
}

function extract(zip, size) {
    // Single disk, one entry, no comments, descriptors, gaps or trailing bytes.
    const end = zip.length - 22;
    check(end >= 30 + 46 && zip.readUInt32LE(end) === 0x06054b50, 'ZIP footer');
    check(zip.readUInt32LE(end + 4) === 0 && zip.readUInt16LE(end + 20) === 0, 'ZIP disk or comment');
    check(zip.readUInt16LE(end + 8) === 1 && zip.readUInt16LE(end + 10) === 1, 'ZIP entry count');
    const directory = zip.readUInt32LE(end + 16);
    check(directory >= 30 && directory + 46 <= end && directory + zip.readUInt32LE(end + 12) === end, 'ZIP directory');
    const entry = zip.subarray(directory, end);
    check(entry.readUInt32LE(0) === 0x02014b50 && entry.readUInt32LE(42) === 0, 'ZIP entry');
    check(entry.readUInt32LE(32) === 0 && !(entry.readUInt32LE(38) & 0x10), 'ZIP entry attributes');
    const type = entry.readUInt16LE(40) & 0xf000;
    check(type === 0 || type === 0x8000, 'regular file required');

    // The two headers must agree from "version needed" through name length.
    check(zip.readUInt32LE(0) === 0x04034b50 && zip.subarray(4, 28).equals(entry.subarray(6, 30)), 'ZIP headers');
    check(zip.readUInt16LE(4) === 20 && !(zip.readUInt16LE(6) & ~0x0806) && zip.readUInt16LE(8) === 8, 'DEFLATE required');
    check(zip.readUInt32LE(22) === size && zip.readUInt16LE(26) === filename.length, 'ZIP file metadata');
    check(zip.subarray(30, 38).equals(filename) && entry.subarray(46, 54).equals(filename), 'expected app.asar');
    const start = 38 + zip.readUInt16LE(28);
    check(start + zip.readUInt32LE(18) === directory && 54 + entry.readUInt16LE(30) === entry.length, 'ZIP layout');
    checkExtras(zip.subarray(38, start));
    checkExtras(entry.subarray(54));

    const { buffer, engine } = inflateRawSync(zip.subarray(start, directory), { maxOutputLength: size, info: true });
    check(engine.bytesWritten === directory - start && buffer.length === size, 'DEFLATE size');
    check(crc32(buffer) === zip.readUInt32LE(14), 'CRC32');
    return buffer;
}

// The caller authenticates the manifest before passing its upstream record.
// Authenticate both downloads before parsing JSON or inflating the ZIP.
function rebuildPlus(zipBytes, recipeBytes, upstream) {
    const { asarHash, asarSize, resultHash, resultSize } = upstream;
    for (const size of [asarSize, resultSize]) {
        check(Number.isSafeInteger(size) && size > 0 && size <= 96 * MiB, 'ASAR limit');
    }
    const zip = download(zipBytes, upstream.zipSize, upstream.zipHash, 32 * MiB);
    const data = download(recipeBytes, upstream.recipeSize, upstream.recipeHash, 12 * MiB);
    const recipe = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data));
    check(recipe && Object.keys(recipe).length === 4 && recipe.originalHash === asarHash
        && recipe.size === asarSize && recipe.resultHash === resultHash, 'recipe metadata');
    const { parts } = recipe;
    check(Array.isArray(parts) && parts.length > 0 && parts.length <= 65536, 'recipe parts');

    const original = extract(zip, asarSize);
    verify(original, asarSize, asarHash);
    const output = Buffer.alloc(resultSize);
    let cursor = 0;
    for (const part of parts) {
        let chunk;
        if (Array.isArray(part)) {
            const [offset, length] = part;
            check(part.length === 2 && Number.isSafeInteger(offset) && offset >= 0
                && Number.isSafeInteger(length) && length > 0 && offset + length <= asarSize, 'source range');
            chunk = original.subarray(offset, offset + length);
        } else {
            check(typeof part === 'string' && part.length > 0, 'literal');
            chunk = Buffer.from(part, 'base64');
            check(chunk.toString('base64') === part, 'base64');
        }
        check(cursor + chunk.length <= resultSize, 'output overflow');
        cursor += chunk.copy(output, cursor);
    }
    check(cursor === resultSize, 'incomplete output');
    verify(output, resultSize, resultHash);
    return output;
}

module.exports = { rebuildPlus };
