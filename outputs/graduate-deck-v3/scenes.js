/* 장면 목록. 장면 하나 = 배경(장면 영상 또는 기본 템플릿) + 비트별 글.
   비트의 글: eb(작은 머리말: 지금 무슨 이야기인지), h(큰 제목: 이 장표가 말하는 한 문장), body(풀어 쓴 설명 1~2줄),
   src(화면 아래 작은 출처), viz(데이터 그림). eb·src를 비트에 안 주면 장면의 eb·src를 쓴다.
   video: media/<video>.mp4. 파일이 아직 없으면 palette 색 화면으로 대신한다. alt: 그 파일이 없을 때 쓸 다른 영상.
   enter: 들어올 때 전환 (fade, portal, slam, tear, wipe, fold, daybreak, none).
   fit: {scale, bg} 영상을 줄여 오른쪽에 붙이고 남는 곳은 bg로 채운다. {shift, bg}는 줄이지 않고 오른쪽으로 shift%만큼 민다. flip: 좌우 반전. vizPanel: 데이터 그림 뒤 반투명 판.
   until: 그 비트에서 영상을 몇 초까지만 튼다. tone: light = 흰 글자, dark = 검은 글자. scrim: "strong"이면 글자 뒤를 더 어둡게 깐다.
   제목 안의 [[ ]]는 형광펜으로 강조한다. \n은 줄바꿈.
   숫자는 content.js의 panel(scripts/deck_panel.py가 분석 결과에서 만든 값)에서 가져온다. */
(() => {
  const P = window.graduateDeckContent.panel;
  const K = P.klips;
  const L = P.lfs;
  const F = Object.fromEntries(L.fields.map((r) => [r.name, r]));
  const BE = L.be;
  const won = (n) => n.toLocaleString("ko-KR");
  const pc = (x) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x) + "%";
  const man = (n) => won(Math.round(n / 100) * 100) + "만 원"; // 7861 → 7,900만 원
  const eff = Object.fromEntries(P.effects.items.map((r) => [r.name, r.pct]));
  const age = (a) => (a ? `${a}세` : "60세 전에 못 찾는다");
  const pc1 = (x) => pc(Math.round(x));
  const rng = ([lo, hi]) => (lo === hi ? `${lo}세` : `${lo}~${hi}세`); // [37, 38] → 37~38세, [42, 42] → 42세

  const META = {
    course: "데이터리터러시의이해 기말발표",
    author: "202466336 신민석",
    date: "2026. 12",
  };

  // 발표 흐름: Background(왜 조사했나) → Insight(공고와 통계가 엇갈린다) → A/B(같은 조건끼리 바로 취업과 석사 진학을 비교)
  //            → Solution(본전 계산기로 내 경우를 넣어 보고, 학위보다 하고 싶은 일이 먼저라는 방향 제시)
  const SECTIONS = [
    ["Background", "떨어지는 취업률, 고민되는 대학원"],
    ["Insight", "엇갈린 신호: 공고와 통계"],
    ["A/B", "바로 취업과 석사 진학, 같은 조건 비교"],
    ["Solution", "본전 계산기와 방향성"],
  ];

  window.graduateDeckSections = SECTIONS;
  window.graduateDeckScenes = [
    {
      id: "title", title: "제목", template: "title",
      meta: {...META, title: ["바로 취업", "vs 대학원"], subtitle: "돈으로 따져 본 문과 졸업생의 선택"},
      beats: [{}, {}],
    },
    {
      id: "agenda", title: "목차", template: "agenda", enter: "lift",
      meta: {...META, heading: "Contents"},
      agenda: SECTIONS,
      beats: [{}],
    },
    {
      id: "cover", ch: 1, title: "떨어지는 취업률, 고민되는 대학원", video: "01-cover", enter: "portal", tone: "dark", scrim: "strong",
      palette: ["#f4dcd6", "#b7cde6"], sources: ["moe", "ai-video"],
      eb: "이 주제를 고른 이유",
      src: "교육부·한국교육개발원 2024년 고등교육기관 졸업자 취업통계(2023년 8월·2024년 2월 졸업자, 조사 기준일 2024.12.31), 일반대학(4년제) 기준 · 진학은 학위 취득을 목적으로 한 모든 진학",
      beats: [
        {h: "4년제 졸업자 취업률,\n1년 새 [[1.8%p]] 떨어졌다", viz: "stat", from: ["전년", "64.6%"], to: ["2024년", "62.8%"], body: "2024년 조사에서 일반대학 졸업자 취업률은 62.8%입니다. 인문계열은 57.2%, 사회계열은 61.5%로 평균보다 낮았습니다.", until: 2.8},
        {h: "인문계열 4년제 졸업자\n[[12명 중 1명]]은 바로 진학", viz: "dots", dots: [12, 1, "인문계열 졸업자 12명 중 1명"], body: "인문계열 진학률은 8.4%(사회계열 2.8%)로 전년과 비슷했고, 4년제 전체는 7.8%에서 8.4%로 올랐습니다."},
      ],
    },
    {
      id: "hook", ch: 2, title: "석사 2년은 경력 1년", video: "02-hook", enter: "slam", tone: "light",
      palette: ["#b8372d", "#6e1b16"], sources: ["embrain-career"],
      eb: "실제 채용공고를 보면", src: "마크로밀엠브레인 마케팅 리서치 경력 연구원 채용공고(2026년 6월, 사람인)",
      beats: [
        {h: "한 리서치 회사의\n[[경력 2년]] 채용공고", body: "자격 요건: 4년제 졸업, 관련 경력 2년 이상", until: 4.4},
        {h: "석사 2년은\n경력 [[1년]]으로만 인정했다", viz: "pairs", rows: [["회사에서 일한 2년", 2, 2], ["석사 2년", 2, 1]], legend: ["보낸 기간", "인정된 경력"], unit: "년", max: 2, body: "“석사 학위 소지자는 경력 1년 인정.” 같은 2년이어도 회사에서 보낸 2년만 온전히 인정됩니다."},
      ],
    },
    {
      id: "data", title: "사용한 자료", template: "agenda", enter: "lift", sources: ["moe", "yp", "klips", "lfs"],
      meta: {...META, heading: "Data"},
      agenda: [
        ["교육부 취업통계", "2024년 졸업자 · 취업률과 평균 소득"],
        ["청년패널", `한국고용정보원 · 문과 졸업자 ${won(P.n)}명 추적`],
        ["노동패널", `한국노동연구원 · ${K.years[0]}~${K.years[1]}년 추적 조사`],
        ["지역별고용조사", `국가데이터처 · 문과 석사 ${won(L.nMA)}건, 예술 ${won(P.lfsArts.nMA)}건`],
        ["채용공고", "2026년 기업·공공기관 · 학위 조건"],
      ],
      beats: [{}],
    },
    {
      id: "myth", ch: 2, title: "석사가 더 번다는 통계의 착시", video: "03-myth", enter: "tear", tone: "dark",
      palette: ["#f6d04a", "#f2b3ad"], sources: ["moe", "klips"],
      eb: "통계에서 보이는 동향",
      beats: [
        {h: "통계상 석사는\n한 달에 [[180만 원]] 더 번다", viz: "myth", body: "2024년 졸업자(전 계열) 월평균 소득, 건강보험 직장가입자 기준", src: "교육부·한국교육개발원 2024년 고등교육기관 졸업자 취업통계", until: 0.8},
        {ch: 3, eb: "직접 따져 보니", h: `그런데 석사의 [[절반 가까이]]는\n학부 졸업 4년이 지나서 취득했다`, body: "그사이 일하며 쌓은 경력이 석사 평균 소득에 섞입니다. 학부 졸업 직후 진학한 사람을 따로 봐야 합니다.",
         src: `한국노동패널, 학사·석사 졸업 연도가 모두 확인된 문과 석사 ${won(K.timingN)}명 중 ${K.laterShare}%`},
      ],
    },
    {
      id: "wage", ch: 3, title: "같은 조건이면 석사 월급이 더 높지 않았다", video: "04-wage", enter: "wipe", tone: "light", vizPanel: true,
      fit: {scale: .8, bg: "radial-gradient(90% 80% at 75% 45%, #5a4634, #21160f 70%)"},
      palette: ["#b48d5c", "#3b2a1b"], sources: ["yp", "moe"],
      eb: "A 바로 취업 vs B 석사 진학", src: `청년패널 YP2007(2007~2020년 조사), 문과 4년제 졸업자 ${won(P.n)}명 중 일반대학원 석사과정 진학자 ${P.nGrad}명(박사·통합과정 제외), 진학자의 ${Math.round(100 * P.entry.within_2y / P.entry.n)}%가 학부 졸업 2년 안에 진학 · 같은 조건끼리 비교한 결과이며 인과를 증명하지는 않습니다`,
      beats: [
        {h: "같은 조건이면\n석사의 월급이 [[더 높지 않았다]]", viz: "pairs", chartTitle: "진학 전 출발선 비교", legend: ["A 바로 취업", "B 석사 진학"], max: 60,
         rows: [["학점 A 비율", P.selection.gpa_A["미진학"].share, P.selection.gpa_A["진학"].share], ["수도권 대학 비율", P.selection.capital["미진학"].share, P.selection.capital["진학"].share], ["아버지 대졸 이상", P.selection.father_college["미진학"].share, P.selection.father_college["진학"].share]],
         body: "진로는 A/B 테스트를 할 수 없어, 성별·전공·졸업 연차가 같은 사람끼리 졸업 후 12년까지 비교했습니다. 진학자(B)는 출발선이 오히려 더 좋았는데도 월급은 높지 않았습니다."},
        {h: `전체 평균은 +58%,\n같은 조건에선 [[${pc(P.wage.pct)}]]`, viz: "wage", body: `+58%는 2024년 전 계열 졸업자 평균끼리 비교한 값입니다. 같은 조건에서 추정한 범위는 ${pc(P.wage.ci[0])} ~ ${pc(P.wage.ci[1])}로, 더 높다고 볼 근거가 없었습니다. 석사를 마쳤을 졸업 7~12년 차만 봐도 결과는 같았습니다(${pc1(P.wage.late)}).`},
      ],
    },
    {
      id: "time", ch: 3, title: "취업률을 따라잡는 데 10년", video: "05-time", enter: "fold", tone: "light", flip: true, vizPanel: true,
      palette: ["#e6a54b", "#5e4127"], sources: ["yp", "cpi", "tuition-national", "tuition-private"],
      eb: "대신 치르는 비용",
      beats: [
        {h: "석사 진학자가 취업률을\n따라잡기까지 [[7~8년]]", viz: "time", body: `졸업 1년 차 취업률: 바로 취업 ${Math.round(P.time.nongrad[0] * 100)}%, 석사 진학 ${Math.round(P.time.grad[0] * 100)}%. 같은 조건으로 비교하면 1~3년 차 ${pc1(P.empGap.employed_t1_3)}p, 4~6년 차 ${pc1(P.empGap.employed_t4_6)}p, 7년 차부터는 차이가 없었습니다.`, src: "청년패널, 졸업 후 연차별 취업률(8년 차까지 표시, 그 뒤는 석사 진학자가 40명 미만)"},
        {h: `졸업 후 10년 동안 덜 번 금액\n약 [[${man(P.gap.peak)}]]`, viz: "cum", body: `매달 약 ${Math.round(P.gap.peak / 120 / 10) * 10}만 원씩 10년입니다(2024년 물가). 등록금은 별도로, 석사 2년에 국립(서울과기대) 약 ${man(P.tuition.national)}, 사립(고려대) 약 ${man(P.tuition.private)}이 더 듭니다.`,
         src: "청년패널(연차별 취업률 × 임금 중앙값 × 12, 졸업 후 10년 차까지) · 등록금: 2024학년도 서울과기대·고려대 일반대학원 인문사회 석사 수업료와 입학금"},
      ],
    },
    {
      id: "who", ch: 3, title: "석사 월급 차이는 전공마다 달랐다", video: "08-split", enter: "tear", tone: "light", vizPanel: true,
      palette: ["#5f6b5a", "#262b25"], sources: ["lfs", "yp"],
      eb: "전국 자료로 넓혀 보면", src: `국가데이터처 지역별고용조사 ${L.years[0]}~${L.years[1]}년 하반기(MDIS 공공용), 25~64세 4년제·석사 졸업 임금근로자, 문과 석사 ${won(L.nMA)}건 · 같은 나이·성별·조사 연도끼리 비교(가중) · 한 시점 비교라 일하다 진학한 사람과 특수대학원이 섞여 있고, 인과를 증명하지 않습니다`,
      beats: [
        {h: `석사 월급 차이는 전공마다 달랐다\n경영·행정·법 [[${pc1(F["경영·행정·법"].pct)}]], 인문은 마이너스`, viz: "split", body: `사회과학은 ${pc1(F["사회과학"].pct)}. 인문 석사는 ${pc1(L.humAll.pct)}로 오히려 적게 벌었습니다.`},
        {h: "인문 석사 [[둘 중 한 명]]은\n종교 관련 직업", viz: "split", reveal: true, body: `목사·신부 같은 종교 관련 종사자가 인문 석사 표본의 ${Math.round(L.clergyShare)}%였습니다(인문 학사는 ${Math.round(L.clergyShareBA)}%). 이들을 제외하면 ${pc1(F["인문"].pct)}로 사실상 차이가 없습니다. 30대 초반은 제외해도 ${pc1(L.hum3034.pct)}로, 같은 사람들을 추적한 청년패널(${pc1(P.split.hum.pct)}, ${P.split.hum.n}명)과 같은 방향입니다.`},
      ],
    },
    {
      id: "service", ch: 4, title: "서비스 제안: 대학원 본전 계산기", template: "service", enter: "lift", sources: ["lfs", "yp", "klips", "pnu-tuition"],
      meta: {...META, labelEn: "Service", labelKr: "대학원 본전 계산기", heading: "내 조건을 넣으면 두 길을 비교해 줍니다",
             lead: "학부 전공, 가려는 대학원, 지원할 직무를 넣으면 바로 취업과 대학원 진학 중 어느 쪽이 이득인지 보여 줍니다.",
             demo: {major: "사회학과", school: "서울과학기술대 일반대학원", job: "마케팅·기획 직군", field: "사회과학", tier: "national"},
             url: "m1nseokshin.github.io/dataLiteracyFinal/calc"},
      beats: [{}, {}],
    },
    {
      id: "calc", ch: 4, title: "본전 계산기", template: "calc", enter: "lift", sources: ["lfs", "yp", "klips", "cpi", "tuition-national", "tuition-private", "pnu-tuition"],
      meta: {...META, labelEn: "Service", labelKr: "대학원 본전 계산기", heading: "전공을 고르면 본전 나이가 나옵니다",
             note: window.graduateDeckContent.calcNote,
             url: "m1nseokshin.github.io/dataLiteracyFinal/calc"},
      beats: [{calc: {field: "예술·디자인", tier: "national"}}, {calc: {field: "경영·행정·법", tier: "national"}}, {calc: {field: "인문", tier: "national"}}],
    },
    {
      id: "postings", ch: 4, title: "석사가 꼭 필요한 일", video: "06-postings", enter: "portal", tone: "light",
      palette: ["#13203f", "#24355f"], sources: ["embrain-entry", "cj-insight", "kdi-opinion", "kdi-policy"],
      eb: "석사가 꼭 필요한 일", src: "2026년 채용공고: 마크로밀엠브레인(6월), CJ제일제당(8월), 한국개발연구원(10월, 잡알리오) · 학위 조건이 대비되는 공고를 골라 읽은 사례로, 전체 공고의 대표값은 아닙니다",
      beats: [
        {h: "소비자 조사 신입은\n[[학사]]로 충분했다", body: "마크로밀엠브레인 신입은 4년제 졸업이면 지원 가능. CJ제일제당 소비자 인사이트는 학위 조건 없이 관련 경력 7년 이상을 요구했습니다.", until: 7},
        {h: "정책 연구는\n[[경제·경영 석사]]가 지원 조건", body: "같은 KDI 채용에서도 여론분석은 학사로, 거시·금융정책 연구는 석사 이상만 지원할 수 있었습니다."},
      ],
    },
    {
      id: "closing", ch: 4, title: "결론", video: "12-closing", enter: "daybreak", tone: "light",
      palette: ["#e07b4b", "#3a2450"], sources: ["lfs", "yp", "klips"],
      eb: "그래서 먼저 볼 것",
      beats: [
        {h: "경제적으로 석사의 가치는\n[[전공]]마다 다르다", body: `석사에 유리하게 계산해도 본전은 경영·행정·법 ${rng(BE["경영·행정·법"])}, 사회과학 ${rng(BE["사회과학"])}입니다. 인문은 은퇴 무렵에도 본전을 찾기 어렵습니다.`, until: 4},
        {h: "그러니 학위보다\n[[하고 싶은 일]]이 먼저", body: "그 일에 석사가 필요할 때 대학원에 진학하는 것이 좋습니다."},
      ],
    },
    {
      id: "outro", title: "감사합니다", template: "thanks", enter: "lift",
      meta: {...META, title: ["감사합니다"], subtitle: "바로 취업 vs 대학원"},
      beats: [{}],
    },
    // 부록: 발표 흐름에서는 빠지고, 질의응답 때 목록(O)이나 주소 #factors로 연다
    {
      id: "breakeven", ch: 3, backup: true, title: "부록: 본전을 찾는 나이(전공별)", video: "07-breakeven", enter: "fade", tone: "light", vizPanel: true,
      fit: {shift: 14, bg: "linear-gradient(180deg, #3a4656 0%, #2a3542 55%, #1d2530 100%)"},
      palette: ["#2a3a5c", "#0f1626"], sources: ["lfs", "yp", "klips", "cpi", "tuition-national", "tuition-private"],
      eb: "이 추세라면 앞으로", src: `덜 번 돈: 청년패널 졸업 후 10년 · 나이별 학사 소득: 한국노동패널 ${K.years[0]}~${K.years[1]} · 석사 월급·취업률 차이: 지역별고용조사 전공·나이대별(종교인 제외, 가중) · 2024년 물가, 35세부터 메우고 60세 은퇴 가정 · 등록금은 국립(서울과기대)~사립(고려대)`,
      beats: [
        {h: `등록금까지 포함하면 본전은\n경영·행정·법 [[${rng(BE["경영·행정·법"])}]]`, viz: "beven", show: 1, body: "졸업 후 10년 동안 덜 번 돈과 등록금을, 석사의 더 높은 월급과 취업률로 메우는 나이입니다."},
        {h: `사회과학은\n[[${rng(BE["사회과학"])}]]`, viz: "beven", show: 2, body: "35세부터 메우기 시작해 60세 은퇴까지로 가정했습니다."},
        {h: "인문은\n[[은퇴]]할 때가 되어서야", viz: "beven", show: 3, body: `국립대 등록금이면 ${BE["인문"][0]}세에 겨우 찾고, 사립대 등록금이면 은퇴까지 찾지 못합니다.`},
        {h: "그마저도\n석사에 [[유리하게]] 계산한 값", body: `석사의 취업률이 더 높은 점(경영·행정·법 +${Math.round(L.empGap["경영·행정·법"])}%p, 사회과학 +${Math.round(L.empGap["사회과학"])}%p)까지 반영했습니다. 여기에는 일하다 진학한 사람과 원래 학점·대학이 더 우수했던 진학자가 섞여 있고, 졸업 직후 진학한 사람들을 추적한 청년패널에서는 월급 차이가 확인되지 않았습니다.`},
      ],
    },
    {
      id: "apply", ch: 4, backup: true, title: "부록: 공고에서 하고 싶은 업무 찾기", video: "11-apply", enter: "wipe", tone: "light", scrim: "strong",
      palette: ["#c98d55", "#553620"], sources: ["kdi-policy"],
      eb: "그래서 이렇게 해 보세요",
      beats: [
        {h: "관심 공고에서\n하고 싶은 업무에 [[밑줄]]", body: "직무 소개와 자격 요건을 나란히 놓고 봅니다. 예: KDI 거시·금융정책연구부 연구원"},
        {h: "그 업무가 석사를 요구하면 대학원,\n아니면 [[먼저 취업]]", small: true, body: "학위가 목표가 아니라, 그 일을 하는 데 학위가 필요한지가 기준입니다."},
      ],
    },
    {
      id: "factors", ch: 3, backup: true, title: "부록: 월급을 가르는 건 대학원이 아니었다", video: "09-weights", enter: "wipe", tone: "light", vizPanel: true, flip: true, scrim: "strong",
      palette: ["#2b2b2e", "#0d0d0f"], sources: ["yp"],
      eb: "출신 대학·집안까지 맞추면", src: `청년패널, 졸업 연차·조사 연도를 맞춘 회귀분석(${won(P.effects.n_people)}명)`,
      beats: [
        {h: "월급을 더 크게 가르는 것은\n[[대학원이 아니었다]]", viz: "effects", until: .6, body: `출신 대학·집안 배경까지 함께 반영한 비교에서 여성 ${pc(eff["여성"])}, 수도권 대학 ${pc(eff["수도권 대학"])}, 경영·경제 전공 ${pc(eff["경영·경제 전공"])}. 대학원 진학은 ${pc(eff["대학원 진학"])}로 여기서도 차이가 확인되지 않았습니다.`},
      ],
    },
    {
      id: "pain", ch: 3, backup: true, title: "부록: 석사가 지름길도 아니다", video: "10-pain", alt: "omni/10-pain-omni-clean", enter: "slam", tone: "light", fit: {shift: 10, bg: "linear-gradient(180deg, #1d4a55 0%, #12303d 50%, #0b1626 100%)"},
      palette: ["#0e3d3d", "#081a28"], sources: ["kallo", "energy"],
      eb: "공고를 보니",
      beats: [
        {h: "석사를 우대하는 공고도\n[[경력]]을 함께 요구했다", body: "석사를 우대하거나 요구하는 공고 중에도 실무 경험을 함께 요구한 곳이 있었습니다."},
        {h: "석사 우대인데도\n[[인턴 6개월]] 필수", body: "신입 지원 자격에 관련 인턴 누적 6개월 이상", src: "깔로 공공·시장 조사 연구원 채용공고(2026년 3월, 사람인)"},
        {h: "석사를 마친 뒤에도\n[[실무 2년]] 더", body: "박사가 아니면 관련 석사 취득 후 관련 실무 2년 이상", src: "한국에너지공단 에너지정책 연구 전문경력직 채용공고(2026년 9월, 잡알리오)"},
      ],
    },
  ];
})();
