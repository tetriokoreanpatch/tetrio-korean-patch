import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, extname, relative, resolve, sep, isAbsolute } from 'node:path';
import { repeatedContexts } from './string-context.mjs';
import { extractSource } from './string-source.mjs';

const [input, output] = process.argv.slice(2);
const outside = (a, b) => {
    const path = relative(resolve(a), resolve(b));
    return isAbsolute(path) || path.startsWith('..' + sep);
};
if (!input || !output || !outside(input, output) || !outside(output, input)) {
    throw Error('Usage: npm run extract:strings -- source-directory separate-output-directory');
}

const contextLabels = JSON.parse(await readFile(new URL('../src/context-ko.json', import.meta.url), 'utf8'));
const dictionary = new Map();
for (const group of ['ko','game-ko']) {
    const dir = new URL('../src/' + group + '/', import.meta.url);
    for (const file of (await readdir(dir)).filter(s=>s.endsWith('.json')).sort()) {
        const map = JSON.parse(await readFile(new URL(file,dir),'utf8'));
        for (const [en,ko] of Object.entries(map)) {
            if (!dictionary.has(en)) dictionary.set(en, []);
            dictionary.get(en).push({ file:group+'/'+file, ko });
        }
    }
}

const origins = [], tracks = [], review = new Map(), byText = new Map();
const types = {js:'js',cjs:'js',mjs:'js',json:'json',css:'css',html:'html',htm:'html'};
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const put = (name, data) => writeFile(join(output,name),data+'\n');
const writeJSON = (name,data) => put(name,JSON.stringify(data,null,2));
const lines = (name,data) => put(name,data.map(v=>JSON.stringify(v)).join('\n'));
const files = (await readdir(input,{recursive:true,withFileTypes:true})).filter(ent=>ent.isFile())
    .map(ent=>relative(input,join(ent.parentPath,ent.name)).replaceAll('\\','/'))
    .filter(path=>Object.hasOwn(types,extname(path).slice(1).toLowerCase())).sort();
if (!files.length) throw Error('No supported source files');
const labels = {
    UI: '화면·안내 문구', DYNAMIC:'문맥 검토', MATCH:'기존 사전 일치', KEEP:'원문 보존',
    META:'코드·자원 등', LANGUAGE:'다국어 원문 확인', HIST:'패치 노트',
};
const summary = {};
const occurrences = [];
const normalize = text => text.replaceAll('\u00a0',' ').trim();
function classify(row, group) {
    const { kind, ui, keep, text } = row;
    const clean = normalize(text);
    if (clean === 'BAN!' && kind === 'html.text') return 'KEEP';
    if (keep || /(?:^|[\s#.])(?:now_playing|soundtest_currentsong|soundtest_playing|music_picker|bgmtweak_header)/i.test(row.context)) return 'KEEP';
    if (group === 'notes') return 'HIST';
    if (/\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Han}|\p{Script=Hangul}|\p{Script=Cyrillic}/u.test(text)) return 'LANGUAGE';
    if (!clean || /^(?:https?:|data:|blob:|\/\/)/i.test(clean)) return 'META';
    if (kind === 'html.attribute' && !ui || kind === 'css.url' || kind === 'css.value' ||
        kind === 'json.key' || kind === 'js.key' || kind === 'js.quasi') return 'META';
    if (/<\/?[a-z][^>]*>/i.test(clean) || clean.includes('=>') || clean.length>2400) return 'META';
    if (dictionary.has(text) || dictionary.has(clean)) return 'MATCH';
    if (ui) return 'UI';
    if (/\p{L}/u.test(clean) && (/\p{L}[.,!?]?\s+\p{L}/u.test(clean) ||
        /^(?:[A-Z][A-Z0-9'!.? -]+|[A-Z][a-z]{2,}[!.?]?)$/.test(clean) ||
        (row.slots?.length && /[a-z]{2}/i.test(clean)))) return 'DYNAMIC';
    return 'META';
}
function runtime(source) {
    // Accept only a deliberately limited, pre-sanitized UI export. Never ingest a browser profile.
    const array = JSON.parse(source);
    if (!Array.isArray(array)) throw Error('Expected an array of public UI labels');
    return array.map(({text,screen,kind,location},i) => {
        if (![text, screen, kind, location].every(x=>typeof x==='string')) throw Error('Bad runtime label '+i);
        return { kind:'runtime.'+kind, text, context:screen+' / '+location, index:i, ui:true };
    });
}

for (const file of files) {
    const group = file.includes('/') ? file.split('/')[0] : 'source';
    const language = types[extname(file).slice(1).toLowerCase()];
    const bytes = await readFile(join(input,file));
    const source = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
    const result = file.endsWith('.ui.json') ? { rows:runtime(source), songs:[], tokens:0, warnings:[] } :
        extractSource(source, language);
    const { rows, songs, tokens, warnings } = result;
    for (const song of songs) tracks.push({file,...song});
    const stats = summary[group] ??= { files:0, stringTokens:0, occurrences:0, byKind:{}, byCategory:{} };
    stats.files++; stats.stringTokens+=tokens; stats.occurrences+=rows.length;
    origins.push({file, group, bytes:bytes.length, sha256:digest(bytes), stringTokens:tokens, occurrences:rows.length, warnings});
    for (const row of rows) {
        const id = occurrences.length+1;
        const category = classify(row,group);
        occurrences.push({id, file, ...row, category});
        stats.byKind[row.kind] = (stats.byKind[row.kind] ?? 0)+1;
        stats.byCategory[category] = (stats.byCategory[category] ?? 0)+1;
        if (!byText.has(row.text)) byText.set(row.text,[]);
        byText.get(row.text).push(id);
        if (category === 'META' || category === 'HIST') continue;
        const key = JSON.stringify([group,category,row.text]);
        if (!review.has(key)) {
            const matches = ['KEEP','LANGUAGE'].includes(category) ? [] :
                dictionary.get(row.text) ?? dictionary.get(normalize(row.text)) ?? [];
            review.set(key,{group,category,text:row.text,matches,ids:[]});
        }
        review.get(key).ids.push(id);
    }
}
const compare = (a,b)=>a<b?-1:a>b?1:0;
const candidates = [...review.values()].sort((a,b)=>compare(a.group,b.group)||
    compare(a.category,b.category)||compare(a.text,b.text));
const unique = [...byText.entries()].sort(([a],[b])=>compare(a,b)).map(([text,ids])=>({text,ids}));
await mkdir(output,{recursive:true});
const totals = { files:files.length, occurrences:occurrences.length, unique:unique.length,
    stringTokens:origins.reduce((n,f)=>n+f.stringTokens,0), warnings:origins.reduce((n,f)=>n+f.warnings.length,0) };
await lines('occurrences.jsonl',occurrences);
await lines('unique.jsonl',unique);
await writeJSON('review.json',candidates);
await writeJSON('contexts.json',repeatedContexts(occurrences, contextLabels));
await writeJSON('music.json',tracks);
await writeJSON('manifest.json',{format:1, totals, summary, categories:labels, origins});
console.log(JSON.stringify({ ...totals, tracks:tracks.length }));
if (totals.warnings) process.exitCode = 1;
