import { readFile } from 'node:fs/promises';
import { brotliCompressSync, constants } from 'node:zlib';
import { Script } from 'node:vm';
import { bundledUI } from './bundle-filter.mjs';

const read = (name, encoding) => readFile(new URL('../' + name, import.meta.url), encoding);

export async function patchBytes() {
    const source = await read('tetrioplus.js', 'utf8');
    const end = source.indexOf('function registerKoreanFilters(');
    if (end < 0) throw Error('Missing game script boundary');
    const game = source.slice(0, end);
    const ui = await bundledUI();
    new Script(game);
    new Script(ui);
    const png = 'data:image/png;base64,' + await read('TETRIO_KOFONT_GENERATOR/output/hun.png', 'base64');
    const fnt = 'data:application/octet-stream;base64,' + await read('TETRIO_KOFONT_GENERATOR/output/hun.fnt', 'base64');
    return brotliCompressSync(JSON.stringify({ ui, game, png, fnt }), {
        params: { [constants.BROTLI_PARAM_QUALITY]: 5 },
    });
}

export async function installationFiles(upstream = {
    version: '0.28.5', asarHash: '95fd0c18fa501f85a8ea61a89b1273f69a2fefef288196f141fd5856b96289d4',
}) {
    const config = {
        version: upstream.version, asarHash: upstream.asarHash,
        publicKey: await read('plus/public-key.pem', 'utf8'),
        sequence: Number(process.env.GITHUB_RUN_ID || 0),
    };
    if (!Number.isSafeInteger(config.sequence) || config.sequence < 0) throw Error('Invalid build sequence');
    return new Map([
        ['korean-bootstrap.cjs', await read('src/korean-bootstrap.cjs')],
        ['plus-signed.cjs', await read('src/plus-signed.cjs')],
        ['plus-archive.cjs', await read('src/plus-archive.cjs')],
        ['korean-default.bin', await patchBytes()],
        ['korean-release.json', Buffer.from(JSON.stringify(config))],
        ['tetrioplus/source/filters/OFL.txt', await read('fonts/OFL.txt')],
        ['tetrioplus/source/filters/korean-patch.js', Buffer.from(
            "require(require('node:path').join(require('electron').app.getAppPath(), 'korean-bootstrap.cjs')).register(createRewriteFilter);\n"
        )],
    ]);
}
