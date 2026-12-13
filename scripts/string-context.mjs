// 위치가 다른 두 문구의 뜻이 다르다고 단정하지 않습니다.
// 키를 만들 때의 공백 처리 외에는 대소문자, 문장 부호, 언어를 합치지 않습니다.
export function repeatedContexts(rows, labels) {
    const groups = new Map();
    for (const row of rows) {
        if (!/^(?:client|runtime|tutorial)\//.test(row.file)) continue;
        if (['META', 'HIST'].includes(row.category)) continue;
        const text = row.text.replaceAll('\u00a0', ' ').trim();
        if (!text || !/\p{L}|∞/u.test(text)) continue;
        const locations = groups.get(text) ?? new Map();
        const key = JSON.stringify([row.file, row.kind, row.context, row.category]);
        if (!locations.has(key)) locations.set(key, {
            file: row.file, kind: row.kind, context: row.context, category: row.category, ids: [],
        });
        locations.get(key).ids.push(row.id);
        groups.set(text, locations);
    }
    const result = [];
    for (const [text, group] of groups) {
        const scoped = Object.hasOwn(labels, text);
        if (group.size < 2 && !scoped) continue;
        result.push({ text, rules: scoped ? labels[text] : {}, locations: [...group.values()] });
    }
    return result.sort((a, b) => Number(Object.hasOwn(labels, b.text)) - Number(Object.hasOwn(labels, a.text))
        || (a.text < b.text ? -1 : a.text > b.text ? 1 : 0));
}
