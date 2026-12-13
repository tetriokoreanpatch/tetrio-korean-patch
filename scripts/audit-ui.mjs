// npm run build && npm run --silent audit:ui -- index.html tetrio.js tetrio.css
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { parse } from 'acorn';
import { chromium } from 'playwright';

const files = process.argv.slice(2);
if (!files.length) {
    console.error('Usage: node scripts/audit-ui.mjs <local.html|local.js|local.css> ...');
    process.exit(1);
}

const htmlFields = new Set(['innerHTML', 'outerHTML', 'insertAdjacentHTML']);
const textFields = new Set(['textContent', 'innerText', 'createTextNode', 'alert', 'confirm', 'prompt', 'fillText']);
const attrFields = new Set(['title', 'placeholder', 'data-title', 'data-block-reason']);
const key = node => node?.property?.name ?? node?.property?.value ?? node?.name ?? node?.value;

function jsStrings(source, file) {
    const options = { ecmaVersion: 'latest', locations: true };
    let root;
    try { root = parse(source, options); }
    catch { root = parse(source, { ...options, sourceType: 'module' }); }
    const records = [];
    function visit(node, parent, owner) {
        if (node.type === 'Literal' || node.type === 'TemplateLiteral') {
            const template = node.type === 'TemplateLiteral';
            const value = template ? node.quasis.map(q => q.value.cooked).join('${…}') : node.value;
            if (typeof value !== 'string' || !/[a-z]{2}/i.test(value)) return;
            if (parent.type === 'Property' && parent.key === node) return;
            let field = key(owner.type === 'AssignmentExpression' ? owner.left : owner.callee ?? owner.key);
            if (field === 'setAttribute' && owner.arguments?.length) {
                if (owner.arguments[0] === node) return;
                field = owner.arguments[0].value;
            }
            if (field === 'insertAdjacentHTML' && owner.arguments?.[0] === node) return;
            let kind;
            if (attrFields.has(field)) kind = field;
            else if (htmlFields.has(field) || field === 'msg' || /<(?:div|span|p|h[1-6]|button|input|label|a)\b/i.test(value)) kind = 'html';
            else if (textFields.has(field)) kind = 'text';
            else if (owner.type !== 'NewExpression' && !['log', 'warn', 'error', 'debug', 'assert'].includes(field)
                && /^[\w "'(].*\b[a-z]+ [a-z]+ [a-z]+ [a-z]+\b.*[.!?…]$/i.test(value)) kind = 'unknown';
            else return;
            const { line, column } = node.loc.start;
            const dynamic = (template && node.expressions.length > 0) || parent !== owner;
            const unknown = kind === 'unknown' || owner.type === 'Property';
            records.push({ file, line, column: column + 1, kind, value, dynamic, unknown });
        }
        for (const child of Object.values(node)) {
            for (const next of Array.isArray(child) ? child : [child]) {
                if (!next?.type) continue;
                const partial = node.type === 'ConditionalExpression' || (node.type === 'BinaryExpression' && node.operator === '+');
                visit(next, node, partial ? owner : node);
            }
        }
    }
    visit(root);
    return records;
}

// 공급받은 HTML은 브라우징 컨텍스트가 없는 별도 문서에서만 분석합니다.
// 게임 스크립트와 이벤트 속성은 실행하지 않고 로컬 패치만 호출합니다.
function inspect(records) {
    const { attributes, USER_CONTENT, translateChanges, fontFace } = globalThis.audit;
    const results = [];
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(fontFace);
    // 패치의 간단한 :is(...) 그룹을 펼쳐 원본의 개별 선택자와 대조합니다.
    function selectors(text) {
        const group = text.match(/:is\(([^()]+)\)/);
        if (!group) return text.split(/,\s*/);
        return group[1].split(/,\s*/).flatMap(s => selectors(text.replace(group[0], s)));
    }
    const overrides = new Set([...sheet.cssRules].filter(r => r.style?.content).flatMap(r => selectors(r.selectorText)));
    function add(record, location, text, category = 'candidate') {
        text = text?.trim();
        if (!text || !/[a-z]{2}/i.test(text) || /[가-힣]/.test(text) || /^(?:https?:|data:|\/)/.test(text)) return;
        if (category === 'user-owned') text = '[redacted]';
        else if (record.dynamic || text.includes('${…}')) category = 'dynamic';
        else if (record.unknown || /^[a-z]{2,3}$/i.test(text)) category = 'unknown';
        const { file, line, column, kind } = record;
        results.push({ file, line, column, kind, location, category, text });
    }
    function css(record, rules) {
        for (const rule of rules) {
            if (rule.cssRules) css(record, rule.cssRules);
            const content = rule.style?.content;
            if (!content || rule.selectorText.split(/,\s*/).every(s => overrides.has(s))) continue;
            for (const [, text] of content.matchAll(/"([^"]+)"/g)) add(record, rule.selectorText, text);
        }
    }
    for (const record of records) {
        const { kind, value } = record;
        if (kind === 'css') {
            sheet.replaceSync(value);
            css(record, sheet.cssRules);
            continue;
        }
        const doc = document.implementation.createHTMLDocument();
        if (kind === 'html') doc.body.innerHTML = value;
        else if (attributes.includes(kind)) doc.body.setAttribute(kind, value);
        else doc.body.textContent = value;
        translateChanges(new Set([doc.body]), new Set());
        const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
        do {
            const node = walker.currentNode;
            const el = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
            if (el.closest('script,style,noscript,title,template')) continue;
            const id = el.closest('[id]')?.id;
            const where = (id ? '#' + id : '') + (el.id ? '' : ' ' + el.localName + [...el.classList].map(c => '.' + c).join(''));
            if (node === el) {
                for (const name of attributes) add(record, where.trim() + '@' + name, el.getAttribute(name));
            } else {
                const technical = el.closest('.cheeky, .flex-item, [id^="controls_keybinds_list_"], [id^="perf_"]');
                const category = el.closest(USER_CONTENT) ? 'user-owned' : technical ? 'unknown' : 'candidate';
                add(record, where.trim(), node.data, category);
            }
        } while (walker.nextNode());
    }
    return results;
}

const patch = await readFile(new URL('../translate.js', import.meta.url), 'utf8');
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }));
try {
    const page = await browser.newPage({ offline: true, serviceWorkers: 'block' });
    await page.route('**/*', route => route.abort());
    await page.addScriptTag({ content: patch.replace(/\}\)\(\);\s*$/,
        'globalThis.audit = { attributes, USER_CONTENT, translateChanges, fontFace }; })();') });
    const candidates = [];
    for (const file of files) {
        const ext = extname(file).toLowerCase();
        const value = await readFile(file, 'utf8');
        const kind = { '.html': 'html', '.htm': 'html', '.css': 'css' }[ext];
        if (!kind && !['.js', '.mjs', '.cjs'].includes(ext)) throw new Error('Unsupported file: ' + file);
        const records = kind ? [{ file, kind, value }] : jsStrings(value, file);
        candidates.push(...await page.evaluate(inspect, records));
    }
    console.log(JSON.stringify({
        scope: 'Offline candidates only. Dynamic fragments, names, identifiers, CSS and unknown JS literals require review. Runtime and server text are not exhaustively checked.',
        files, candidates,
    }, null, 2));
} finally {
    await browser.close();
}
