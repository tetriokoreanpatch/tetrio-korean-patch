// Desktop v11의 메인 프로세스가 제공하는 app, path, fs, crypto를 사용합니다.
async function loadKoreanCatalog(builtin, validate) {
    const url = 'https://tetriokoreanpatch.github.io/tetrio-korean-patch/plus/catalog-v1.json';
    const limit = 1024 * 1024;
    if (typeof app === 'undefined' || !/^[0-9a-f]{1,128}$/i.test(builtin.revision)) return builtin;

    let cache;
    try {
        cache = path.join(app.getPath('userData'), 'tetrio-korean-catalog-v1-' + builtin.revision + '.json');
    } catch {} // 쓰기 권한이 없는 환경에서도 이번 실행에 사용할 번역은 받을 수 있습니다.

    // 압축 전송이나 Content-Length 생략 시에도 실제 읽은 바이트를 제한합니다.
    async function readCatalog(stream) {
        const buffer = Buffer.alloc(limit);
        let size = 0;
        for await (const chunk of stream) {
            if (size + chunk.byteLength > limit) throw new Error('catalog size');
            buffer.set(chunk, size);
            size += chunk.byteLength;
        }
        const bytes = buffer.subarray(0, size);
        const catalog = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
        if (validate(catalog) !== true) throw new Error('invalid catalog');
        return { bytes, catalog };
    }

    async function download() {
        const controller = new AbortController();
        let timer;
        const timeout = new Promise((_, reject) => {
            timer = setTimeout(() => {
                controller.abort();
                reject(new Error('catalog timeout'));
            }, 1800);
        });
        async function request() {
            const response = await fetch(url, {
                method: 'GET', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
                headers: { Accept: 'application/json' }, signal: controller.signal,
            });
            if (response.status !== 200 || response.redirected || Number(response.headers.get('content-length')) > limit) {
                throw new Error('catalog response');
            }
            return readCatalog(response.body);
        }
        try {
            return await Promise.race([request(), timeout]);
        } finally {
            clearTimeout(timer);
            controller.abort();
        }
    }

    let result;
    try {
        result = await download();
    } catch {
        try {
            if (cache) return (await readCatalog(fs.createReadStream(cache))).catalog;
        } catch {}
        return builtin;
    }

    // 검증을 통과한 원문만 같은 디렉터리에서 교체합니다. 저장 실패는 현재 세션에 영향을 주지 않습니다.
    if (cache) {
        try {
            const temp = cache + '.' + crypto.randomUUID() + '.tmp';
            try {
                await fs.promises.writeFile(temp, result.bytes, { flag: 'wx', mode: 0o600 });
                await fs.promises.rename(temp, cache);
            } catch (error) {
                if (error.code !== 'EEXIST') await fs.promises.unlink(temp).catch(() => {});
            }
        } catch {}
    }
    return result.catalog;
}
