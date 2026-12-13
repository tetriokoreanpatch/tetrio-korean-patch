// PLUS v11 starts one request at filter registration. All three filters share
// one snapshot. Only the dictionaries change, never the installed JS or fonts.
let currentGame = builtin.game;
const ready = loadKoreanCatalog(builtin, data => validKoreanCatalog(data, builtin, glyphs))
    .catch(() => builtin)
    .then(catalog => {
        // Some game strings are written inside double quotes in the site's JS.
        // Preserve the game's literal newline and formatting escapes only.
        const literal = value => JSON.stringify(value).slice(1, -1)
            .replace(/\\\\([nf])/g, '\\$1');
        const encode = (map, render) => Object.fromEntries(
            Object.entries(map).map(([key, value]) => [key, render(value)]));
        currentGame = {
            ...catalog.game,
            counters: encode(catalog.game.counters, literal),
            effects: encode(catalog.game.effects, literal),
            floors: encode(catalog.game.floors, literal),
            units: encode(catalog.game.units, value => value.replace(/[\\`$]/g, '\\$&')),
        };
        const ui = uiHead +
            'const TRANSLATIONS = ' + JSON.stringify(catalog.ui) + ';\n' +
            'const CONTEXT_LABELS = ' + JSON.stringify(catalog.context) + ';\n' +
            'const TOOLTIPS = ' + JSON.stringify(catalog.tooltips) + ';\n' + uiTail;
        return { ui, png, fnt };
    });
registerKoreanFilters(createRewriteFilter, () => ready);
