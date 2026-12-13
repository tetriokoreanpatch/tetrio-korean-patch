import assert from 'node:assert/strict';
import test from 'node:test';
import { markup } from '../scripts/string-markup.mjs';

function scan(source, mode) {
    const rows = markup(source, mode);
    for (const row of rows) {
        assert.ok(0 <= row.start && row.start <= row.end && row.end <= source.length);
        assert.equal(typeof row.ui, 'boolean');
        assert.ok(row.context);
    }
    return kind => rows.filter(row => row.kind === kind);
}

test('HTML includes leading whitespace, hidden template contents and decoded attributes', () => {
    const html = ' \n<!doctype html><pre>\nX</pre><template> \t<div id="demo" hidden DATA-raw=MiXeD ' +
        'title = "🧩 &amp; !" placeholder=""> A&amp; B </div></template>';
    const get = scan(html, 'html');
    assert.deepEqual(get('html.text').map(r => r.text), [' \n', '\nX', ' \t', ' A& B ']);
    const attrs = get('html.attribute');
    assert.deepEqual(attrs.map(r => r.text), ['demo', '', 'MiXeD', '🧩 & !', '']);
    assert.equal(attrs[3].context, '#demo@title');
    assert.equal(attrs[3].ui, true);
    assert.equal(html.slice(attrs[3].start, attrs[3].end), '🧩 &amp; !');
    assert.equal(get('html.text').at(-1).start, html.indexOf(' A&amp;'));
});

test('fragments separate inert code, inline CSS and handlers from text', () => {
    const js = '\r\nthrow new Error("no execution");\r\n';
    const html = '<script>' + js + '</script><style>b{display:none}</style>' +
        '<b onclick="go(&quot;!&quot;)" style="color:red">★</b> ';
    const get = scan(html, 'fragment');
    assert.equal(get('html.script')[0].text, js);
    assert.equal(get('html.style')[0].text, 'b{display:none}');
    assert.equal(get('html.css')[0].text, 'color:red');
    const [handler] = get('html.handler');
    assert.equal(handler.text, 'go("!")');
    assert.equal(html.slice(handler.start, handler.end), 'go(&quot;!&quot;)');
    assert.deepEqual(get('html.text').map(r => r.text), ['★', ' ']);
});

test('CSS retains quoted strings inside selectors, functions, URLs and at-rules', () => {
    const css = '@import "theme.css";[data-x="MiX"]{content:"🧩\\20 !" attr(title);' +
        '--image:var(--src, "");background:url( a.svg ) url("b.svg");}';
    const get = scan(css, 'css');
    const strings = get('css.string');
    assert.deepEqual(strings.map(r => r.text), ['theme.css', 'MiX', '🧩 !', '', 'b.svg']);
    assert.equal(strings[2].ui, true);
    assert.equal(strings[2].context, '[data-x="MiX"] / content');
    assert.equal(css.slice(strings[2].start, strings[2].end), '🧩\\20 !');
    assert.deepEqual(get('css.url').map(r => css.slice(r.start, r.end)), ['a.svg', 'b.svg']);
    assert.deepEqual(get('css.value').map(r => r.text), [
        '"🧩\\20 !" attr(title)', 'var(--src, "")', 'url( a.svg ) url("b.svg")',
    ]);
});

test('declaration lists include empty, repeated, numeric and custom properties', () => {
    const get = scan('--X:; --X:  42; color:#abc; content:"";', 'declarations');
    assert.deepEqual(get('css.value').map(r => [r.context, r.text]), [
        ['--X', ''], ['--X', '  42'], ['color', '#abc'], ['content', '""'],
    ]);
    assert.equal(get('css.string')[0].text, '');
    assert.throws(() => markup('', 'unsupported'), TypeError);
});
