// PIXI가 이미 읽은 보드에서 제목의 픽셀만 확인합니다. 원본과 애니메이션은 그대로 둡니다.
function koreanQueueLabels(labels) {
    // 프레임 안의 x, y, 폭, 높이, 기본 글자 RGBA의 FNV-1a, 역방향 글자의 FNV-1a
    const generic = {
        NEXT: [6, 8, 170, 58, 3783540853],
        HOLD: [6, 8, 170, 58, 2059322516],
        REPLAY: [81, 4, 269, 66, 1204526155],
    };
    const zenith = {
        HOLD: [130, 105, 213, 94, 2161107279, 262729504],
        NEXT: [266, 105, 213, 94, 1067893812, 1537699607],
    };
    const cache = new WeakMap();
    function localized(texture, renderer, key) {
        const base = texture.baseTexture;
        const image = base.resource?.source;
        const frame = texture.frame;
        // 동적 텍스처, 동영상, 사용자 지정 캔버스는 건드리지 않습니다.
        if (!frame || !(image instanceof HTMLImageElement || image instanceof ImageBitmap)) return;
        const isZenith = frame.width === 610 && (frame.height === 630 || frame.height === 1734);
        const normal = frame.width === 474 && frame.height === 142;
        const replay = frame.width === 396 && frame.height === 77;
        if (!isZenith && !normal && !replay) return;
        const spec = (isZenith ? zenith : generic)[key];
        if (!spec) return;
        const [x, y, w, h, plain, reversed] = spec;
        const index = [key, frame.x, frame.y, frame.width, frame.height].join('/');
        if (!cache.has(image)) cache.set(image, new Map());
        const textures = cache.get(image);
        const cached = textures.get(index);
        if (cached === null || (cached && !cached.destroyed && !cached.baseTexture?.destroyed)) return cached;
        const patch = document.createElement('canvas');
        patch.width = w;
        patch.height = h;
        const ctx = patch.getContext('2d');
        ctx.drawImage(image, frame.x + x, frame.y + y, w, h, 0, 0, w, h);
        const pixels = ctx.getImageData(0, 0, w, h);
        let hash = 2166136261;
        for (const byte of pixels.data) hash = Math.imul(hash ^ byte, 16777619);
        hash >>>= 0;
        if (hash !== plain && hash !== reversed) {
            textures.set(index, null);
            return;
        }

        // 양끝의 바탕색을 행마다 복원해 제니스의 그라데이션과 리플레이의 반투명을 유지합니다.
        for (let row = 0; row < h; row++) {
            const start = row * w * 4;
            for (let i = start + 4; i < start + w * 4; i += 4) pixels.data.copyWithin(i, start, start + 4);
        }
        ctx.putImageData(pixels, 0, 0);
        ctx.font = '64px HUN, sans-serif';
        const text = labels[key];
        const m = ctx.measureText(text);
        const width = m.actualBoundingBoxRight + m.actualBoundingBoxLeft;
        const height = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
        if (!(width > 0 && height > 0)) return;
        const scale = (isZenith ? 54 : 50) / height;
        const left = replay ? (w - scale * width) / 2 :
            isZenith ? (key === 'NEXT' ? w - scale * width - 19 : 20) : 4;
        ctx.translate(left + scale * m.actualBoundingBoxLeft, (h - scale * height) / 2 + scale * m.actualBoundingBoxAscent);
        ctx.scale(scale, scale);
        ctx.lineWidth = (replay ? 7 : isZenith ? 3 : 1.5) / scale;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = hash === reversed ? '#8a103a' : '#000';
        ctx.fillStyle = hash === reversed ? '#bd204b' : replay ? '#fff' : '#000';
        if (hash === reversed) {
            ctx.shadowColor = '#f94183';
            ctx.shadowBlur = 10;
        }
        if (replay) ctx.globalCompositeOperation = 'source-atop';
        ctx.strokeText(text, 0, 0);
        if (replay) ctx.globalCompositeOperation = 'source-over';
        ctx.fillText(text, 0, 0);
        // 4096² 보드 전체를 복제하지 않고 해당 옆 칸만 렌더러의 텍스처로 캐시합니다.
        const panel = document.createElement('canvas');
        panel.width = frame.width;
        panel.height = frame.height;
        const surface = panel.getContext('2d');
        surface.drawImage(image, frame.x, frame.y, panel.width, panel.height, 0, 0, panel.width, panel.height);
        surface.clearRect(x, y, w, h);
        surface.drawImage(patch, x, y);
        const result = new renderer.Texture(new renderer.BaseTexture(panel));
        textures.set(index, result);
        return result;
    }
    return (sprite, renderer, key) => {
        const texture = sprite.texture;
        const base = texture?.baseTexture;
        // 움직이는 스킨의 첫 프레임만 고정하거나 회전·잘림 영역에 덧그리지 않습니다.
        const stale = () => sprite.destroyed || sprite.texture !== texture || !base || base.destroyed
            || texture.destroyed || texture.rotate || texture.trim || sprite.textures?.length > 1;
        function apply() {
            try {
                if (stale()) return;
                const result = localized(texture, renderer, key);
                if (result) sprite.texture = result;
            } catch {
                // 캔버스 읽기가 차단되거나 게임의 텍스처 API가 달라진 경우 원본을 유지합니다.
            }
        }
        function ready() {
            if (stale()) return;
            const font = '64px HUN';
            // 첫 프레임에서 대체 글꼴로 그린 텍스처가 캐시에 남지 않도록 합니다.
            if (document.fonts && !document.fonts.check(font, labels[key])) {
                document.fonts.load(font, labels[key]).then(apply, () => {});
            } else apply();
        }
        if (base?.valid) ready();
        else base?.once?.('loaded', ready);
    };
}

function translateGame(src) {
    if (src.includes('const __tetrioKoPrompts =') || src.includes('const __tetrioKoQueue =')) return src;
    // @game-strings

    // 표시용 테이블의 값만 번역합니다. 키, 순서, 알 수 없는 값은 보존합니다.
    const lookup = (dict, key) => Object.hasOwn(dict, key) ? dict[key] : key;
    const effect = (match, prefix, key) => prefix + '"' + lookup(effects, key) + '"';
    src = src.replace(/(?:\bstatic\s+|\.)DisplayCounters\s*=\s*\{[^{};]{1,2048}\}/g, table =>
        table.replace(/(:\s*)"([^"\\]+)"/g, (_, prefix, key) => prefix + '"' + lookup(counters, key) + '"'));
    // 같은 표의 이름을 줄 클리어와 연속 클러치에서 공유합니다.
    // 다른 배열이나 곡명에 있는 VOID, PENTA 등은 대상이 아닙니다.
    src = src.replace(/\bStrings\s*:\s*\{\s*cleartypes\s*:\s*\[[^\[\]{};]{1,512}\]|\btspins:\{[^{};]{1,256}\}|\bextra:\{btb:[^{};]{1,512}\}/g,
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
    src = src.replace(/(\._ticker\.text\s*=\s*`\$\{[\w$]+}) (\\fc3)PLAYING NOW`/g, '$1$2명 플레이 중`');
    src = src.replace(/(\.fx\("(?:countdown_stride|duorevive|clutch)"\)\.create\(|(?<![\w$.])create\((?="(?:SINGLE|DOUBLE|TRIPLE|QUAD)")|\.shout\.text=)"([^"\\]+)"/g, effect);
    src = src.replace(/(\bnew [\w$]+\.Text\()"(BLIGHTED|HYPERSPEED!!!)"(?=,\{font:[\w$]+\.get\("hun"\))/g, effect);
    src = src.replace(/(\.fx\("timeleft"\)\.create|(?<![\w$.])create)\("(\d+)\\f3S LEFT"\)/g, '$1("$2\\f3초 남았습니다")');
    src = src.replace(/(\.fx\("clutch"\)\.create|(?<![\w$.])create)\(`(CLUTCH \\fc3X\\f5\$\{this\.S\.clutchCount}|\$\{this\.self\.cm\.constants\.Strings\.cleartypes\[this\.S\.clutchCount\]} CLUTCH)`\)/g,
        text => text.replace('CLUTCH', '클러치'));
    src = src.replace(/(\.b2bcharging[^?;{}]{1,70}\?"B2B \\fc3X":["`]B2B \\fc3X|\.text="B2B \\fc3X\\f50")/g,
        text => text.replaceAll('B2B ', '백투백 '));

    src = src.replace(/(\.fx\("timeleft"\)\.create\(")(\d+) \\fc3PLAYERS LEFT"\)/g, '$1$2\\fc3명 남음")');

    // 다른 게임 데이터의 hold, next 키는 변환하지 않습니다.
    const queue = /\.generic\.ns\.(next|hold|replaytag)=class extends [\w$]+\{create\(\)\{(?:(?!\.ns\.[\w$]+=class).){1,3400}?this\.parent\.H\.tintables\.push\(this\.(nsp|spr)\)/g;
    let queueLabels = false;
    src = src.replace(queue, (body, type, field) => {
        const sprite = body.match(/this\.(nsp|spr)=new ([\w$]+)\.(NineSlicePlane|Sprite)\(this\.options\.texture[,)]/);
        if (!sprite || sprite[1] !== field || (type === 'replaytag') !== (sprite[3] === 'Sprite')) return body;
        queueLabels = true;
        const key = type === 'replaytag' ? 'REPLAY' : type.toUpperCase();
        return body + `,__tetrioKoQueue(this.${field},${sprite[2]},"${key}")`;
    });
    if (queueLabels) {
        src = `const __tetrioKoQueue = (${koreanQueueLabels.toString()})(${JSON.stringify(headers)});\n${src}`;
    }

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
