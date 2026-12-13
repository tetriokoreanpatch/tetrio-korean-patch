import { Parser } from 'parse5';
import * as css from 'css-tree';

const uiAttribute = /^(?:title|placeholder|alt|label|value|summary|abbr|aria-(?:label|description|placeholder|valuetext|roledescription)|data-(?:title|label|tooltip|text|block-reason))$/;
const elementName = el => {
    const id = el?.attrs?.find(attr => attr.name === 'id')?.value;
    if (id) return '#' + id;
    const name = el?.tagName || '#document';
    const classes = el?.attrs?.find(attr => attr.name === 'class')?.value?.trim();
    return classes ? name + '.' + classes.split(/\s+/).join('.') : name;
};

// 부모 ID와 역할을 포함해야 같은 <h1>이라도 어느 화면의 문구인지 구분할 수 있습니다.
function elementPath(el, parent = el?.parentNode) {
    const parts = [elementName(el)];
    while (parent && !parts[0].startsWith('#') && !['html','body','documentmock'].includes(parent.tagName) && parent.tagName) {
        parts.unshift(elementName(parent));
        parent = parent.parentNode;
    }
    return parts.join(' > ');
}

// 트리 생성 과정에서 사라지는 문서 첫 공백과 <pre>의 첫 줄도 토큰 단계에서 기록합니다.
// 태그 모드 전환, 엔티티 처리, 템플릿 안쪽 파싱은 parse5에 맡깁니다.
class MarkupParser extends Parser {
    onStartTag(token) {
        const label = elementPath(token, this.openElements.current);
        for (const { name, value } of token.attrs) {
            const { startOffset, endOffset } = token.location.attrs[name];
            const raw = this.source.slice(startOffset, endOffset);
            const prefix = /^[^=]*=[\t\n\f\r ]*/.exec(raw);
            let start = prefix ? startOffset + prefix[0].length : endOffset;
            let end = endOffset;
            if (start < end && /["']/.test(this.source[start])) {
                start++;
                end--;
            }
            const kind = name === 'style' ? 'html.css' : /^on[a-z]/.test(name) ? 'html.handler' : 'html.attribute';
            this.records.push({ kind, text: value, start, end, context: label + '@' + name, ui: uiAttribute.test(name) });
        }
        super.onStartTag(token);
    }

    characters(token) {
        const { startOffset: start, endOffset: end } = token.location;
        const parent = this.openElements.current;
        const kind = parent?.tagName === 'script' ? 'html.script' : parent?.tagName === 'style' ? 'html.style' : 'html.text';
        const text = kind === 'html.text' ? token.chars : this.source.slice(start, end);
        const previous = this.records.at(-1);
        if (previous?.kind === kind && previous.end === start) {
            previous.text += text;
            previous.end = end;
        } else {
            this.records.push({ kind, text, start, end, context: elementPath(parent), ui: kind === 'html.text' });
        }
    }
    onCharacter(t) { this.characters(t); super.onCharacter(t); }
    onWhitespaceCharacter(t) { this.characters(t); super.onWhitespaceCharacter(t); }
    onNullCharacter(t) { this.characters(t); super.onNullCharacter(t); }
}

function stylesheet(source, context) {
    const tree = css.parse(source, { context, positions: true, parseCustomProperty: true });
    const records = [];
    const scopes = [];
    const raw = node => source.slice(node.loc.start.offset, node.loc.end.offset);
    css.walk(tree, function (node) {
        if (!node.loc) return;
        const start = node.loc.start.offset;
        const end = node.loc.end.offset;
        if (node.type === 'Rule' || node.type === 'Atrule') {
            const label = node.type === 'Rule' ? raw(node.prelude) : '@' + node.name;
            scopes.push({ start, end, context: label, ui: false });
        }
        if (node.type !== 'Declaration') return;
        const rule = this.rule ? raw(this.rule.prelude) : this.atrule ? '@' + this.atrule.name : '';
        const label = rule ? rule + ' / ' + node.property : node.property;
        const ui = /^(?:content|quotes|alt)$/i.test(node.property);
        scopes.push({ start, end, context: label, ui });
        records.push({
            kind: 'css.value', text: raw(node.value), start: node.value.loc.start.offset,
            end: node.value.loc.end.offset, context: label, ui,
        });
    });

    // 토큰 스트림에는 AST의 Raw 노드에 든 문자열과 선택자, @규칙의 문자열도 남아 있습니다.
    const T = css.tokenTypes;
    let quotedUrl = false;
    let cursor = 0;
    const stack = [];
    css.tokenize(source, (type, start, end) => {
        if (type === T.WhiteSpace || type === T.Comment) return;
        const raw = source.slice(start, end);
        if (type === T.String || type === T.BadString || type === T.Url) {
            while (cursor < scopes.length && scopes[cursor].start <= start) stack.push(scopes[cursor++]);
            while (stack.length && stack.at(-1).end <= start) stack.pop();
            const { context = 'stylesheet', ui = false } = stack.at(-1) ?? {};
            if (type === T.Url) {
                const prefix = raw.match(/^[^(]*\(\s*/)[0];
                const suffix = raw.match(/\s*\)?$/)[0];
                start += prefix.length;
                end = Math.max(start, end - suffix.length);
                records.push({ kind: 'css.url', text: css.url.decode(raw), start, end, context, ui: false });
            } else {
                start++;
                if (raw.length > 1 && raw.at(-1) === raw[0]) end--;
                const text = css.string.decode(raw);
                records.push({ kind: 'css.string', text, start, end, context, ui: ui && !quotedUrl });
                if (quotedUrl) records.push({ kind: 'css.url', text, start, end, context, ui: false });
            }
        }
        quotedUrl = type === T.Function && raw.toLowerCase() === 'url(';
    });
    return records.sort((a, b) => a.start - b.start);
}

// start/end는 원문 UTF-16 인덱스입니다. 엔티티와 이스케이프가 풀린 text의 길이와 다를 수 있습니다.
export function markup(source, kind) {
    if (kind === 'css' || kind === 'declarations') {
        return stylesheet(source, kind === 'css' ? 'stylesheet' : 'declarationList');
    }
    if (kind !== 'html' && kind !== 'fragment') throw new TypeError('Unknown markup kind: ' + kind);
    const options = { sourceCodeLocationInfo: true };
    const parser = kind === 'fragment' ? MarkupParser.getFragmentParser(null, options) : new MarkupParser(options);
    parser.source = source;
    parser.records = [];
    parser.tokenizer.write(source, true);
    return parser.records;
}
