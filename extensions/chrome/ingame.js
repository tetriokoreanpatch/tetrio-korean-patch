// TETR.IO의 부트스트랩이 읽는 게임 스크립트 한 건만 처리합니다.
// 다운로드나 실행은 게임에 맡기고, 새 로더 또는 오류 응답은 원문을 유지합니다.
const proto = XMLHttpRequest.prototype;
const open = proto.open;
const response = Object.getOwnPropertyDescriptor(proto, 'response').get;
const responseText = Object.getOwnPropertyDescriptor(proto, 'responseText').get;

function openGame(method, url, ...args) {
    const result = open.call(this, method, url, ...args);
    const target = new URL(url, document.baseURI);
    if (method.toUpperCase() !== 'GET' || target.origin !== location.origin ||
        target.pathname !== '/js/tetrio.js' || target.searchParams.has('bypass-tetrio-plus')) return result;

    if (proto.open === openGame) proto.open = open;
    let translated;
    function read(get) {
        const source = get.call(this);
        if (this.readyState !== 4 || this.status !== 200 || typeof source !== 'string'
            || this.responseURL !== target.href) return source;
        if (translated === undefined) {
            translated = source;
            if (source.includes('res/font/hun.fnt') && source.includes('zenithRevivePrompts')) {
                try {
                    translated = translateGame(source);
                } catch (error) {
                    console.warn('TETR.IO 인게임 번역을 건너뜁니다.', error);
                }
            }
        }
        return translated;
    }
    Object.defineProperties(this, {
        response: { configurable: true, get() { return read.call(this, response); } },
        responseText: { configurable: true, get() { return read.call(this, responseText); } },
    });
    return result;
}
proto.open = openGame;
