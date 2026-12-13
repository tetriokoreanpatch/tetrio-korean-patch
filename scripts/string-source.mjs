import { markup } from './string-markup.mjs';
import { scriptStrings } from './string-script.mjs';

// Line and column are 1-based. Indices are UTF-16, as in String.slice.
function locator(source) {
    const starts = [0];
    for (const m of source.matchAll(/\r\n?|\n|\u2028|\u2029/g)) starts.push(m.index + m[0].length);
    return offset => {
        let lo = 0, hi = starts.length;
        while (hi - lo > 1) {
            const mid = (hi + lo) >> 1;
            if (starts[mid] > offset) hi = mid;
            else lo = mid;
        }
        return { line:lo+1, column:offset-starts[lo]+1 };
    };
}

function optionsList(text, explicit = false) {
    // Bundled room presets are a list of internal id, label, description.
    const list = text.replace(/[\r\n]/g, '').trim().split(';').filter(Boolean);
    if (list.length < 2 && !explicit) return [];
    const parts = list.map(s => s.split(/(?<!\\),/));
    if (!parts.every(p => p.length >= 3 && (explicit || /^[\w.+ -]+$/.test(p[0].trim())))) return [];
    return parts.flatMap(([id, label, ...desc]) => [
        {kind:'option.label', text:label.replaceAll('\\,',','), context:id, ui:true},
        {kind:'option.description', text:desc.join(',').replaceAll('\\,',','), context:id, ui:true},
    ]);
}
const jsOrJson = new Set(['js','json']);
const isString = /^(?:js\.(?:literal|template|concat)|json\.value)$/;
const tag = /<(?:[a-z][a-z\d-]*)(?:\s[^<>]*?)?\/?>/i;
const cssKinds = { 'html.css':'declarations', 'html.style':'css', 'html.handler':'js', 'html.script':'js' };
const scriptContainers = new Set(['html.script','html.style','html.handler']);
export function extractSource(source, language) {
    const rows = [], warnings = [], songs = [];
    const locate = locator(source);
    let tokens = 0;
    function emit(row, span, parent) {
        const {start,end} = span;
        if (start < 0 || end < start || end > source.length) throw Error('Invalid source span');
        rows.push({ ...row, start, end, ...locate(start), ...parent });
    }
    function extract(input, kind, depth, offset, container) {
        let items;
        try {
            if (jsOrJson.has(kind)) {
                const result = scriptStrings(input, kind);
                items = result.rows;
                tokens += result.tokenCount;
                for (const song of result.songs) songs.push({ ...song, ...locate(offset+song.start), start:offset+song.start });
            } else items = markup(input, kind);
        } catch (e) {
            if (!depth) throw e;
            warnings.push({ kind, offset, message: e.message.slice(0,150) });
            return;
        }
        for (const item of items) {
            const {kind: type, text, start, end, context, slots, templateStart, ...rest} = item;
            if (typeof text !== 'string' || start < 0 || end < start || end > input.length) throw Error('Invalid ' + type);
            const span = container?.span ?? {start:offset+start,end:offset+end};
            const derived = container ? { derivedFrom:container.label, innerSpan:[start,end] } : {};
            const row = { kind:type, text, context, ...rest };
            if (slots) row.slots = slots.map(pair=>pair.map(n => n+(container ? 0 : offset)));
            if (templateStart != null) row.templateStart = templateStart + (container ? 0 : offset);
            // Source containers are traversed, not emitted as entire program copies.
            if (!scriptContainers.has(type)) emit(row, span, derived);
            if (depth >= 5 || item.keep) continue;
            const next = (body, lang, label, exact = false) => extract(body, lang, depth+1, span.start,
                exact && !container ? null : { span, label });
            if (Object.hasOwn(cssKinds,type) && text.trim()) {
                const lang = type === 'html.script' && /^\s*[{[]/.test(text) && isJson(text) ? 'json' : cssKinds[type];
                next(text, lang, type, input.slice(start,end) === text);
            } else if (type === 'html.attribute' && context.endsWith('@data-content') &&
                /^[a-z\d+/]{16,}={0,2}$/i.test(text)) {
                const decoded = Buffer.from(text,'base64').toString('utf8');
                if (!decoded.includes('\uFFFD') && tag.test(decoded)) next(decoded,'fragment','base64 html');
            } else if (type === 'html.attribute' && context.endsWith('@data-items')) {
                for (const value of optionsList(text,true)) emit(value,span,{derivedFrom:context});
            } else if (isString.test(type)) {
                if (tag.test(text)) {
                    next(text,'fragment',type + ' html');
                    continue;
                }
                if (/^(?:[\w-]+\s*=\s*["'][^"']*["']\s+)*data-items=/.test(text)) {
                    for (const attr of markup('<div '+text+'></div>', 'fragment')) {
                        if (!attr.context.endsWith('@data-items')) continue;
                        for (const value of optionsList(attr.text,true)) emit(value,span,{derivedFrom:'data-items'});
                    }
                    continue;
                }
                if (text.includes(';') && text.includes(',')) {
                    for (const value of optionsList(text)) emit(value, span, {derivedFrom:type});
                }
            }
        }
    }
    extract(source, language, 0, 0, null);
    return { rows, tokens, songs, warnings };
}
function isJson(source) {
    try { JSON.parse(source); return true; } catch { return false; }
}
