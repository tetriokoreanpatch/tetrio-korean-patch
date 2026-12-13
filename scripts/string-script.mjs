import { parse } from 'acorn';

// 원문을 실행하지 않는다. 추출 여부와 화면에 표시될 가능성은 별도로 관리한다.
const output = /^(?:innerHTML|innerText|outerHTML|textContent|insertAdjacentHTML|createTextNode|setAttribute|alert|prompt|confirm|fillText|strokeText|Text|BitmapText|msg|message|text|title|description|subtitle|detail|label|caption|header|desc|tooltip|placeholder|reason|data-title|data-block-reason|aria-label|alt|template|shout|notify|announce|DisplayCounters|cleartypes|tspins|zenithRevivePrompts)$/i;
const stringNode = n => n?.type === 'Literal' && typeof n.value === 'string';
const field = node => {
    if (!node) return '';
    if (node.type === 'Identifier') return node.name;
    if (node.type === 'MemberExpression') return field(node.property);
    if (stringNode(node)) return node.value;
    return '';
};
function role(node, child) {
    if (!node) return '';
    switch (node.type) {
        case 'Property': case 'PropertyDefinition': return child === node.key ? 'key' : field(node.key);
        case 'AssignmentExpression': return field(node.left);
        case 'VariableDeclarator': return field(node.id);
        case 'CallExpression': case 'NewExpression': return field(node.callee);
        case 'MemberExpression': return 'member';
        case 'SwitchCase': return 'case';
        case 'ImportDeclaration': return 'module';
        default: return '';
    }
}

function expression(node) {
    let text = '', fixed = false;
    const slots = [];
    function slot(n) {
        text += '{{' + slots.length + '}}';
        slots.push([n.start, n.end]);
    }
    function part(n) {
        if (stringNode(n)) {
            text += n.value;
            fixed = true;
        } else if (n.type === 'TemplateLiteral') {
            n.quasis.forEach((q, i) => {
                text += q.value.cooked ?? q.value.raw;
                if (i < n.expressions.length) slot(n.expressions[i]);
            });
            fixed = true;
        } else if (n.type === 'BinaryExpression' && n.operator === '+') {
            // Before the first string, + may mean numeric addition. Keep it opaque.
            if (!fixed && !hasString(n.left) && !hasString(n.right)) return slot(n);
            part(n.left);
            if (hasString(n.right) || stringNode(n.right)) part(n.right);
            else slot(n.right);
        } else slot(n);
    }
    function hasString(n) {
        return stringNode(n) || n.type === 'TemplateLiteral' ||
            (n.type === 'BinaryExpression' && n.operator === '+' && (hasString(n.left) || hasString(n.right)));
    }
    if (!hasString(node)) return null;
    part(node);
    return { text, slots };
}

export function scriptStrings(source, mode = 'js') {
    const isJson = mode === 'json';
    // JSON.parse만으로는 중복된 키와 원본 위치가 사라진다.
    if (isJson) JSON.parse(source.replace(/^\uFEFF/, ''));
    const input = isJson ? '(' + source + ')' : source;
    const shift = isJson ? 1 : 0;
    const tokens = new Map();
    const options = {
        ecmaVersion: 'latest', allowHashBang: true, allowReturnOutsideFunction: true,
        onToken(t) {
            if (['string', 'template', 'invalidTemplate'].includes(t.type.label)) tokens.set(t.start, t.end);
        },
    };
    let root;
    try { root = parse(input, options); }
    catch (error) {
        if (isJson) throw error;
        tokens.clear();
        root = parse(input, { ...options, sourceType: 'module' });
    }
    const tokenCount = tokens.size;
    const rows = [];
    const songs = [];
    const songObjects = new WeakMap();
    // Local literal aliases supply the genre and source names. Do not evaluate code.
    function music(node) {
        if (node.type !== 'Property' || node.value?.type !== 'ObjectExpression') return;
        const fields = new Map(node.value.properties.map(p => [field(p.key),p.value]));
        if (!['name','artist','untranslatedName','untranslatedArtist'].every(k=>fields.has(k))) return;
        const id = field(node.key);
        const info = { id, start:node.start-shift };
        for (const key of ['name','untranslatedName','artist','untranslatedArtist','genre','source']) {
            const prop = fields.get(key);
            info[key] = prop?.type === 'Literal' ? prop.value : null;
            if (prop?.type !== 'Identifier') continue;
            for (const scope of stack.toReversed()) {
                if (scope.type !== 'Program' && scope.type !== 'BlockStatement') continue;
                const decl = scope.body.flatMap(n => n.type === 'VariableDeclaration' && n.kind === 'const'
                    ? n.declarations : []).find(d => d.id.name === prop.name);
                if (decl) {
                    if (stringNode(decl.init)) info[key] = decl.init.value;
                    break;
                }
            }
        }
        songObjects.set(node,info);
        songs.push(info);
    }
    const stack = [];
    function add(node, kind, text, extra = {}) {
        const scopes = [];
        let child = node;
        for (let j = stack.length - 1; j >= Math.max(0, stack.length - 9); j--) {
            const name = role(stack[j], child);
            if (name && name.length < 128) scopes.push(name);
            if (['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(stack[j].type)) break;
            child = stack[j];
        }
        const context = scopes.slice(0, 4).reverse().join(' / ') || stack.at(-1)?.type || mode;
        const ui = scopes[0] !== 'key' && scopes[0] !== 'member' && scopes.some(s => output.test(s));
        const song = songObjects.get(stack.findLast(n=>songObjects.has(n)));
        const protection = song ? { keep:'music', songId:song.id } : {};
        rows.push({ kind, text, start:node.start - shift, end:node.end - shift, context, ui, ...extra, ...protection });
    }
    function visit(node) {
        if (!node?.type) return;
        music(node);
        const parent = stack.at(-1);
        const key = parent?.type === 'Property' && node === parent.key;
        if (stringNode(node) || node.type === 'TemplateElement') {
            if (tokens.get(node.start) !== node.end) throw Error('String token mismatch at ' + node.start);
            tokens.delete(node.start);
            if (stringNode(node)) {
                const kind = isJson ? (key ? 'json.key' : 'json.value') : (key ? 'js.key' : 'js.literal');
                add(node, kind, node.value);
            } else {
                add(node, 'js.quasi', node.value.cooked ?? node.value.raw, { templateStart: parent.start });
            }
        } else if (node.type === 'TemplateLiteral' || (node.type === 'BinaryExpression' && node.operator === '+' &&
            !(parent?.type === 'BinaryExpression' && parent.operator === '+'))) {
            const result = expression(node);
            if (result) add(node, node.type === 'TemplateLiteral' ? 'js.template' : 'js.concat', result.text, { slots:result.slots });
        }
        stack.push(node);
        for (const child of Object.values(node)) {
            if (Array.isArray(child)) for (const element of child) visit(element);
            else if (child?.type) visit(child);
        }
        stack.pop();
    }
    visit(root);
    if (tokens.size) throw Error('Unmatched string tokens: ' + tokens.size);
    rows.sort((a,b)=>a.start-b.start || b.end-a.end);
    return { rows, tokenCount, songs };
}
