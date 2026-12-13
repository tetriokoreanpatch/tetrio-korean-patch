// 내 상태는 아이콘이 뒤에, 친구 목록에서는 앞에 붙습니다.
const presenceSelector = '#social_status, .social_relationship > p';

function roomPresence(text) {
    const match = /^(In|Spectating|Ending) (?:a (public|private) custom room|an online|a ROYALE) (game|lobby)$/.exec(text);
    if (!match) return;
    const [, action, visibility, place] = match;
    const name = visibility ? (visibility === 'public' ? '공개 ' : '비공개 ') + TRANSLATIONS['CUSTOM ROOM']
        : TRANSLATIONS[text.includes('ROYALE') ? 'ROYALE' : 'ONLINE'];
    if (place === 'lobby') return name + (visibility ? '에서 대기 중' : ' 로비에 있음');
    if (action === 'Spectating') return name + ' 관전 중';
    if (action === 'Ending') return name + ' 경기 마무리 중';
    return name + (visibility ? '에서 게임 중' : ' 게임 중');
}

function translatePresence(element) {
    const own = element.id === 'social_status';
    const children = [...element.children];
    const icon = own ? children.pop() : children.shift();
    if (!icon?.matches('img[src^="/res/status/"]') || children.length > 1) return;
    const text = element.textContent.trim();
    if (!/^[A-Za-z]/.test(text)) return;
    const mode = children[0];
    const parts = [];
    if (mode) {
        // 먼저 완성된 문장을 번역해야 'Playing QUICK PLAY'에서 '플레이'가 중복되지 않습니다.
        if (!mode.matches('b') || mode.childElementCount || mode.childNodes.length !== 1) return;
        const message = TRANSLATIONS[text] ?? roomPresence(text);
        const label = TRANSLATIONS[mode.textContent.toUpperCase()];
        if (!message || !label || message === text) return;
        const start = message.indexOf(label);
        if (start < 0) return;
        mode.firstChild.data = label;
        parts.push(message.slice(0, start), mode, message.slice(start + label.length));
    } else {
        if (!['In Menus', 'Online', 'Offline', 'Away', 'Busy', 'Blocked', 'Not a friend', 'Status unknown'].includes(text)) return;
        const label = TRANSLATIONS[text] ?? TRANSLATIONS[' ' + text]?.trim() ?? TRANSLATIONS[text.toUpperCase()];
        if (!label || label === text) return;
        parts.push(label);
    }
    if (own) element.replaceChildren(...parts, ' ', icon);
    else element.replaceChildren(icon, ' ', ...parts);
}

// {{0}}, {{1}} 등은 원래 순서대로 번호를 붙인 자식 요소입니다.
// 원문 전체가 일치하는 경우에만 적용하고, 링크나 이름을 HTML로 다시 파싱하지 않습니다.
const SELECTOR_TRANSLATIONS = [
    // 리플레이의 —(U+2014)는 HUN에서 별 모양으로 표시되는 구분 기호입니다.
    // 닉네임과 전용 글꼴로 쓰인 전체 라운드 수를 보존합니다.
    ['#data_replay', /^watching \{\{0\}\} play \{\{1\}\}$/, '{{0}} 님의 {{1}} — 관전 중'],
    ['#data_replay', /^watching \{\{0\}\} VS \{\{1\}\}$/, '{{0}} VS {{1}} — 관전 중'],
    ['#data_replay', /^watching \{\{0\}\} VS \{\{1\}\}, round \{\{2\}\}([^{}\s]*)$/, '{{0}} VS {{1}} 라운드 {{2}}$1 — 관전 중'],
    ['#data_spectate', /^spectating \{\{0\}\}$/, '{{0}} · 관전 중'],
    ['#data_spectate', /^spectating \{\{0\}\} VS \{\{1\}\}$/, '{{0}} VS {{1}} · 관전 중'],
    ['#data_spectate', /^spectating \{\{0\}\} PLAYERS$/, '{{0}}명 · 관전 중'],
    ['#following_spectate', /^following \{\{0\}\}$/, '{{0}} · 따라가는 중'],
    ['#following_spectate', /^waiting for \{\{0\}\}$/, '{{0}} · 기다리는 중'],

    ['.quickjoin', /^opening replay (\{\{0\}\})$/, '리플레이 $1 여는 중'],
    ['.quickjoin', /^supporting (\{\{0\}\})$/, '$1 님 후원 중'],
    ['.quickjoin', /^joining room (\{\{0\}\})$/, '$1 방에 입장 중'],
    ['#config_account_totp_tokens', /^you have (\{\{0\}\})\/(\d+) recovery codes remaining\.$/, '복구 코드 $2개 중 $1개 남았어요.'],
    ['#electron_ota_info_right', /^Update from v(\S+) to v(\{\{0\}\})$/, 'v$1에서 v$2 버전으로 업데이트'],

    ['.room_guide_addendum', /^you just joined ROYALE - /, '로얄에 참여했어요. '],
    ['.room_guide_addendum', /^you just created an online game - /, '온라인 방을 만들었어요. '],
    ['.room_guide_addendum', /^you just joined an online game - /, '온라인 방에 입장했어요. '],
    ['.room_guide_addendum', /you will (play in|spectate) the next game in this lobby\. please wait for the current game to finish\. feel free to spectate or play ZEN while waiting!$/,
        (_, role) => '현재 게임이 끝나면 이 방에서 다음 게임을 ' + (role === 'play in' ? '플레이해요.' : '관전해요.') + ' 기다리는 동안 관전하거나 젠 모드를 즐겨 보세요!'],
    ['.room_guide_addendum', /(you|the HOST) can start the game once two players are in the room \(and not spectating\)!$/,
        (_, host) => '관전자를 제외하고 플레이어가 2명 이상이면 ' + (host === 'you' ? '직접' : '방장이') + ' 게임을 시작할 수 있어요!'],
    ['.room_guide_addendum', /the next game will start automatically\.\s+please wait just a moment longer!$/, '다음 게임은 자동으로 시작돼요. 조금만 더 기다려 주세요!'],
    ['.room_guide_addendum', /the game will start whenever (you press|the HOST presses) START\. good luck!$/,
        (_, host) => (host === 'you press' ? '시작 버튼을' : '방장이 시작 버튼을') + ' 누르면 게임이 시작돼요. 행운을 빌어요!'],

    ['#footer_text, #sys_guide > h2, .scroller_block > h2', /^welcome to (.+)!$/, '$1에 오신 걸 환영해요!'],
    ['#footer_text', /^change (.+) DESKTOP settings$/, '$1 데스크톱 설정을 변경하세요'],
    ['#footer_text', /^change settings in your (.+) account$/, '$1 계정 설정을 변경하세요'],
    ['#footer_text', /^thank you for playing (.+)!$/, '$1를 플레이해 주셔서 고마워요!'],
    ['#footer_text', /^tweak your settings for a better (.+) experience$/, '$1를 더 편하게 즐길 수 있도록 설정을 조정하세요'],
    ['#footer_text', /^(.+) played by (.+) on (.+)$/, (_, mode, who, date) =>
        who + ' 님의 ' + lookup(TRANSLATIONS, mode) + ' 경기 · ' + date],
    ['#footer_text', /^(.+) versus (.+) played on (.+)$/, '$1 vs $2 · $3'],
    ['#sig_about > p', /^all about (.+)$/, '$1에 관한 모든 것'],
    ['#sig_config > p', /^tweak your (.+) experience$/, '$1 설정을 변경하세요'],
    ['#sys_guide > p, .scroller_block > p', / is a free(?:-to-win)? familiar yet fast-paced online stacker in the same genre as tetris, and played by millions across the globe\./,
        '는 전 세계 수백만 명이 즐기는 무료 온라인 블록 쌓기 게임이에요. 익숙한 테트리스 방식으로 빠르게 진행돼요.'],

    ['#about_supporter > h1', /^support (.+)$/i, '$1 후원'],
    ['#about_desktop > h1, #config_electron > h1', /^(.+) DESKTOP$/, '$1 데스크톱'],
    ['#config_electron > p', /^change settings for (.+) DESKTOP$/, '$1 데스크톱 설정 변경'],
    ['#config_export > p', /^download a \.TTC file of your config you can drag into (.+) to import$/, '$1에 끌어다 놓으면 설정을 불러올 수 있는 .TTC 파일 다운로드'],
    ['#header_text', /^CONFIG \/ (.+) DESKTOP$/, '설정 / $1 데스크톱'],
    ['#video_powersave', /^make (.+) run slowly to keep other programs running smoothly$/, '다른 프로그램이 원활하게 작동하도록 $1 실행 속도 낮추기'],
    ['[data-menuview="config_electron"] .scroller_block > .ns', /^• hit F5 to reload (.+)$/, '• F5를 눌러 $1 새로고침'],
    ['[data-menuview="config_electron"] .scroller_block > .ns', /^(.+) DESKTOP V(.+)$/, '$1 데스크톱 V$2'],
    ['.electron_jump', /^open in (.+) DESKTOP$/, '$1 데스크톱에서 열기'],
    ['.electron_jump_also', /^GET (.+) DESKTOP$/, '$1 데스크톱 다운로드'],

    ['#enter_matchmaking > p', /^(.+) CLICK TO CANCEL$/, '$1 클릭하면 취소'],
    ['#tetra_tltimer, #league_tltimer', /^SEASON (\d+) (START|END)ED \{\{0\}\}$/,
        (_, season, action) => '{{0}} 시즌 ' + season + (action === 'START' ? ' 시작' : ' 종료')],
    ['#tetra_tltimer, #league_tltimer', /^SEASON (\d+) (START|END)S \{\{0\}\}$/,
        (_, season, action) => '시즌 ' + season + (action === 'START' ? ' 시작까지 ' : ' 종료까지 ') + '{{0}}'],
    ['#referee_top, #roommodeblurb, #scoreslide_header', /^VERSUS (.+)$/, '대결 $1'],
    ['#referee_top, #roommodeblurb, #scoreslide_header', /^TETRA LEAGUE (.+)$/, '테트라 리그 $1'],
    ['#referee_top, #roommodeblurb, #scoreslide_header', / FT(\d+)/, ' $1선승제'],
    // 이름과 추가 보상(색상이 있는 span)을 분리하고 원문의 느낌표를 유지합니다.
    ['#waterfall > div > p', /^([\w-]+) ko'd by ([\w-]+)(!?)$/, '$2 → $1 KO$3'],
    ['#waterfall > div > p', /^([\w-]+) ko'd themselves$/, '$1 자멸'],
    ['#waterfall > div > p', /^you ko'd yourself$/, '자멸했어요'],
    ['#waterfall > div > p', /^ko'd by ([\w-]+)(!?)$/, '$1에게 KO당함$2'],
    ['#waterfall > div > p', /^ko'd ([\w-]+)(!?)( \{\{0\}\})?$/, '$1 KO$2$3'],
    ['#waterfall > div > p', /^([\w-]+) ko'd ([\w-]+)( \{\{0\}\})?$/, '$1 → $2 KO$3'],
    ['#waterfall > div > p', /^assist ([\w-]+)( \{\{0\}\})?$/, '$1 KO 어시스트$2'],
    ['#zenith_deck_infos > div > p', /^reach floor (.+) to unlock$/, '$1층 도달 시 잠금 해제'],
    ['#zenith_zenithtimer, #tetra_zenithtimer, #zenithresults_zenithtimer', /^LEADERBOARD CYCLED (.+) AGO$/, (_, time) => elapsedKo(time) + ' 리더보드 초기화'],
    ['#zenith_zenithtimer, #tetra_zenithtimer, #zenithresults_zenithtimer', /^LEADERBOARD CYCLES IN (.+)$/, (_, time) => '리더보드 초기화까지 ' + durationKo(time)],
    ['.rank_sub', /^TOP (.+)%$/, '상위 $1%'],
    ['.rank_sub', /^(?:(.+?) (improvement|behind) • )?last PB was (.+) ago$/,
        (_, difference, direction, elapsed) => {
            const past = '이전 최고 기록은 ' + elapsedKo(elapsed);
            if (!difference) return past;
            const amount = difference.replace(/ points$/, '점');
            return amount + (direction === 'improvement' ? ' 향상' : ' 뒤처짐') + ' • ' + past;
        }],
    ['.menuslide_rollup', /^SPECTATE (.+)$/, '$1 관전하기'],
    ['#tetra_myrecords .record_result', /^ÿòìýøûĂ (.+)$/, '승리 $1'],
    ['#tetra_myrecords .record_result', /^íîïîêý (.+)$/, '패배 $1'],

    ['#mm_avgtime_time', /^(\d+\+?) (\{\{0\}\})(?: (\d+) (\{\{1\}\}))?$/,
        (_, first, unit, second, seconds) => first + unit + (seconds ? ' ' + second + seconds : '')],
    ['.playerresult .record_result', /^(\d+) (\{\{0\}\})$/, '$1$2'],
    ['.ig_chat_message.chat_banner > p', /^\{\{0\}\} just gifted \{\{1\}\} of TETR\.IO Supporter to \{\{2\}\}!$/,
        '{{0}} 님이 {{2}} 님에게 TETR.IO 서포터 {{1}} 이용권을 선물했어요!'],
    ['.social_notification > p, .notification.snotify > p', /^has gifted you \{\{0\}\} of \{\{1\}\}!$/,
        '{{1}} {{0}} 이용권을 선물로 받았어요!'],
    ['.social_notification > p:has(> b:only-child), .notification.snotify > p:has(> b:only-child)', /^has \{\{0\}\}$/, '{{0}}'],
    ['.achievement_info_extra, .chat_embed_ally', /^together with (.+)$/, '함께 플레이한 친구 · $1'],
    ['.ig_chat_message.system > p', /^Welcome to Quick Play chat! Please remember to be civil to your opponents - chat is actively monitored\.\n\nThis chat is linked with (.+)\.$/,
        '빠른 플레이 채팅에 오신 걸 환영해요! 채팅은 모니터링되니 상대방에게 예의를 지켜 주세요.\n\n이 채팅은 $1와 연결돼 있어요.'],
    ['.notification > p', /^changing (.+) requires a restart to (fully )?go in effect\. hit F5 on your keyboard to restart\.$/, '$1 설정을 적용하려면 F5를 눌러 게임을 다시 시작하세요.'],
    ['.notification > p', /^The Duo mod is a (.+) — one of the two players needs Supporter\.(.+) paid for you this time, but if you want to play Duo with someone who doesn't have Supporter yet, why not (.+) and pick some up\?$/,
        '듀오는 $1이에요 — 두 사람 중 한 명은 서포터여야 해요.$2 님 덕분에 이번에는 플레이할 수 있었어요. 서포터가 없는 친구와도 듀오를 즐기고 싶다면 $3 서포터가 되어 보세요.'],
    ['#dialogs > .tetra_modal > h3', /^JOINED (.+) AGO$/, (_, time) => elapsedKo(time) + ' 가입'],
    ['.achievement_info_value, .achlb_value', /^\{\{0\}\} (\d+)(\{\{1\}\})?$/, '$1{{0}}$2'],
    ['.social_notification > p, .notification.snotify > p', /The result of your match with (\{\{\d+\}\}) \(played ([^{}]+)\) has been nullified\./,
        '$1 님과 진행한 경기($2)의 결과가 무효 처리됐어요.'],
    ['.social_notification > p, .notification.snotify > p', /As a result, you have (gained|lost) (\{\{\d+\}\})\.$/,
        (_, outcome, score) => '이에 따라 ' + score + (outcome === 'gained' ? '을 얻었어요.' : '을 잃었어요.')],
    ['.social_notification > p, .notification.snotify > p',
        /^You are temporarily unable to enter matchmaking again (for|until) \{\{0\}\}\. Please take this time to solve any connection issues and\/or get a fresh mindset\.$/,
        (_, when) => '{{0}}' + (when === 'for' ? ' 동안' : '까지') +
            ' 매치메이킹에 참가할 수 없어요. 그동안 연결 문제를 해결하거나 잠시 쉬어 가세요.'],

];
