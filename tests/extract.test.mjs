import test from 'node:test';
import assert from 'node:assert/strict';
import { extractSource } from '../scripts/string-source.mjs';

test('all JS strings survive, including empty values, keys, Unicode and nested templates', () => {
    const source = [
        '// "not a string"',
        'const dict = {"a":"", "x":"x", "x":"ちか", "0":"!"};',
        'const message = `GO ${x + "abc"} / ${`GO ${y}`}`;',
        'const dotted = a + b + " + " + n; console.log("abc");',
        'const re = /"ignored"/;',
    ].join('\r\n');
    const {rows,tokens} = extractSource(source,'js');
    const literals = rows.filter(r=>['js.quasi','js.literal','js.key'].includes(r.kind));
    assert.equal(literals.length, tokens);
    assert.deepEqual(literals.map(r=>r.text), ['a','','x','x','x','ちか','0','!', 'GO ', 'abc',' / ','GO ','','', ' + ','abc']);
    const outer = rows.find(v=>v.kind==='js.template');
    assert.equal(outer.text,'GO {{0}} / {{1}}');
    assert.deepEqual(outer.slots.map(([a,b])=>source.slice(a,b)),['x + "abc"','`GO ${y}`']);
    assert.equal(outer.line,3);
    assert.equal(outer.column,17);
    assert.ok(rows.some(n=>n.kind==='js.concat' && n.text==='{{0}} + {{1}}'));
});

test('nested HTML, handlers, CSS and encoded banners are read without executing scripts', () => {
    const payload = Buffer.from('<h1>東京</h1><script>throw Error("unreachable")</script>').toString('base64');
    const source = '<button title="T&amp;E" style="content:&quot;ok&quot;" onclick="set(\'One\')">Hi</button>' +
        '<span data-content="'+payload+'"></span><script>const x="A"</script>';
    const {rows,warnings} = extractSource(source,'html');
    assert.deepEqual(warnings,[]);
    for (const s of ['T&E','ok','One','東京','unreachable','A']) assert.ok(rows.some(x=>x.text===s),s);
    const a=rows.find(x=>x.text==='A');
    assert.equal(source.slice(a.start,a.end),'"A"');
    const b=rows.find(x=>x.text==='東京');
    assert.equal(source.slice(b.start,b.end),payload);
    assert.equal(b.derivedFrom,'base64 html');
    assert.ok(rows.every(x=>x.start<=x.end && x.start>=0 && x.end<=source.length));
});

test('data-items expand IDs, labels and escaped commas without changing the original', () => {
    const text = 'data-items="SRS+,SRS+,one\\, two;combo blocking,COMBO BLOCKING,desc"';
    const {rows}=extractSource(JSON.stringify(text),'js');
    assert.equal(rows[0].text,text);
    assert.deepEqual(rows.slice(1).map(r=>r.text),['SRS+','one, two','COMBO BLOCKING','desc']);
});

test('preserves music by location even for identical English keys or Japanese names', () => {
    const source = 'const a="CALM", b="TETR.IO", tracks={x:{name:"PLAY", artist:"BACK",untranslatedName:"空中都市",untranslatedArtist:"ちか",genre:a,source:b}}; btn.textContent="PLAY"';
    const {rows,songs}=extractSource(source,'js');
    assert.equal(songs.length,1);
    assert.equal(songs[0].genre,'CALM');
    assert.equal(songs[0].untranslatedName,'空中都市');
    assert.deepEqual(rows.filter(r=>r.text==='PLAY').map(x=>x.keep),['music',undefined]);
    assert.equal(rows.find(r=>r.text==='ちか').songId,'x');
});

test('JSON duplicate keys retain their own original offsets and escaped values', () => {
    const source = '{"label":"a","label":"\\u0062"}';
    const {rows,tokens}=extractSource(source,'json');
    assert.equal(tokens,4);
    assert.deepEqual(rows.map(r=>r.text),['label','a','label','b']);
    for (const r of rows) assert.equal(JSON.parse(source.slice(r.start,r.end)),r.text);
    assert.throws(()=>extractSource('bad','json'));
});

test('groups visible occurrences by context without merging case, copy or protected data', async () => {
    const { repeatedContexts } = await import('../scripts/string-context.mjs');
    const { rows } = extractSource(
        '<section id="options"><h1>HOLD</h1></section><div id="track"><h1> HOLD </h1></div><b>hold</b>', 'html');
    const input = rows.filter(r => r.kind === 'html.text').map((r,i) =>
        ({ ...r, file: 'client/index.html', id: i + 1, category: i === 1 ? 'KEEP' : 'MATCH' }));
    const groups = repeatedContexts(input, { HOLD: { '#options > h1': '누르고 있기' } });
    assert.equal(groups.length, 1);
    assert.equal(groups[0].text, 'HOLD');
    assert.deepEqual(groups[0].locations.map(r=>[r.context,r.category,r.ids]),
        [['#options > h1','MATCH',[1]],['#track > h1','KEEP',[2]]]);
    assert.equal(input[1].text, ' HOLD ');
    assert.equal(groups[0].rules['#options > h1'], '누르고 있기');
});
