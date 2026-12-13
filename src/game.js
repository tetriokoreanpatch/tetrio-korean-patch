function translateGame(src) {
    if (src.includes('const __tetrioKoPrompts =')) return src;
    // @game-strings

    // 표시용 테이블의 값만 번역합니다. 키, 순서, 알 수 없는 값은 보존합니다.
    const lookup = (dict, key) => Object.hasOwn(dict, key) ? dict[key] : key;
    const effect = (match, prefix, key) => prefix + '"' + lookup(effects, key) + '"';
    src = src.replace(/(?:\bstatic\s+|\.)DisplayCounters\s*=\s*\{[^{};]{1,2048}\}/g, table =>
        table.replace(/(:\s*)"([^"\\]+)"/g, (_, prefix, key) => prefix + '"' + lookup(counters, key) + '"'));
    src = src.replace(/\bcleartypes:\[[^\[\]{};]{1,512}\]|\btspins:\{[^{};]{1,256}\}|\bextra:\{btb:[^{};]{1,512}\}/g,
        table => table.replace(/([:,\[]\s*)"([^"]+)"/g, effect));
    src = src.replace(/\["","hall of beginnings"(?:,"[a-z ]+")+\]/gi, table =>
        table.replace(/"([a-z ]+)"/gi, (literal, key) =>
            Object.hasOwn(floors, key.toLowerCase()) ? '"' + floors[key.toLowerCase()] + '"' : literal));

    // 효과가 만들어지는 곳만 대상으로 합니다. 축약된 변수 이름은 원본에서 가져옵니다.
    src = src.replace(/(\.fx\(([\w$]+\.stride)\s*\?\s*"countdown_stride"\s*:\s*"countdown"\)\.create\()"GO!"\)/g,
        '$1$2?"고!":"시작!")');
    src = src.replace(/(\.fx\("combo"\)\.create\([\w$]+\.stats\.combo\s*-\s*1\s*\+\s*" \\fc3)COMBO"\)/g, '$1콤보")');
    src = src.replace(/(\.UpdateCounterSubtitle\("finesse",\s*)`\$\{([\w$]+\.finesse\.faults)} fault\$\{1===\2\?"":"s"}`/g,
        '$1`실수 ${$2}개`');
    src = src.replace(/(\.topText\.text\s*=\s*)`floor (\$\{[\w$]+\s*\+\s*1})`/g, '$1`$2층`');
    src = src.replace(/(\.fx\("timeleft"\)\.create\(`)\\fc3FLOOR \\fc9(\$\{([\w$]+)})\\f3(?=\\n\\n\$\{[\w$]+\[\3\]}`\))/g,
        '$1\\fc9$2\\fc4층\\f3');
    src = src.replace(/(\._ticker\.text\s*=\s*`\$\{[\w$]+} \\fc3)PLAYING NOW`/g, '$1명 플레이 중`');
    src = src.replace(/(\.fx\("(?:countdown_stride|duorevive|clutch)"\)\.create\(|(?<![\w$.])create\(|\.shout\.text=)"([^"\\]+)"/g, effect);
    src = src.replace(/(\bnew [\w$]+\.Text\()"(BLIGHTED|HYPERSPEED!!!)"(?=,\{font:[\w$]+\.get\("hun"\))/g, effect);
    src = src.replace(/(\.fx\("timeleft"\)\.create|(?<![\w$.])create)\("(\d+)\\f3S LEFT"\)/g, '$1("$2\\f3초 남았습니다")');
    src = src.replace(/(\.fx\("clutch"\)\.create|(?<![\w$.])create)\(`(CLUTCH \\fc3X\\f5\$\{this\.S\.clutchCount}|\$\{this\.self\.cm\.constants\.Strings\.cleartypes\[this\.S\.clutchCount\]} CLUTCH)`\)/g,
        text => text.replace('CLUTCH', '클러치'));
    src = src.replace(/(\.b2bcharging[^?;{}]{1,70}\?"B2B \\fc3X":["`]B2B \\fc3X|\.text="B2B \\fc3X\\f50")/g,
        text => text.replaceAll('B2B ', '백투백 '));

    // 상대 시간 포맷에서 단위만 바꿉니다. 날짜 계산과 다른 숫자 형식은 건드리지 않습니다.
    const relativeTime = /\breturn\s+[\w$]+\s*>\s*1\s*\?\s*`\$\{[\w$]+} years`[^;]{1,768}?"an instant"/g;
    src = src.replace(relativeTime, formatter => formatter.replace(
        /(`\$\{(?:[\w$]+|Math\.floor\([\w$]+\))}) (year|month|day|hour|minute|second)s?`/g,
        (_, amount, unit) => amount + units[unit] + '`').replace('"an instant"', '"방금"'));

    // 듀오 양쪽의 표시 문구만 변환합니다. 게임이 관리하는 과제 객체는 수정하지 않습니다.
    const label = /this\.(?:_prompts\[\d+\]|_activePrompt)\.label(?=\.to(?:Upper|Lower)Case\(\))/g;
    if (label.test(src)) {
        const dict = JSON.stringify(prompts);
        src = src.replace(label, text => `(__tetrioKoPrompts[${text}] ?? ${text})`);
        src = `const __tetrioKoPrompts = Object.assign(Object.create(null), ${dict});\n${src}`;
    }
    return src;
}

function registerKoreanFilters(createRewriteFilter, loadAssets) {
    const enabledFor = async () => !!(await loadAssets());
    createRewriteFilter("Koreanify", "https://tetr.io/js/tetrio.js*", {
        enabledFor,
        async onStop(storage, url, src, callback) {
            const assets = await loadAssets();
            if (!assets || !src.includes('res/font/hun.fnt') || !src.includes('zenithRevivePrompts')) return;
            callback({
                type: 'text/javascript',
                data: translateGame(src) + '\n' + assets.ui,
                encoding: 'text',
            });
        },
    });

    for (const [ext, type] of [['png', 'image/png'], ['fnt', 'application/octet-stream']]) {
        createRewriteFilter('Korean Font ' + ext, 'https://tetr.io/res/font/hun.' + ext + '*', {
            enabledFor,
            async onStop(storage, url, src, callback) {
                const assets = await loadAssets();
                if (!assets) return;
                callback({ type, data: assets[ext], encoding: 'base64-data-url' });
            },
        });
    }
}

// GitHub Pages loader (Desktop 10). New builds provide their own assets.
let patchAssets;
registerKoreanFilters(createRewriteFilter, () => {
    if (!patchAssets) {
        patchAssets = downloadPatch().catch(error => {
            console.warn('TETR.IO 한국어 패치를 불러오지 못했어요.', error);
            return null;
        });
    }
    return patchAssets;
});

async function downloadPatch() {
    const base = 'https://tetriokoreanpatch.github.io/tetrio-korean-patch/';
    async function read(file) {
        const response = await fetch(base + file, { timeout: 8000 });
        if (!response.ok) throw new Error(file + ': ' + response.status);
        return Buffer.from(await response.arrayBuffer());
    }
    const [script, png, fnt] = await Promise.all([
        read('translate.js'),
        read('TETRIO_KOFONT_GENERATOR/output/hun.png'),
        read('TETRIO_KOFONT_GENERATOR/output/hun.fnt'),
    ]);
    const ui = script.toString('utf8');
    if (!ui.includes('const TRANSLATIONS =') || png.toString('hex', 0, 8) !== '89504e470d0a1a0a'
        || !fnt.toString('utf8').includes('file="hun.png"')) {
        throw new Error('잘못된 패치 파일');
    }
    return {
        ui,
        png: 'data:image/png;base64,' + png.toString('base64'),
        fnt: 'data:application/octet-stream;base64,' + fnt.toString('base64'),
    };
}
