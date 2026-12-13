// Firefox용 PLUS 필터 어댑터. 변환에 실패하면 원본 바이트를 그대로 전달합니다.
function createRewriteFilter(name, url, options) {
    browser.webRequest.onBeforeRequest.addListener(request => {
        if (new URL(request.url).searchParams.has('bypass-tetrio-plus')) return;
        const filter = browser.webRequest.filterResponseData(request.requestId);
        const chunks = [];
        filter.ondata = event => chunks.push(event.data);
        filter.onstop = async () => {
            let output;
            try {
                const src = request.url.startsWith('https://tetr.io/js/') ? await new Blob(chunks).text() : null;
                await options.onStop(null, request.url, src, ({ data, encoding }) => {
                    output = encoding === 'text'
                        ? new TextEncoder().encode(data)
                        : Uint8Array.from(atob(data.split(',')[1]), char => char.charCodeAt(0));
                });
            } catch (error) {
                console.warn(name, error);
            }
            try {
                if (output) filter.write(output);
                else for (const chunk of chunks) filter.write(chunk);
            } finally {
                filter.close();
            }
        };
    }, { urls: [url] }, ['blocking']);
}
