// 독립 문장으로 번역할 수 없는 텍스트 노드만 부모와 함께 지정합니다.
// 계정 이름, 링크, 관전 대상 등 중간의 요소는 게임이 만든 그대로 유지합니다.
const SOUND_LABELS = {
    'SE Vol': '효과음 음량', 'BGM Vol': '배경음악 음량', Vol: '음량', Pan: '좌우 균형',
    Name: '곡명', 'Name (Original)': '원제', Artist: '아티스트', 'Artist (Original)': '아티스트 원명',
    Genre: '장르', Source: '출처', 'Now Playing': '재생 중', Bar: '마디',
    Queue: '대기열', Downloading: '다운로드 중', Cached: '캐시됨', Decoding: '디코딩 중',
    'In Memory': '메모리에 로드됨', 'Memory Use': '메모리 사용량',
    'Dyn Layers': '동적 레이어', 'Same Layers': '동일한 레이어',
};

// 수치, 시간, 닉네임을 캡처하고 같은 단어가 쓰인 다른 화면에는 적용하지 않습니다.
function modNotice(_, action, quoted) {
    const names = quoted.slice(1, -1).split('", "').map(key => {
        const title = key.replace(/[A-Z]+/g, word => word[0] + word.slice(1).toLowerCase());
        return TRANSLATIONS[key] ?? TRANSLATIONS[title] ?? key;
    });
    const mods = names.map(name => '“' + name + '”').join(', ');
    return mods + (action === 'unlocked' ? ' 모드를 잠금 해제했어요!' : ' 모드를 마스터했어요!');
}

// 게임 코드 필터가 없는 환경에서는 St()가 영문 단위를 그대로 반환합니다.
// 시각과 사용자 입력을 구분하기 위해 전체가 경과 시간인 경우만 바꿉니다.
function durationKo(value) {
    if (/^an instant$/i.test(value)) return '방금';
    return value.replace(/^(\d+) (year|month|day|hour|minute|second)s?$/i, (_, count, unit) =>
        count + ({ year: '년', month: '개월', day: '일', hour: '시간', minute: '분', second: '초' })[unit.toLowerCase()]);
}

function elapsedKo(value) {
    const time = durationKo(value);
    return time === '방금' ? time : time + ' 전';
}

const penaltyPanels = ':is(#banned_warning, #blocked_warning)';
const penaltyText = penaltyPanels + ' > p:not(.banreason)';
const networkMessage = '#dialogs .oob_modal p:has(> #networkerror_fault_indicator)';

const TEXT_RULES = [
    // 역방향 카드는 원래 모드명을 가리킵니다. 뒤집은 뒤의 별칭으로 바꾸지 않습니다.
    ['.achievement_info_object', /^highest floor discovered with the reversed "([^"]+)" mod$/,
        (original, name) => {
            const mode = name === 'PENTR.IO' ? name : TRANSLATIONS[name] ?? TRANSLATIONS[name.toUpperCase()];
            return mode ? '‘' + mode + '’ 카드를 뒤집어 도달한 최고층' : original;
        }],
    ['#notifications .notification > p', /^this replay contains one or more unknown options (\d+)$/, '이 리플레이에 알 수 없는 옵션이 $1개 있어요.'],
    ['#notifications .notification > p', /^(.+) controller connected$/, '$1 컨트롤러가 연결됐어요.'],
    ['#dialogs .oob_modal:has(#account_delete) > h1', /^DELETING ([\w-]+)$/, '$1 계정 삭제'],
    ['#dialogs .ban_modal p.modal_also', /^warning id (\S+)$/, '경고 ID $1'],
    ['#dialogs .ban_modal p:not(.banreason)', /^you were warned at (.+) for the following reason:$/, '$1에 다음 사유로 경고를 받았어요.'],
    [penaltyPanels + ' > p.modal_also', /^#(\d+): ban id $/, '#$1: 제재 ID '],
    [penaltyText, /^your (.+?) was (silenced|restricted|blocked) at (.+) for the following reason:$/,
        (_, subject, action, date) => {
            const target = subject === 'account' ? '계정' : subject === 'ip' ? 'IP' : subject;
            const status = { silenced: '채팅 제한', restricted: '이용 제한', blocked: '차단' }[action];
            return date + '에 다음 사유로 ' + target + '에 ' + status + ' 조치가 적용됐어요.';
        }],
    [penaltyText, /^this ban will not expire\.$/, '이 제재는 만료되지 않아요.'],
    [penaltyText, /^this ban expires in (.+)\.$/, (_, time) => '제재 만료까지 ' + durationKo(time)],
    ['.notification:has(> img[src$="/silenced.svg"]) > p', /^this silence expires in (.+)\.$/i,
        (_, time) => '채팅 제한 만료까지 ' + durationKo(time)],
    [networkMessage, /^an update is required to connect to multiplayer servers\. click below to update!$/,
        '멀티플레이 서버에 접속하려면 업데이트가 필요해요. 아래 버튼을 눌러 업데이트하세요!'],
    [networkMessage, /^a TETR\.IO moderator or administrator has kicked you from the server\. please reload to see the status of your account\.$/,
        'TETR.IO 운영진이 서버에서 추방했어요. 새로고침해서 계정 상태를 확인하세요.'],
    [networkMessage, /^a TETR\.IO moderator or administrator has banned you from the server\. please reload to see the status of your account\.$/,
        'TETR.IO 운영진이 서버 이용을 정지했어요. 새로고침해서 계정 상태를 확인하세요.'],
    [networkMessage, /^our anti-cheat has flagged your actions as suspicious\. please reload to see the status of your account\.$/,
        '부정행위 방지 시스템이 의심스러운 활동을 감지했어요. 새로고침해서 계정 상태를 확인하세요.'],
    [networkMessage, /^you were logged out manually\. please log back in again\.$/, '수동으로 로그아웃했어요. 다시 로그인해 주세요!'],
    ['#dialogs .oob_modal:has(#networkerror_fault_indicator) p', /^REASON: (.+)$/, '연결 종료 사유: $1'],
    ['#dialogs .oob_modal:has(#networkerror_fault_indicator) p.modal_also', /^(SOCKET ID|WORKER|SPOOL): (.+)$/,
        (_, label, value) => ({ 'SOCKET ID': '소켓 ID', WORKER: '워커', SPOOL: '스풀' })[label] + ': ' + value],
    ['#tetra_tltimer > b, #league_tltimer > b', /^(.+) AGO$/, (_, time) => elapsedKo(time)],
    ['#tetra_tltimer > b, #league_tltimer > b', /^(.+) FROM NOW$/, (_, time) => durationKo(time)],
    ['.social_notification > p > b:only-child, .notification.snotify > p > b:only-child',
        /^\d+ (?:year|month|day|hour|minute|second)s?$/i, durationKo],
    ['.order_listing_item tr:nth-last-child(-n+2) > td:nth-child(2)', /^(.+), ([^,]+) ago$/,
        (_, date, time) => date + ', ' + elapsedKo(time)],
    ['.tetra_modal_record_league h5 > .ms', /^\/10 rating games$/, '/10 배치 경기'],
    ['#pair_ft', /^FT(\d+)$/, '$1선승제'],
    ['#ban_header', /^YOU HAVE BEEN RESTRICTED$/, '이용이 제한됐어요'],
    ['#notifications .notification > p', /^you've (unlocked|mastered) the ("[^"]+"(?:, "[^"]+")*) mods?!$/, modNotice],
    ['#notifications .notification > p', /^the sound effects could not be hotswapped due to an error: (.+)$/, '효과음을 바꾸지 못했어요. ($1)'],
    ['#mm_avgtime_time > span', /^SECOND$/, '초'],
    ['.playerresult .record_result > span', /^POINTS?$/, '점'],
    ['#replaytools_seekbar_tip .seekbar_tip_issue', /^ finesse pieces?$/, '개 블록에서 피네스 실수'],
    ['.achievement_info_rank', /^of ([\d,.-]+)$/, '목표 $1'],
    ['.achievement_info_rank', /^top ([\d.]+)% \(#([\d,]+)\) $/, '상위 $1% (#$2) '],
    ['.achievement_info_rank', /^(?:you're )?the very best! \(#1\) $/, '최고예요! (#1) '],
    ['.achlb_time', /^together with $/, '함께 플레이한 친구 · '],
    ['.record_ts', /^([\d.]+)% TOWARDS NEXT LEVEL$/, '다음 레벨까지 $1% 진행'],
    ['.record_ts', /^ achievements?$/, '개 업적'],
    ['.record_extra', /^ pieces - $/, '개 블록 - '],
    ['.record_extra', /^ KO(?:'s)? - avg\. speed $/, ' KO - 평균 속도 '],
    ['.record_extra', /^, peak $/, ', 최고 속도 '],
    ['.chat_embed_stats', /^ ko(?:'s)? - $/, ' KO - '],
    ['.tetra_news_ts', /^(.+) ago$/, (_, time) => elapsedKo(time)],
    ['.tetra_news_item', /^ reached #([\d,]+) in (.+) with (a time of|a score of|an altitude of) $/,
        (_, rank, mode, metric) => ' 님이 ' + lookup(TRANSLATIONS, mode) + '에서 ' + rank + '위 달성 • ' + lookup(TRANSLATIONS, metric + ' ')],
    ['.supporter_modal center > p > b:only-child', /^ALL (\d+) LUCKY PLAYERS$/, '행운의 플레이어 $1명 모두'],
    ['.supporter_modal .supporter_bumper',
        /^ much for (gifting Supporter|supporting) — (their benefits should be applied instantly|your benefits should be applied instantly|your tag has been extended)\. With your support, I can keep developing TETR\.IO as we both love it\. (You're awesome!|Stay awesome!)$/,
        (_, action, benefit, end) => ' 고마워요'
            + ' — ' + (benefit === 'your tag has been extended' ? '서포터 기간을 연장했어요.' :
                benefit.startsWith('their') ? '선물 받은 분에게 바로 혜택이 적용돼요.' : '바로 혜택이 적용돼요.')
            + ' 덕분에 우리 둘 다 좋아하는 TETR.IO를 계속 개발할 수 있어요. '
            + (end === 'Stay awesome!' ? '앞으로도 쭉 멋진 모습 보여 주세요!' : '정말 멋져요!')],
    ['#supporter_payment_price > div', /^(\d+) recipients$/, '받는 사람 $1명'],
    ['#supporter_payment_price > div', /^(\d+) months?( ?)$/, '$1개월$2'],
    ['#supporter_payment_price > div > span', /^\((\d+) years?(?:, (\d+) months?)?\)$/,
        (_, years, months) => '(' + years + '년' + (months ? ' ' + months + '개월' : '') + ')'],
    ['#supporter_payment_price .offer', /^(\d+)% OFF!$/, '$1% 할인!'],
    ['#supporter_payment_price .offer', /^save (\d+)% (in total )?by (gifting|buying in bulk)$/,
        (_, amount, total, type) => (type === 'gifting' ? '선물 시 ' : '한꺼번에 구매 시 ') + (total ? '총 ' : '') + amount + '% 절약'],
    ['.notification > p > b, .social_notification > p > b, .ig_chat_message.chat_banner > p > b', /^(\d+) months?$/, '$1개월'],
    ['.social_notification > p > b, .notification.snotify > p > b', /^TETR\.IO Supporter$/, 'TETR.IO 서포터'],
    ['.social_notification > p > b, .notification.snotify > p > b', /^friended you back$/, '서로 친구가 됐어요'],

    ['.supporter-perk:has(> img[src$="/supporter-perk-duo.png"])', /^play\s+$/, ''],
    ['#notifications .notification > p, #notifications > div > p', /^the sound effects could not be loaded due to an error: (.+)$/,
        (_, reason) => reason === 'failed to fetch' ? '효과음 파일을 내려받지 못했어요.' : '효과음을 불러오지 못했어요. (' + reason + ')'],
    ['#about_line', /^BY\s+$/, '제작 '],
    ['.credit_title', /^ALUMNI$/, '이전 참여자'],
    ['#zenith_party_ready_mods', /^DUO OTHER MODS ETC$/, '듀오 및 기타 모드'],
    ['#soundtest_title', /^Radiance Test$/, 'Radiance 테스트'],
    ['.soundtest_root h2', /^SE$/, '효과음'],
    ['.soundtest_root h2', /^BGM$/, '배경음악'],
    ['.soundtest_root h2', /^BGM Dynamics$/, '배경음악 변화'],
    ['.soundtest_root h2', /^Search$/, '검색'],
    ['.soundtest_root b', /^([A-Za-z ()]+)\.*: $/, (text, label) =>
        Object.hasOwn(SOUND_LABELS, label) ? SOUND_LABELS[label] + ': ' : text],
    ['#diyusi_enemies h1', /^(\d+) TARGETING YOU$/, '$1명이 나를 조준 중'],
    ['#electron_ota_info_left', /^([\d.]+ \/ [\d.]+) MiB downloaded$/, '$1 MiB 다운로드 완료'],
    ['.notification > p', /^your username was changed from (\S+) to (\S+)\.$/, '닉네임을 $1에서 $2(으)로 변경했어요.'],
    ['#dialogs .ban_modal h1', /^REPORT (\S+)$/, '$1 님 신고'],
    ['#dialogs .ban_modal h1', /^REPORT (\S+) for (.+)$/, (_, name, category) =>
        name + ' 님 신고 · ' + lookup(TRANSLATIONS, category)],
    ['#dialogs .ban_modal p', /^please choose a category to report (\S+) to the TETR\.IO moderators for\. repeatedly placing false reports may result in a ban\.$/,
        '$1 님을 TETR.IO 운영진에게 신고할 사유를 선택하세요. 허위 신고를 반복하면 이용이 제한될 수 있어요.'],
    ['#dialogs .ban_modal p', /^please explain briefly why you are reporting (\S+) for (.+) to the TETR\.IO moderators below\. repeatedly placing false reports may result in a ban\.$/,
        (_, name, category) => name + ' 님을 신고하는 이유를 아래에 간단히 적어 주세요. TETR.IO 운영진이 ‘' + lookup(TRANSLATIONS, category) + '’ 항목으로 검토해요. 허위 신고를 반복하면 이용이 제한될 수 있어요.'],
    ['#dialogs .ban_modal .modal_warning_stern', /^you have already reported (\S+) very recently\. multiple reports from the same user are handled as one, so unless you are adding important additional context, please refrain from sending repeated reports\. abuse of the reporting system may result in a ban\.$/,
        '최근에 이미 $1 님을 신고했어요. 같은 사용자의 신고는 한 건으로 처리하니 중요한 정보를 추가할 때만 다시 신고해 주세요. 신고 기능을 악용하면 이용이 제한될 수 있어요.'],
    ['[id^="account_connection_"][id$="_link"]', /^LINK$/, '연동'],
    ['#version_line', /^version (.+) \(press F8 for more info\)$/, '버전 $1 (F8로 자세히 보기)'],
    ['#dirtyflag_gfx, #dirtyflag_gl, #dirtyflag_client', /^DIRTY( \([^)]+\))?$/, '재시작 필요$1'],
    ['#dirtyflag_net', /^RIBBON'D$/, '재연결됨'],
    ['#dirtyflag_net', /^BAD$/, '연결 불안정'],
    ['#spectate .keystone', /^LIVE$/, '실시간'],
    ['#replaytools_timestamp > span', /^frame (\d+)$/i, '프레임 $1'],
    ['.ig_chat_message.system > p', /^Now spectating ([\w-]+)$/, '$1 관전 중'],
    ['.ig_chat_message.system > p', /^Now targeting ([\w-]+)$/, '$1 조준 중'],
    ['#waitstate_next', /^NEXT POINT IN $/, '다음 라운드까지 '],
    ['#waitstate_next', /^VICTORY IN $/, '승리까지 '],
    ['#replaytools_seekbar_tip .seekbar_tip_issue', /^(\d+) faults?$/, '실수 $1회'],
    ['#replaytools_seekbar_tip .seekbar_tip_issue_severe', /^(.*) choke$/, '$1 지연'],
    ['#replaytools_seekbar_tip *', /^FLOOR (\d+)$/, '$1층'],
    ['#dialogs p, .notification p', /^your battery is critically low \((\d+)%\), and your device may shut down soon\.$/, '배터리가 $1% 남았어요. 기기가 곧 꺼질 수 있어요.'],
    ['#dialogs p, .notification p', /^your battery is running low \((\d+)%\), so consider plugging it in first\.$/, '배터리가 $1% 남았어요. 먼저 충전기를 연결해 주세요.'],
    ['#ttsdtc_main', /^\s*The (\d{4}) TETR\.IO World Series \(TWS\) is an international tournament series where teams of five, representing their country, play in a 5v5 format\.\s*$/, '$1 TETR.IO 월드 시리즈(TWS)는 각국을 대표하는 5인 팀이 5대5로 겨루는 국제 대회예요.'],
    ['#registeralt_form > h1', /^are you\s+$/, ''],
    ['#registeralt_form > h1', /^\?$/, ' 님이신가요?'],
    ['#registeralt_form .modal_also, #about_legal p', /^read the\s+$/, ''],
    ['#mm_playercount', /^\s*IN GAME$/, '명 게임 중'],
    ['#mm_playercount', /^\s*IN QUEUE -\s*$/, '명 대기 중 - '],
    ['#preload_msgs p', /^loading fonts… (\(\d+\/\d+\))$/, '글꼴 불러오는 중… $1'],
    ['#preload_msgs p', /^loading textures… (\(\d+\/\d+\))$/, '텍스처 불러오는 중… $1'],
    ['#roomprepare_detail', /^(\d+) \/ (\d+) players loaded$/, '$1 / $2명 준비 완료'],
    ['#sr_playercount', /^(\d+) PLAYERS?$/, '$1명'],
    ['#league_ticker', /^(\d+) GAMES? WON$/, '$1승'],
    ['#social_bottom_online', /^([\d,. ]+) ONLINE$/, '$1명 온라인'],
    ['#social_top_sessiontime', /^(.+) this session$/, (_, time) => '접속 시간 ' + durationKo(time)],
];

const ACCOUNT_MESSAGES = [
    [
        ['log out from ', ''],
        ['?', ' 계정에서 로그아웃할까요?'],
    ],
    [
        ['log out all devices logged into ', ''],
        [', including this one? this will disconnect you everywhere - use it if you forgot to log out somewhere.',
            ' 계정으로 로그인한 모든 기기에서 로그아웃할까요? 이 기기에서도 로그아웃돼요. 다른 기기에서 로그아웃하는 걸 잊었다면 이 기능을 사용하세요.'],
    ],
    [
        ['delete your account ', ''],
        [' and all attached data?', ' 계정과 관련 데이터를 모두 삭제할까요?'],
    ],
    [
        ['change your username from ', '닉네임을 '],
        [' to ', '에서 '],
    ],
];
