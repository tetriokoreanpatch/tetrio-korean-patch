const style = document.createElement('style');
style.id = 'tetrio-korean-patch';
style.textContent = fontFace;
(document.head || document.documentElement).appendChild(style);

// 곡명과 아티스트는 원제, 사용자 추가 곡까지 그대로 둡니다.
// 다른 설정에도 쓰이는 선택 목록은 무작위 재생 항목으로 음악 목록만 구분합니다.
const musicModes = ['RANDOM', 'RANDOMcalm', 'RANDOMbattle'];
const exceptMusicModes = attr => musicModes.map(mode => `:not([${attr}="${mode}"])`).join('');
const MEDIA_CONTENT = [
    '#now_playing', '#now_playing_jp', '#bgmtweak .bgmtweak_header[data-id]',
    '.music_picker[data-song]' + exceptMusicModes('data-song'),
    '#list_request_scroller:has(> [data-id="RANDOMbattle"]) > .scroller_item[data-id]' + exceptMusicModes('data-id'),
    '#soundtest_currentsound', '[id^="soundtest_currentsong"]', '#soundtest_searchquery', '#soundtest_searchitems',
    // 크레딧에서 이름 링크 옆의 .jp_kana는 번역할 역할 설명입니다.
    '.credit_owner > .flex-item:has(> .jp_kana:only-child)', '.tetra_live_item',
].join(', ');

// 채팅, 닉네임, 방 이름은 메뉴 문구와 같아도 번역하지 않습니다.
// 텍스트 노드만 나중에 삽입되거나 수정된 경우에도 조상까지 확인합니다.
const USER_CONTENT = [
    'script', 'style', 'noscript', 'textarea', '[contenteditable=true]',
    // 설정 선택 후 이 요소의 innerHTML을 그대로 서버에 보냅니다.
    '.room_config_spinner:not(.music_picker)',
    // 복사할 제재 ID에는 BAN! 접두어도 포함됩니다.
    '.modal_also > span[style*="user-select: all"]',
    MEDIA_CONTENT, '.quickjoin > span',
    '.chat_message h1', '.chat_tag', '.chat_message:not(.system) > p:not(:has(.chat_embed)):not(.ig_chat_message.chat_banner > p:has(> .tetra_pop[data-username] + b + .tetra_pop[data-username]))',
    // 관리자 사유와 주문 설명·거래 번호에는 메뉴 문구와 같은 단어도 들어갑니다.
    '.banreason', '.tetra_pop[data-username]',
    '.order_listing_item td > i', '.order_listing_item tr:nth-child(5) td:nth-child(2) > b',
    '.notification:has(> img[src$="/silenced.svg"]) p > b',
    '.dm_chat_message:not(.system) > p', '[id^="account_connection_"].linked > p', '#following_spectate b', '#data_spectate span', '#data_replay span',
    '.chat_embed_ally > span', '.notification.snotifydm p', '.inline_self',
    '.rssp_username', '.rssp_username_longduo', '#pair_name_p1', '#pair_name_p2',
    '#waitstate_a_username', '#waitstate_b_username', '.tetra_modal > .avatar + h2',
    '#me_username', '#tetra_me_username', '.scroller_player > h1', '.record_owner',
    '.social_relationship > h1 > span', '#social_dm_username', '#registeralt_username',
    '#room_listing_name', '.room_listing_name', '#room_content_name', '.room_listing_id',
    '.credit_tm', '.leagueplayer_name', '#scoreslide_leader_name', '.scoreslide_player > p', '.referee_point > p',
    '#zenith_party_self_username', '#zenith_party_other.tetra_pop #zenith_party_other_username',
    '.achlb_owner', '.ach_userable[data-username]:not(.achlb_entry)', '.achievement_info_extra_ally',
    '.notification.modalnotify > p > b:has(+ .notification_timeoutbar)',
    '.notification.snotify > p > br + b:nth-child(3):has(+ b:last-child)',
    '.notification > h1 > span:only-child', '.social_notification > h1 > span:only-child',
    '.notification.snotify > p > b > span:only-child', '.social_notification > p > b > span:only-child',
].join(', ');

function lookup(dict, value) {
    const key = value.replaceAll('\u00a0', ' ');
    if (Object.hasOwn(dict, key)) return dict[key];
    const trimmed = key.trim();
    if (!trimmed || !Object.hasOwn(dict, trimmed)) return value;
    return value.replace(/\S[\s\S]*\S|\S/, () => dict[trimmed]);
}

function translateLabel(parent, source) {
    const key = source.replaceAll('\u00a0', ' ').trim();
    if (Object.hasOwn(CONTEXT_LABELS, key)) {
        for (const [selector, label] of Object.entries(CONTEXT_LABELS[key])) {
            if (parent.matches(selector)) return source.replace(/\S[\s\S]*\S|\S/, () => label);
        }
    }
    return lookup(TRANSLATIONS, source);
}

const countryNames = new Intl.DisplayNames(['ko'], { type: 'region', fallback: 'none' });
function flagName(flag) {
    const code = flag?.getAttribute('src')?.match(/\/res\/flags\/([a-z]{2})\.svg/i)?.[1];
    return code && countryNames.of(code.toUpperCase());
}

const attributes = ['title', 'placeholder', 'data-block-reason', 'data-title'];
function translateAttributes(element) {
    for (const name of attributes) {
        const value = element.getAttribute(name);
        if (!value) continue;
        if ((name === 'title' || name === 'data-title') && element.closest(MEDIA_CONTENT)) continue;
        let result = lookup(name === 'title' ? TOOLTIPS : TRANSLATIONS, value);
        if (name === 'title' && element.matches('img[src*="/res/zenith-mods/pbicons"]')) {
            result = lookup(TRANSLATIONS, value);
        }
        if (name === 'title' && element.matches('#config_account_supporter_bar')) {
            result = value.replace(/^Expires (.+)$/, '만료 일시 $1');
        }
        if (name === 'title' && element.matches('.leveltag')) {
            result = result.replace(/^(\d+)% towards next level$/, '다음 레벨까지 $1% 진행');
        }
        if (name === 'title' && element.matches('.hb_outerinfo')) {
            result = result.replace(/^This ad slot was given out and licensed for free to (.+) for a non-commercial notable community event\.\s+Beyond its use of the TETR\.IO advertising kit, it is not affiliated with TETR\.IO\.\s+For more information on TETR\.IO homebanner advertising, click here\.$/,
                '비영리 커뮤니티 행사를 위해 $1에 무상으로 제공된 광고 공간이에요.\nTETR.IO 광고 키트를 사용하는 것 외에는 TETR.IO와 관련이 없어요.\n홈 배너 광고에 대해 더 알아보려면 여기를 클릭하세요.');
        }
        if (name === 'title' && element.matches('img.flag')) {
            result = flagName(element) || result;
        }
        if (result !== value) element.setAttribute(name, result);
    }
}

// 한글 번역이 들어간 HUN 요소에서만 보이지 않는 부호를 보완합니다.
// 영문, 채팅 글꼴, 전용 숫자(× 등)와 아이콘을 다른 글꼴로 대체하지 않습니다.
function supportMarks(element, text) {
    if (!/[~‘’“”←↑→↓♥○□△✕]/.test(text)) return;
    if (element.ownerDocument.defaultView?.getComputedStyle(element).fontFamily === 'HUN') {
        element.setAttribute('data-tetrio-ko-marks', '');
    }
}

function translateText(node) {
    const parent = node.parentElement;
    // 시계나 점수처럼 매 프레임 바뀌는 숫자와 이미 번역된 한글은 건너뜁니다.
    if (!parent || !/[a-zA-Z?]/.test(node.data) || parent.closest(USER_CONTENT)) return;
    // 소셜 상태는 강조된 모드명까지 원문 그대로 모아 문장 단위로 번역합니다.
    if (parent.matches(presenceSelector) || (parent.localName === 'b' && parent.parentElement?.matches(presenceSelector))) return;
    // 관전 문구를 조각별로 바꾸면 어순과 닉네임 구분이 사라집니다.
    if (parent.childElementCount && parent.matches('#data_replay, #data_spectate, #following_spectate')) return;
    if (parent.matches('.supporter_modal center > p > b:only-child') && !/^ALL \d+ LUCKY PLAYERS$/.test(node.data)) return;
    if (parent.id === 'zenith_party_other_username' && node.data !== 'waiting for player') return;
    let value = translateLabel(parent, node.data);
    if (parent.matches('#ttsdtc_dialog p > b')) {
        value = node.data.replace(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})(?:st|nd|rd|th)$/,
            (_, month, day) => (1 + 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(month) / 3) + '월 ' + day + '일');
    }
    if (parent.matches('#waterfall > div > p')) {
        // 제니스 대사는 게임이 %p1 또는 %p2를 실제 닉네임으로 치환한 뒤 전달합니다.
        const named = /^([\w-]+)( .+)$/.exec(node.data);
        if (named) for (const role of ['%p1', '%p2']) {
            const key = role + named[2];
            if (Object.hasOwn(TRANSLATIONS, key)) {
                value = TRANSLATIONS[key].replace(role, named[1]);
                break;
            }
        }
    }
    if (parent.matches('#config_account_country')) {
        const name = flagName(parent.querySelector('img.flag'));
        if (name) value = ' ' + name;
    }
    if (parent.matches('.tetra_records_scale[data-value="country"], .tetra_players_scale[data-value="country"]')) {
        const code = document.body.dataset.country;
        if (/^[A-Z]{2}$/.test(code)) value = countryNames.of(code) || value;
    }
    for (const [selector, pattern, replacement] of TEXT_RULES) {
        if (pattern.test(node.data) && parent.matches(selector)) {
            value = node.data.replace(pattern, replacement);
            break;
        }
    }
    if (value !== node.data) {
        node.data = value;
        supportMarks(parent, value);
    }
}

const selectorGroups = new Map();
for (const [selector, pattern, replacement] of SELECTOR_TRANSLATIONS) {
    if (!selectorGroups.has(selector)) selectorGroups.set(selector, []);
    selectorGroups.get(selector).push([pattern, replacement]);
}
const accountSelector = '#dialogs .oob_modal > p';
const combinedSelector = [...selectorGroups.keys(), accountSelector, presenceSelector, CARD_SELECTOR].join(', ');

function translatePhrases(element) {
    if (element.closest(USER_CONTENT)) return;
    if (element.matches(presenceSelector)) return translatePresence(element);
    if (element.matches(accountSelector)) return translateAccount(element);
    if (element.matches(CARD_SELECTOR)) return translateCard(element);
    const nodes = [];
    let original = '';
    for (const child of element.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
            if (child.data.includes('{{')) return;
            original += child.data.replaceAll('\u00a0', ' ');
        } else {
            original += '{{' + nodes.length + '}}';
            nodes.push(child);
        }
    }
    // 같은 업적 칸에서 발급 번호와 소수점은 그대로 두고 층 단위만 숫자 뒤로 옮깁니다.
    if (element.matches('.achievement_info_value, .achlb_value') && nodes[0]?.textContent !== '층') return;
    if (original === 'has {{0}}' && nodes[0]?.textContent !== '서로 친구가 됐어요') return;
    let result = original;
    for (const [selector, rules] of selectorGroups) {
        if (!element.matches(selector)) continue;
        for (const [pattern, replacement] of rules) {
            result = result.replace(pattern, replacement);
        }
    }
    if (result === original) return;
    if (!nodes.length && element.childNodes.length === 1) {
        supportMarks(element, result);
        element.firstChild.data = result;
        return;
    }
    const parts = result.split(/\{\{(\d+)\}\}/);
    const children = parts.map((value, i) => i % 2 ? nodes[Number(value)] : value);
    // 잘못된 번역으로 링크가 사라지거나 두 번 들어가지 않도록 검사합니다.
    if (parts.length !== 2 * nodes.length + 1 || !nodes.every(node => children.includes(node))) return;
    // 솔로 리플레이의 두 번째 칸만 모드명입니다. 대전에서는 양쪽 모두 닉네임입니다.
    if (element.id === 'data_replay' && original === 'watching {{0}} play {{1}}') {
        const mode = nodes[1];
        if (mode.nodeType === Node.ELEMENT_NODE && mode.matches('span') && !mode.childElementCount) {
            const label = lookup(TRANSLATIONS, mode.textContent);
            if (label !== mode.textContent) mode.textContent = label;
        }
    }
    supportMarks(element, result);
    element.replaceChildren(...children.filter(Boolean));
}

// 문장 앞뒤를 함께 확인해야 물음표 하나가 다른 대화상자에서 번역되지 않습니다.
function translateAccount(element) {
    if (!element.querySelector('.inline_self')) return;
    const text = [...element.childNodes].filter(node => node.nodeType === Node.TEXT_NODE);
    for (const rules of ACCOUNT_MESSAGES) {
        if (!rules.every(([source], index) => text[index]?.data === source)) continue;
        rules.forEach(([, localized], index) => { text[index].data = localized; });
        break;
    }
}

// 게임은 선택 시 innerHTML을 프리셋 키로 조회하고 방 설정으로 전송합니다.
// 실제 텍스트는 건드리지 않고 게임이 제공한 id와 이름의 대응을 표시용으로만 씁니다.
const roomSelection = '.room_config_spinner:is(#game-presets, [data-index="match.gamemode"])';
function showRoomSelection(element) {
    const key = element.textContent;
    const items = (element.dataset.items || '').split(';').map(row => row.split(',', 2));
    const label = element.id === 'game-presets' && key === 'custom' ? 'CUSTOM'
        : items.find(([id, name]) => key === id || key === name)?.[1];
    const ko = label && lookup(TRANSLATIONS, label);
    if (ko && ko !== label) element.dataset.tetrioKoSelection = ko;
    else delete element.dataset.tetrioKoSelection;
}

function translateChanges(roots, phrases) {
    function visit(node) {
        if (node.nodeType === Node.TEXT_NODE) {
            translateText(node);
        } else if (node.nodeType === Node.ELEMENT_NODE) {
            if (node.matches('script, style, noscript')) return;
            if (node.matches(roomSelection)) showRoomSelection(node);
            translateAttributes(node);
            if (node.matches(combinedSelector)) phrases.add(node);
            for (const child of node.childNodes) visit(child);
        }
    }
    for (const root of roots) {
        if (!root.isConnected) continue;
        let ancestor = root.parentElement;
        while (ancestor && !roots.has(ancestor)) ancestor = ancestor.parentElement;
        if (!ancestor) visit(root);
    }
    for (const target of phrases) {
        if (target.isConnected) translatePhrases(target);
    }
}

function start() {
    const observer = new MutationObserver(records => {
        const roots = new Set();
        const phrases = new Set();
        for (const record of records) {
            const target = record.target;
            if (!target.isConnected) continue;
            if (record.type === 'attributes') {
                translateAttributes(target);
                continue;
            }
            if (record.type === 'characterData') roots.add(target);
            else for (const child of record.addedNodes) roots.add(child);

            const element = target.nodeType === Node.TEXT_NODE ? target.parentElement : target;
            if (element?.matches(roomSelection)) showRoomSelection(element);
            const phrase = element?.closest(combinedSelector);
            if (phrase) phrases.add(phrase);
        }
        translateChanges(roots, phrases);
    });
    observer.observe(document.body, {
        subtree: true, childList: true, characterData: true,
        attributeFilter: attributes,
    });
    translateChanges(new Set([document.body]), new Set());
}

if (document.body) start();
else document.addEventListener('DOMContentLoaded', start, { once: true });
