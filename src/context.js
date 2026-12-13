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

const TEXT_RULES = [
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
    ['.tetra_news_ts', /^(.+) ago$/, (_, elapsed) => elapsed === '방금' ? elapsed : elapsed + ' 전'],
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
    ['#social_top_sessiontime', /^(.+) this session$/, '접속 시간 $1'],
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
