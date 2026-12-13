# TETR.IO 한국어 패치

[TETR.IO](https://tetr.io/)의 메뉴와 게임 중 안내를 한국어로 표시하는 비공식 패치입니다.

**[다운로드 및 설치 안내](https://bicheon.dev/tetrio/)** · [오역과 오류 제보](https://github.com/tetriokoreanpatch/tetrio-korean-patch/issues)

## 설치 방법

| 환경 | 설치 경로 | 이번 빌드 |
| --- | --- | --- |
| Chrome | [Chrome 웹 스토어](https://chromewebstore.google.com/detail/tetrio-%ED%95%9C%EA%B5%AD%EC%96%B4-%ED%8C%A8%EC%B9%98/nfaleldbahlmkaodadcjnklomgeefklc) | 1.2.0 · Chrome 111 이상 |
| Firefox | [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/tetr-io-한국어-패치/) | 1.5.0 · Firefox 121 이상 |
| TETR.IO PLUS | [데스크톱 v11 패치 도구](https://tetriokoreanpatch.github.io/tetrio-korean-patch/plus/) | 1.5.0 · PLUS 자동 업데이트 |

**브라우저**에서는 스토어에서 설치한 뒤 [TETR.IO](https://tetr.io/) 탭을 새로고침하세요. 스토어 심사가 끝나기 전에는 이전 버전이 표시될 수 있습니다. 같은 브라우저에 여러 패치를 설치했다면 하나만 켜 두세요.

### 데스크톱 v11 설치

**v10에는 [이전 버전 1.2.2](https://github.com/tetriokoreanpatch/tetrio-korean-patch/releases/tag/1.2.2)를 사용하세요.** v10용과 v11용은 호환되지 않습니다.

1. [한국어 패치 도구](https://tetriokoreanpatch.github.io/tetrio-korean-patch/plus/)의 **GitLab에서 PLUS 원본 받기**를 누르고, 표시된 버전의 데스크톱 v11용 `.asar.zip`을 받아 압축을 풉니다.
2. 패치 도구에서 압축을 푼 PLUS 원본 `app.asar`를 선택하고 검증이 끝나면 새 파일을 저장합니다. 원본과 결과 파일의 SHA-256을 브라우저 안에서 확인합니다. 파일은 서버에 전송되지 않습니다.
3. TETR.IO를 완전히 종료하고 설치 폴더의 기존 `app.asar`를 다른 곳에 백업합니다.
4. 저장한 파일의 이름을 `app.asar`로 맞추고 아래 경로의 파일을 교체한 뒤 앱을 실행합니다. 문제가 생기면 앱을 종료하고 백업한 파일로 복원하세요.

| 운영체제 | 기본 위치 |
| --- | --- |
| Windows | `%LOCALAPPDATA%\Programs\tetrio-desktop\resources\app.asar` |
| macOS | 응용 프로그램에서 TETR.IO를 우클릭 → 패키지 내용 보기 → `Contents/Resources/app.asar` |

PLUS에서 게임 중 한글만 보이지 않으면 직접 설정한 HUN 글꼴을 해제하고 다시 실행해 보세요. 사용자 지정 글꼴이 패치의 한글 글꼴보다 우선합니다.

## 업데이트 방법

- Chrome 1.2.0과 Firefox 1.5.0부터는 번역과 글꼴이 확장 프로그램 안에 들어 있습니다. 스토어에서 새 버전이 공개되면 브라우저의 자동 업데이트 설정에 따라 설치됩니다. GitHub에 소스를 올리는 것만으로는 스토어 버전이 바뀌지 않습니다.
- **데스크톱 v11용 한국어 패치 1.5.0부터 번역, 글꼴, 게임 내 표시 코드와 TETR.IO PLUS가 자동으로 업데이트됩니다.** 1.3.0이나 1.4.0을 사용 중이라면 위 설치 방법에 따라 한 번 교체하세요. 1.4.0은 호환되는 [번역 사전](https://tetriokoreanpatch.github.io/tetrio-korean-patch/plus/catalog-v1.json)만 계속 받습니다.
- 앱을 시작할 때 GitHub Pages에서 서명된 업데이트 정보를 확인합니다. 새 PLUS가 있으면 공식 GitLab에서 v11용 안정판을 받아 별도로 준비합니다. PLUS 본체와 다운로드가 늦게 끝난 패치는 앱을 완전히 종료한 뒤 다음 실행부터 적용됩니다. TETR.IO 데스크톱 자체나 설치 폴더의 파일은 자동으로 교체하지 않습니다.
- 업데이트 요청에는 닉네임이나 게임 기록을 보내지 않습니다. 연결이 끊기거나 검증에 실패하면 마지막으로 검증된 버전 또는 내장 버전으로 시작합니다. 캐시를 초기화하려면 앱을 종료하고 앱 사용자 데이터 폴더 안의 `tetrio-ko-v2`만 다른 위치로 옮기세요.
- 기존 Firefox 1.4.0은 메뉴 번역과 글꼴을, 기존 PLUS 1.2.2는 패치 스크립트와 글꼴을 GitHub Pages에서 불러옵니다. Firefox 1.4.0에 내장된 게임 중 번역 코드와 데스크톱 앱 자체는 이 경로로 바뀌지 않습니다.

## 번역 범위

이번 빌드는 메뉴, 설정, 방, 기록, 도움말, 관전 및 리플레이 안내와 게임 중 카운트다운, 콤보, 층 이름, 부활 과제 등을 번역합니다. 사용자 이름과 일반 채팅 본문은 번역 대상에서 제외합니다. 번역과 한글 글꼴은 설치 파일에 함께 넣습니다.

홀드, 다음, 리플레이 표시는 게임이 읽은 이미지에서 제목의 크기와 픽셀을 확인하고, 일치하는 부분에만 한글을 그려 다시 사용합니다. 기본 보드와 제니스 변형을 지원합니다. 듀오 보드의 빈 칸은 그대로 유지합니다. 새 이벤트나 사용자 지정 스킨에서 제목이 달라지면 원본을 사용합니다.

게임 업데이트로 화면 구조가 바뀌거나 서버에서 새 문구가 내려오면 영어가 남을 수 있습니다. 제보할 때는 이용 환경, 패치 버전, 화면을 여는 순서와 원문을 알려 주세요. 스크린샷에서는 개인 정보와 채팅 내용을 가려 주세요.

## 개발 버전 빌드

저장소 루트에서 Node.js 22.12.0 이상과 npm을 사용하세요.

```sh
npm ci
npx playwright install chromium
npm test
```

`npm test`는 브라우저용 패치를 빌드하고 자동 테스트를 실행합니다. 빌드만 하려면 `npm run build`를 실행하세요. `dist/`에 브라우저별 폴더와 ZIP 파일이 생깁니다.

- **Chrome**에서 `chrome://extensions`를 열고 개발자 모드를 켠 뒤 **압축해제된 확장 프로그램을 로드합니다**에서 `dist/chrome/`을 선택하세요.
- **Firefox**에서 `about:debugging#/runtime/this-firefox`를 열고 **임시 부가 기능 로드**에서 `dist/firefox/manifest.json`을 선택하세요. 브라우저를 다시 시작하면 임시 설치가 해제됩니다.

새 Firefox 등록본의 패키지는 `npm run build -- --firefox-new-listing`으로 빌드합니다. `dist/firefox-bicheondev.zip`은 기존 등록본과 ID가 다르므로 전환 시 기존 확장을 비활성화해 주세요.

### 데스크톱 v11

번역을 고친 뒤 `npm test`로 배포 파일을 다시 생성하고 소스와 함께 커밋합니다. 이전 설치본을 위해 `plus/catalog-v1.json`, `translate.js`, `tetrioplus.js`와 글꼴 경로를 유지합니다.

[GitHub Actions](https://github.com/tetriokoreanpatch/tetrio-korean-patch/actions/workflows/plus-pages.yml)는 main에 푸시할 때 빌드하고, 6시간 간격으로 공식 PLUS 안정판을 확인합니다. 새 빌드는 Desktop v11 원본, 필터 구조, 설치본과 업데이트 파일 재구성 검사를 통과해야 합니다. 호환되지 않으면 기존 배포를 유지합니다. 서명 작업은 별도 환경에서 Ed25519로 배포 정보에 서명합니다. 실행 시 설치본의 공개 키로 서명을 확인하고 각 파일의 SHA-256, 크기, 버전과 배포 순서를 검사합니다. 설치된 업데이트 로더 자체나 데스크톱 주 버전 변경에는 새 설치가 필요합니다.

[TETR.IO PLUS 0.28.5의 v11용 ASAR 압축 파일](https://gitlab.com/UniQMG/tetrio-plus/-/releases/electron-0.28.5-tetrio-v11)을 풀고 원본 `app.asar` 경로를 지정하세요.

```sh
npm run build:plus -- /path/to/app.asar
```

빌드 도구는 입력 파일의 SHA-256과 내부 구조를 확인하고 한국어 패치를 포함한 `dist/plus/app.asar`를 새로 만듭니다. 원본은 그대로 유지됩니다.

### 배포용 패치 도구 생성

위에서 빌드한 결과와 원본을 대조해 패치에 필요한 변경분만 HTML에 넣습니다. 저장소의 `plus/index.html`은 0.28.5 기준 오프라인 설치본입니다. Pages에서는 배포할 때 해당 시점의 호환 버전으로 다시 생성합니다.

```sh
node scripts/build-plus-offline.mjs /path/to/app.asar dist/plus/app.asar plus/index.html
```

## 번역 수정과 검토

| 수정할 내용 | 소스 |
| --- | --- |
| 메뉴와 도움말 | `src/ko/*.json`, 도움말은 `tooltips.json` |
| 같은 원문을 다른 뜻으로 쓰는 버튼과 제목 | `src/context-ko.json`의 원문별 CSS 선택자 |
| 숫자와 링크가 섞인 문장, 화면별 표현, 카드 이름 | `src/phrases.js`, `src/context.js`, `src/cards.js` |
| 화면 변경 감지와 번역 제외 영역, 글꼴과 배치 | `src/runtime.js`, `src/interface.css` |
| 게임 중 카운터, 효과, 층 이름, 시간 단위, 과제, 보드 제목 | `src/game-ko/*.json`, 적용 규칙은 `src/game.js` |

JSON 사전은 영어 원문을 키로 사용합니다. 키를 중복 없이 JavaScript의 `sort()` 순서로 정렬하고 두 칸씩 들여쓰세요. 루트의 `translate.js`와 `tetrioplus.js`는 기존 GitHub Pages 연동에도 쓰이는 생성 파일입니다. `src/`를 수정한 뒤 빌드해서 갱신하세요.

로컬에 저장한 게임 파일에서 번역 후보를 찾으려면 빌드 후 다음 명령을 실행하세요.

```sh
npm run --silent audit:ui -- /path/to/index.html /path/to/tetrio.js /path/to/tetrio.css
```

`scripts/audit-ui.mjs`가 후보와 위치를 JSON으로 출력합니다. 식별자와 동적 문구도 포함될 수 있으므로 실제 표시 맥락을 확인하세요. 실행 중에만 나타나는 문구와 서버 응답은 이 검사만으로 확인하기 어렵습니다.

게임 업데이트 후에는 빌드를 마친 뒤 아래 검사도 실행하세요. 이 도구는 지정한 게임 파일을 실행하지 않고 변환 전후의 구문을 분석합니다. 카운터, 특수 클리어와 클러치 명칭, 듀오 부활 과제와 표시 위치, 보드 제목, 남은 인원 안내, 필요한 글자와 중복 적용을 확인합니다. 새 스킨의 실제 표시 여부는 앱에서 따로 확인하세요.

```sh
node scripts/check-game.mjs /path/to/tetrio.js
```

## 한글 렌더링과 라이선스

게임의 글꼴 이름과 굵기에 맞춰 한글 범위만 등록합니다. 영문, 숫자와 게임 전용 기호는 원본 글꼴에 맡깁니다.

| 게임 글꼴 | 한글 글꼴 | 적용 예시 |
| --- | --- | --- |
| HUN | 한나체 Air | 일반 메뉴, F8 경고 |
| HUN의 시간 표시 | 한나체 Air 110% | 제니스 순위표 갱신과 가입 시점에 쓰던 BMHANNAAirDMJ |
| PFW | Orbit Regular | 채팅, 쪽지와 고정폭 입력칸 |
| C (Config) | Pretendard JP Medium / Bold | 수정된 클라이언트 경고, 후원, 업적 설명 |
| CC (Config Condensed) | CC KR · Pretendard JP Medium / Bold 기반 | 긴 소셜 상태, 시즌 배지 설명 |

Config Regular와 Bold의 CSS 굵기는 게임에서 각각 500과 900입니다. 한글도 같은 두 단계에 등록합니다. `C, sans-serif`처럼 대체 글꼴이 이어져도 같은 조합을 씁니다.

**CC KR**은 패치에서 Config Condensed에 맞춘 한글 글꼴을 부르는 이름입니다. 설치용 글꼴 이름은 너비가 고정된 버전이 `Stack KR Condensed`, 너비를 조절할 수 있는 버전이 `Stack KR Width`입니다. 게임에서는 기존 `CC`의 한글 범위에만 등록합니다.

소셜 상태와 시즌 안내의 영문 표본을 원래 글꼴 두 종류로 비교하면 CC의 문장 폭은 C의 약 80.34%입니다. 한글도 일반 C용 한글의 높이와 기준선을 유지하면서 글자 한 칸의 폭을 80.4%로 맞췄습니다. 세로획 양쪽 윤곽을 한 쌍으로 옮기고, 사선과 곡선은 방향에 맞춰 두께를 보정합니다. 글자 양옆의 여백을 나누고 ‘사용’에서 서로 가까운 ㅏ와 ㅛ의 끝을 줄여 글자 사이를 띄웠습니다.

소셜 창에서 C와 CC의 선택은 게임이 담당합니다. 내 상태와 친구 상태는 문장 단위로 번역하며 상태 아이콘의 위치와 모드명 강조를 보존합니다.

게임 중에는 HUN의 원래 글자 위치와 픽셀을 유지하고 번역에 쓰인 한글만 거리장(SDF)으로 추가합니다.

한글 번역이 들어간 HUN 요소에서만 물결표, 따옴표, 화살표, 버튼 도형 등 14자를 `fonts/marks-ko.woff2`로 보완합니다. `fonttools[woff]`를 설치하고 `python scripts/build-marks.py`를 실행하면 이 파일을 다시 만들 수 있습니다. 원래의 HUN 별 모양과 작은 숫자 코드는 그대로 둡니다.

방 프리셋과 게임 모드의 선택값은 게임이 직접 읽는 키입니다. `innerHTML`은 원문으로 유지하고 `data-items`에서 찾은 항목 이름만 번역해 표시합니다.

게임 중 문구에 새 한글이 들어가면 Python 가상 환경에서 다음 순서로 글꼴을 다시 생성하세요.

```sh
python -m pip install -r TETRIO_KOFONT_GENERATOR/requirements.txt
node scripts/build-ui.mjs
python TETRIO_KOFONT_GENERATOR/kor_gen.py
npm test
```

메뉴와 채팅용 웹폰트까지 다시 만들 때는 `python -m pip install "fonttools[woff]"`와 `python scripts/web-fonts.py`를 실행한 뒤 다시 빌드하세요. 이 스크립트는 기존 패치가 사용하던 Orbit Regular 원본을 내려받아 해시를 확인합니다. 첫 번째 인수로 로컬 `Orbit-Regular.woff2` 경로를 지정할 수도 있습니다.

Config와 Config Condensed용 한글 글꼴은 같은 가상 환경에서 `python scripts/config-fonts.py`로 생성합니다. Pretendard JP v1.3.9의 원본 해시를 확인한 뒤 각각 두 굵기를 만듭니다. 파일이 이미 있다면 `PretendardJP-Medium.woff2`와 `PretendardJP-Bold.woff2`가 있는 폴더를 인수로 넘겨도 됩니다. CC에는 UI 소스에 쓰인 한글과 호환 자모만 담으므로 CC 문구에 새 음절을 추가할 때 글꼴을 다시 생성하세요. 글꼴을 바꾼 뒤에는 확장 프로그램과 PLUS 패키지를 다시 빌드하세요.

저장소에 있는 일반 C용 글꼴로 CC만 다시 만들고 검사할 수도 있습니다.

```sh
python scripts/config-fonts.py --condensed-only
python tests/condensed_test.py
npm test
```

CC의 글자 폭은 일반 C의 80.4%입니다. 세로획 양쪽을 묶어 옮기고 같은 글자의 원래 사선과 곡선의 굵기를 재서 베지어 제어점을 조정합니다. 좁은 글자 안에서는 자음과 모음 사이, 모음의 두 기둥 사이, 자음 안쪽의 여백을 함께 고려합니다. 겹받침 세로획은 원래 굵기의 약 84%로, ㅐ·ㅒ·ㅔ·ㅖ·ㅙ·ㅞ가 들어간 글자의 초성·중성 세로획은 약 87%로 조절합니다. 설치용 가변 글꼴은 양 끝에서 맞닿는 획을 다듬었습니다. 게임의 일반 C 파일은 그대로 유지합니다.

설치용 한글 글꼴은 `python scripts/export-condensed.py dist/stack-kr`로 생성합니다. Stack KR Condensed는 폭 80.4%의 고정판이고 Stack KR Width는 `wdth` 축을 80.4부터 100까지 조절하는 가변판입니다. 각각 Medium과 Bold로 나뉘며 현대 한글 11,172음절과 호환 자모 52자를 담습니다. 영문, 숫자와 공백은 함께 쓰는 글꼴에 맡깁니다. 재배포할 때는 생성된 OFL.txt를 함께 제공합니다. 게임에는 UI에 필요한 부분만 추린 WOFF2가 포함되어 따로 설치할 필요가 없습니다.

한글 글꼴은 우아한형제들의 [한나체 Air](https://www.woowahan.com/fonts), JAMO의 [Orbit Regular](https://github.com/JAMO-TYPEFACE/Orbit), 길형진의 [Pretendard JP](https://github.com/orioncactus/pretendard/tree/v1.3.9/packages/pretendard-jp)를 가공했습니다. [SIL Open Font License 1.1](fonts/OFL.txt)이 적용됩니다.

TETR.IO, TETR.IO 로고, TETRA LEAGUE, OSK와 OSK 로고는 OSK의 상표입니다.

## 문자열 전체 추출

`npm run extract:strings -- /path/to/input /path/to/output`은 입력 폴더의 JS, HTML, CSS, JSON 파일을 하위 폴더까지 읽습니다. 출력은 입력 폴더 밖에 둡니다. 게임 파일을 실행하지 않으며 번역 사전을 변경하지 않습니다. 로그인 정보, 개인 대화, 계정 데이터가 포함된 프로필이나 네트워크 기록을 입력으로 사용하지 마세요.

- `occurrences.jsonl`은 중복을 포함한 위치별 원문, `unique.jsonl`은 각 원문과 출현 ID 목록입니다. 위치의 줄과 열은 1부터, UTF-16 오프셋은 0부터 세며 끝은 포함하지 않습니다.
- JS는 따옴표 문자열, 객체의 문자열 키, 템플릿의 모든 조각과 빈 문자열을 토큰과 대조합니다. 완성형 템플릿과 결합식은 별도 행에 `{{0}}` 등의 슬롯으로 표시합니다. 슬롯에 런타임 값을 대입하지 않습니다. 인코딩된 HTML 등 파생 행은 바깥 문자열의 위치와 내부 위치를 구분합니다.
- `manifest.json`에 파일별 해시, 처리 건수, 오류가 기록됩니다. `review.json`은 검수 편의용 분류입니다. 사전 일치만으로 실행 중 번역을 보장할 수 없습니다. `music.json`의 곡명과 아티스트는 번역하지 않습니다.
- `contexts.json`에서 웹 클라이언트(`client/`), 실행 화면(`runtime/`), 튜토리얼(`tutorial/`)의 반복 문구를 찾습니다. 같은 원문을 다른 곳에서 사용해도 각 위치의 ID와 분류를 유지합니다. 문맥별 사전에 등록된 항목은 한 곳에서만 발견되어도 함께 기록합니다. 후보를 묶을 때만 줄바꿈 없는 공백을 일반 공백으로 바꾸고 양끝 공백을 제외합니다.
- 상위 폴더명을 출처 그룹으로 사용합니다. 과거 패치 노트는 `notes/`로 분리할 수 있습니다. `*.ui.json`은 공개 고정 문구로 정제한 배열만 받습니다. 각 행에 문자열 필드 `text`, `location`, `kind`, `screen`이 필요합니다.
- 배경 지식과 용어 구분은 [한국어 번역 참고서](docs/terminology-ko.md)에 있습니다.
