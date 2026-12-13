import { readFile } from 'node:fs/promises';

const read = (file, encoding) => readFile(new URL('../' + file, import.meta.url), encoding);

export async function bundledUI() {
    let source = await read('translate.js', 'utf8');
    for (const name of [
        'chat-ko', 'menu-ko', 'marks-ko', 'time-ko',
        'config-medium-ko', 'config-bold-ko', 'config-condensed-medium-ko', 'config-condensed-bold-ko',
    ]) {
        const font = await read(`fonts/${name}.woff2`, 'base64');
        const url = `https://tetriokoreanpatch.github.io/tetrio-korean-patch/fonts/${name}.woff2`;
        if (!source.includes(url)) throw new Error('글꼴 경로를 확인하세요. ' + name);
        source = source.replace(url, 'data:font/woff2;base64,' + font);
    }
    return source;
}

export async function bundledFilter({ contentScript = false } = {}) {
    const source = await read('tetrioplus.js', 'utf8');
    const end = source.indexOf('// GitHub Pages loader');
    if (end < 0) throw new Error('PLUS 필터와 로더의 경계를 확인하세요.');
    const assets = {
        ui: contentScript ? '' : await bundledUI(),
        png: 'data:image/png;base64,' + await read('TETRIO_KOFONT_GENERATOR/output/hun.png', 'base64'),
        fnt: 'data:application/octet-stream;base64,' + await read('TETRIO_KOFONT_GENERATOR/output/hun.fnt', 'base64'),
    };
    if (!contentScript) {
        const { desktopFilter } = await import('./plus-filter.mjs');
        return desktopFilter(assets);
    }
    return source.slice(0, end) +
        `const assets = ${JSON.stringify(assets)};\nregisterKoreanFilters(createRewriteFilter, () => assets);\n`;
}
