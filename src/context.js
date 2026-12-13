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

const TEXT_RULES = [
    ['.supporter-perk:has(> img[src$="/supporter-perk-duo.png"])', /^play\s+$/, ''],
    ['#notifications .notification > p, #notifications > div > p', /^the sound effects could not be loaded due to an error: (.+)$/,
        (_, reason) => reason === 'failed to fetch' ? '효과음 파일을 내려받지 못했어요.' : '효과음을 불러오지 못했어요. (' + reason + ')'],
    ['#about_line', /^BY\s+$/, '제작 '],
    ['.credit_title', /^ALUMNI$/, '이전 참여자'],
    // 실제 프리셋 ID는 설정값으로 쓰이므로 직접 수정했을 때의 표시만 번역합니다.
    ['#game-presets', /^custom$/, '사용자 지정'],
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
