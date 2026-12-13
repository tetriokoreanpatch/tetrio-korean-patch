const CARD_SELECTOR = '#zenith_deck_reversename, #zenith_deck_tryhold_new';

function translateCard(element) {
    if (!element.matches(CARD_SELECTOR)) return false;
    const reverse = element.id === 'zenith_deck_reversename';
    const letters = [];
    let title = '';
    for (const part of element.children) {
        if (part.matches(reverse ? '.zsrnsp:empty' : '.zdtry_n_sp:empty')) {
            title += ' ';
            continue;
        }
        if (!part.matches(reverse ? '.zsrnc' : '.zdtry_n')) return false;
        const leaf = reverse ? part.querySelector(':scope > span:only-child') : part;
        const node = leaf?.firstChild;
        if (node?.nodeType !== Node.TEXT_NODE || node.nextSibling || !/^[A-Z]$/.test(node.data)) return false;
        title += node.data;
        letters.push(node);
    }
    if (!Object.hasOwn(TRANSLATIONS, title)) return false;
    const syllables = [...TRANSLATIONS[title]];
    if (!syllables.length || syllables.length >= letters.length) return false;

    // 원래 글자별 애니메이션의 시작 시점과 끝부분의 강조 효과를 유지합니다.
    const output = Array(letters.length).fill('');
    const step = (letters.length - 1) / Math.max(1, syllables.length - 1);
    syllables.forEach((char, i) => { output[Math.round(i * step)] = char; });
    letters.forEach((node, i) => { node.data = output[i]; });
    return true;
}
