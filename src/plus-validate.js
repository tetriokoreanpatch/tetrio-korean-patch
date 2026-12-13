// 내려받은 JSON은 빌드에 포함된 문구와 선택자의 범위 안에서만 사용합니다.
function validKoreanCatalog(value, builtin, glyphs) {
    function record(map) {
        if (!map || typeof map !== 'object' || Array.isArray(map)) return false;
        const proto = Object.getPrototypeOf(map);
        // 빌드 도구는 별도 VM에서 이 함수를 실행하고 바깥에서 JSON을 파싱합니다.
        if (proto !== null && proto !== Object.prototype && proto !== Object.getPrototypeOf(builtin)) return false;
        return Reflect.ownKeys(map).every(key => {
            if (typeof key !== 'string' || Object.hasOwn(Object.prototype, key) || key === 'prototype') return false;
            const property = Object.getOwnPropertyDescriptor(map, key);
            return property.enumerable && Object.hasOwn(property, 'value');
        });
    }

    function exact(map, keys) {
        return record(map) && Object.keys(map).length === keys.length && keys.every(key => Object.hasOwn(map, key));
    }

    function label(text, original) {
        if (typeof text !== 'string' || !text.trim() || text.length > 512) return false;
        // 기존 명령어의 <닉네임> 같은 표기와 <3을 제외하면 여는 꺾쇠를 허용하지 않습니다.
        if (text.includes('<')) {
            const tokens = original?.match(/<3|<[^<>]+>/g) || [];
            for (const token of tokens) text = text.replace(token, '');
        }
        return !/[\p{Cc}\p{Cf}\p{Cs}\u2028\u2029<\\\x60${}]|(?:javascript|data|vbscript)\s*:/iu.test(text);
    }

    function dictionary(map, current, limit) {
        if (!record(map) || Object.keys(map).length > limit) return false;
        if (!Object.keys(current).every(key => Object.hasOwn(map, key))) return false;
        return Object.entries(map).every(([key, text]) => {
            const known = Object.hasOwn(current, key);
            return (known || label(key)) && label(text, known ? current[key] : undefined);
        });
    }

    function gameLabel(group, key, text) {
        if (typeof text !== 'string' || !text.trim() || text.length > (group === 'prompts' ? 96 : 48)) return false;
        if (group === 'units') return /^[가-힣]{1,8}$/u.test(text);
        if (group === 'headers') return /^[가-힣A-Za-z0-9 ]{1,16}$/u.test(text);
        // 효과에 들어가는 리터럴 이스케이프와 듀오 과제의 실제 줄바꿈은 구분합니다.
        if (group === 'effects' || group === 'prompts') {
            const token = group === 'effects' ? /\\fc3|\\f5|\\n|%%PIECE%%/g : /\n/g;
            const controls = source => (source.match(token) || []).join('|');
            if (controls(key) !== controls(text)) return false;
            text = text.replace(token, '');
        }
        if (!text.trim() || /[^가-힣A-Za-z0-9 ,.!?+:/()_-]/u.test(text)) return false;
        return Array.from(text).every(char => glyphs.has(char.codePointAt(0)));
    }

    try {
        const fields = ['schema', 'revision', 'ui', 'tooltips', 'context', 'game'];
        const groups = ['counters', 'effects', 'floors', 'units', 'prompts', 'headers'];
        if (!exact(value, fields) || value.schema !== 1 || typeof value.revision !== 'string'
            || !/^[a-f0-9]{64}$/.test(value.revision) || typeof glyphs?.has !== 'function') return false;
        const { ui, tooltips, context, game } = value;
        if (!dictionary(ui, builtin.ui, 8192) || !dictionary(tooltips, builtin.tooltips, 2048)) return false;
        if (Object.values(ui).some(text => Object.hasOwn(ui, text))) return false;
        if (!exact(context, Object.keys(builtin.context))) return false;
        for (const [key, options] of Object.entries(context)) {
            const allowed = builtin.context[key];
            if (!exact(options, Object.keys(allowed))) return false;
            for (const [selector, text] of Object.entries(options)) {
                if (!label(text, allowed[selector]) || Object.hasOwn(ui, text) || Object.hasOwn(context, text)) return false;
            }
        }
        if (!exact(game, groups)) return false;
        for (const group of groups) {
            if (!exact(game[group], Object.keys(builtin.game[group]))) return false;
            for (const [key, text] of Object.entries(game[group])) {
                if (!gameLabel(group, key, text)) return false;
            }
        }
        const json = JSON.stringify({ ui, tooltips, context, game });
        return require('node:crypto').createHash('sha256').update(json).digest('hex') === value.revision;
    } catch {
        return false;
    }
}
