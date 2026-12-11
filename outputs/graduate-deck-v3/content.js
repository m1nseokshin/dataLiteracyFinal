/* 발표 내용: 출처, 장표별 발표 시간(초), 대본. (v3: 장면 영상 덱)
   흐름: 지루한 첫 장표 → 질문 → 배경 → 발견(청년패널, 노동패널) → 문제 → 해결 → 다시 첫 장표.
   공고 사례는 data/graduate-path/five-career-postings.csv,
   졸업자 소득·취업률은 docs/03-graduate-path-analysis.md(교육부 2024 졸업자 취업통계),
   panel은 scripts/yp_analysis.py가 만든 outputs/yp-analysis/summary.json(청년패널 YP2007, 일반대학원 기준)에서 가져왔다. */
(() => {
  const source = (label, url, text) => ({label, url, text});
  const alio = (id) => "https://job.alio.go.kr/mobile2021/recruit/recruitView.do?idx=" + id;

  window.graduateDeckContent = {
    sources: {
      cpi: source("통계청 소비자물가지수(2020=100) 연간 총지수", "https://www.index.go.kr/unity/potal/eNara/sub/showStblGams3.do?stts_cd=422601&idx_cd=4226&freq=Y&period=N", "1996~2024년 금액을 2024년 물가 기준으로 환산(scripts/cpi.py)"),
      "tuition-national": source("서울과학기술대 2024학년도 대학원 등록금 책정표", "https://www.seoultech.ac.kr/storage/www/ckfinder/files/FCAD14A3890C483793D74C9FEC3866E6.pdf", "일반대학원 인문사회 석사 수업료 학기당 3,404,000원, 입학금 22,000원"),
      "tuition-private": source("고려대 2024학년도 1학기 일반대학원 등록금 일람표", "https://www.korea.ac.kr/sites/ko/files/2024_Registration_fee(grad).pdf", "인문·사회 수업료 학기당 5,237천원, 입학금 1,142천원"),
      "ai-video": source("장면 영상: AI 생성", "https://dreamina.capcut.com", "배경 영상은 Dreamina Seedance 2.5와 Google Flow Omni 1.2로 생성했습니다. 데이터와 무관한 연출용 화면입니다."),
      klips: source("한국노동연구원 한국노동패널조사(KLIPS) 1–27차 원자료", "https://www.kli.re.kr/klips", "1998~2024년 전 연령 추적. 인문·사회계열 4년제 학사 3,731명, 석사 435명 분석(scripts/klips_analysis.py)"),
      lfs: source("국가데이터처 지역별고용조사 2021~2025년 하반기 B형 공공용 마이크로데이터(MDIS)", "https://doi.org/10.23333/PN.50149389.V2.2", "25~64세 4년제·석사 졸업 임금근로자 중 인문학·사회과학·경영행정법 전공, 학사 76,515건·석사 9,578건(해마다 약 1,900건, 같은 사람이 여러 해 들어갈 수 있음). 같은 나이·성별·조사 연도끼리 비교, 가중값 적용(scripts/lfs_analysis.py). 인문 석사의 51%가 종교 관련 종사자(직업 코드 254)라 이들을 뺀 값과 넣은 값을 함께 표시"),
      yp: source("한국고용정보원 청년패널조사 YP2007 1–14차 원자료", "https://survey.keis.or.kr/yp/ypdownload/List.jsp", "2007년 만 15~29세 10,206명을 2020년까지 매년 추적. 인문·사회계열 4년제 졸업자 2,037명, 그중 일반대학원 석사과정 진학자 70명 분석(scripts/yp_analysis.py, yp_deep.py)"),
      moe: source("교육부 2024년 고등교육기관 졸업자 취업통계", "https://www.moe.go.kr/boardCnts/viewRenew.do?boardID=294&boardSeq=105011&lev=0&m=020402&opType=N&s=moe", "2023년 8월·2024년 2월 졸업자, 보도자료 첨부(hwpx) 계열별·학교 유형별 표. 일반대학 취업률 62.8%(전년 64.6%), 인문 57.2%(57.6%), 사회 61.5%(62.7%). 일반대학 진학률 8.4%(전년 7.8%), 인문 8.4%(8.5%), 사회 2.8%(2.8%). 진학은 학위 취득 목적의 모든 진학. 월평균 소득 일반대학 314.6만 원, 석사 496.2만 원(입학 전 취업자 포함)"),
      "embrain-career": source("마크로밀엠브레인 마케팅 리서치 경력 연구원 공고", "https://www.saramin.co.kr/zf_user/jobs/view?rec_idx=54272775", "4년제 졸업 및 경력 2년 이상, 석사 학위 소지자는 경력 1년 인정"),
      "embrain-entry": source("마크로밀엠브레인 소비자 패널 데이터 리서치 신입 공고", "https://www.saramin.co.kr/zf_user/jobs/view?rec_idx=54327212", "4년제 졸업·예정자, 신입부터 경력 3년 이하"),
      "cj-insight": source("CJ제일제당 Consumer Insight 공고(2026년 8월)", "https://recruit.cj.net/recruit/ko/recruit/recruit/detail.fo?closeYn=99999&zz_jo_num=J20260831039552", "소비자 조사·인사이트 관련 경력 7년 이상. 학위 조건은 적혀 있지 않음"),
      kallo: source("깔로 공공·시장 조사 연구원 공고", "https://www.saramin.co.kr/zf_user/jobs/view?rec_idx=53364884", "신입은 관련 인턴 누적 6개월 이상 필요, 석사 우대"),
      "cj-ux": source("CJ 4DPLEX 몰입형 경험 UX 리서처 공고", "https://pikk.co.kr/job/30845", "관련 석사 이상과 관련 분야 7년 이상, 석·박사 과정 연구경력 포함"),
      dbdlab: source("디비디랩 주니어 UX 리서처 공고", "https://www.wanted.co.kr/wd/111202", "신입부터 경력 2년까지 지원 가능, 조사 관련 전공 우대"),
      "kdi-opinion": source("KDI 여론분석팀 연구원 공고", alio("306411"), "학사 학위 취득자, 최소 경력 요구 없음"),
      "kdi-policy": source("KDI 거시·금융정책연구부 연구원 공고", alio("306411"), "경제·경영 분야 석사 이상 또는 취득예정자"),
      kwdi: source("한국여성정책연구원 행정원 공고", alio("303981"), "학사 이상"),
      energy: source("한국에너지공단 에너지정책 연구 전문경력직 공고", alio("305060"), "경제학·기술경영학 박사, 또는 관련 석사 취득 후 관련 실무 2년 이상"),
    },
    // 장표별 발표 시간. 합계 210초(3분 30초). 부록(factors)은 질의응답용이라 시간을 두지 않는다.
    talk: {title: 5, agenda: 10, cover: 27, hook: 11, myth: 18, wage: 24, time: 18, who: 21, pain: 13, postings: 13, breakeven: 21, apply: 13, closing: 10, outro: 6},
    // 청년패널 분석 결과 (일반대학원 진학자 대 미진학자)
    panel: {"n": 2037, "nGrad": 70, "wage": {"moe": 57.7, "pct": -3.5, "ci": [-12.7, 6.5], "late": -2.0, "lateCi": [-15.3, 13.3]}, "time": {"nongrad": [0.684, 0.74, 0.774, 0.799, 0.797, 0.802, 0.786, 0.773], "grad": [0.203, 0.414, 0.508, 0.542, 0.596, 0.659, 0.738, 0.78]}, "gap": {"peak": 5932}, "breakEven": {"lo": 5.9, "hi": 15.3, "ciHi": 6.5, "years": 30, "base": 3064, "retireYears": 25}, "split": {"hum": {"pct": -12.6, "ci": [-21.9, -2.2], "n": 30, "need": 7.5}, "soc": {"pct": 8.9, "ci": [-6.6, 26.9], "n": 21, "need": 2.6}}, "effects": {"n_people": 1645, "n_grad_people": 51, "items": [{"name": "여성", "pct": -23.1, "ci": [-25.3, -20.7]}, {"name": "수도권 대학", "pct": 17.0, "ci": [13.4, 20.8]}, {"name": "경영·경제 전공", "pct": 9.7, "ci": [5.7, 13.9]}, {"name": "대학원 진학", "pct": -5.3, "ci": [-14.5, 4.8]}, {"name": "아버지 대졸 이상", "pct": 4.9, "ci": [1.4, 8.4]}, {"name": "사회계열", "pct": -1.3, "ci": [-4.6, 2.1]}]}, "robust": [-3.6, -3.5, -3.7, -3.5, 0.1], "interaction": {"diff_pct_points": -21.7, "se": 9.7, "p_value": 0.026, "note": "인문 석사 효과 − 사회 석사 효과(로그 차이 ×100). 6개 하위집단 비교 중 하나"}, "selection": {"gpa_A": {"미진학": {"share": 32.4, "n": 1200}, "진학": {"share": 44.7, "n": 47}}, "capital": {"미진학": {"share": 40.5, "n": 1872}, "진학": {"share": 54.3, "n": 70}}, "father_college": {"미진학": {"share": 34.2, "n": 1872}, "진학": {"share": 44.3, "n": 70}}}, "entry": {"n": 70, "within_2y": 55, "after_4y": 9, "unknown": 2}, "empGap": {"employed_t1_3": -36.3, "employed_t4_6": -19.6, "employed_t7_12": 4.2}, "klips": {"nBA": 3731, "nMA": 435, "years": [1998, 2024], "prem": 10.9, "premCi": [4.4, 17.8], "byAge": [["25-29", 8.0, -2.3, 19.4], ["30-34", 6.4, -1.5, 14.9], ["35-39", 13.4, 5.3, 22.1], ["40-44", 7.4, -1.2, 16.8], ["45-49", 6.9, -3.9, 19.0], ["50-54", 14.0, -0.5, 30.6], ["55-59", 22.1, 5.3, 41.7]], "laterShare": 47, "timingN": 306, "breakEvenAge": 51, "breakEvenNational": 54, "breakEvenPrivate": 57, "breakEvenDiscNoTuition": 57}, "tuition": {"national": 1364, "private": 2209}, "lfs": {"years": [2021, 2025], "nMA": 9578, "nBA": 76515, "fields": [{"name": "경영·행정·법", "pct": 40.1, "ci": [37.3, 43.0], "n": 4246}, {"name": "사회과학", "pct": 16.6, "ci": [12.9, 20.4], "n": 1690}, {"name": "인문", "pct": 2.6, "ci": [-1.1, 6.4], "n": 1767}], "humAll": {"pct": -15.5, "ci": [-17.7, -13.2], "n": 3605}, "hum3034": {"pct": -9.4, "ci": [-16.9, -1.4]}, "clergyShare": 51.0, "clergyShareBA": 4.1, "all": 13.0, "be": {"경영·행정·법": [37, 38], "사회과학": [42, 42], "인문": [60, null]}, "beWageOnly": {"경영·행정·법": [38, 39], "사회과학": [44, 45], "인문": [null, null]}, "empGap": {"경영·행정·법": 4.8, "사회과학": 7.2, "인문": 1.0}}},
    notes: {
      title: "데이터리터러시의이해 기말발표 시작하겠습니다.",
      agenda: "목차는 다음과 같습니다. 백그라운드, 인사이트, 솔루션, 그리고 마지막 결론으로 이루어져 있습니다.",
      cover: "요즘 인문계열의 취업률이 상당히 안 좋습니다. 여러분 중에도 대학원 진학을 한 번이라도 고민해 보신 분이 있으실 겁니다. 4년제 졸업자 취업률은 1년 사이 1.8%p 하락했고, / 인문계열은 12명 중 1명이 바로 진학합니다. 이번 발표에서는 대학원이 정말 이득인지 살펴보겠습니다.",
      hook: "한 리서치 회사의 채용공고를 보겠습니다. 경력 2년을 요구하는데 / 석사 2년은 경력 1년으로만 인정했습니다.",
      myth: "반면 통계상 석사는 한 달에 180만 원 더 법니다. / 그래서 직접 따져 보았습니다. 노동패널을 보니 석사의 절반 가까이는 학부 졸업 후 4년이 지나 학위를 취득했습니다. 경력이 섞인 평균입니다.",
      wage: "진로는 A/B 테스트를 할 수 없습니다. 그래서 청년 2천여 명을 12년간 추적해, 조건이 같은 사람끼리 A 바로 취업과 B 석사 진학을 비교했습니다. 진학자는 학점과 대학이 더 우수했으나 월급은 높지 않았습니다. / 다만 인과를 입증한 것은 아닙니다.",
      time: "대신 시간이 소요됩니다. 석사 진학자가 취업률을 따라잡는 데 7~8년이 걸렸고 / 졸업 후 10년 동안 덜 번 금액이 약 5,900만 원입니다. 매달 50만 원씩 10년이며 등록금은 별도입니다.",
      who: "전국 자료를 보면 경영·행정·법 석사는 40% 더 벌었으나 인문 석사는 오히려 적었습니다. / 이유를 살펴보니 인문 석사 둘 중 한 명이 목사·신부 같은 종교 관련 종사자였습니다. 이들을 제외하면 3%로, 차이가 거의 없습니다.",
      pain: "석사가 지름길이 아닌 곳도 있었습니다. / 석사를 우대하면서도 인턴 6개월을 요구했고 / 석사 취득 후 실무 2년을 더 요구하기도 했습니다.",
      postings: "석사가 필요한지는 하는 일에 따라 달랐습니다. 소비자 조사 신입은 학사로 충분했고 / 정책 연구는 경제·경영 석사가 요건이었습니다.",
      breakeven: "다음은 본전을 찾는 나이입니다. 등록금까지 넣으면 경영·행정·법은 30대 후반, / 사회과학은 40대 초반, / 그리고 인문은… 은퇴할 때가 되어서야 찾습니다. / 취업률 차이까지 반영한, 석사에 유리한 계산입니다.",
      apply: "그래서 권합니다. 관심 공고에서 하고 싶은 업무에 밑줄을 그어 보십시오. / 그 업무가 석사를 요구하면 대학원, 아니라면 먼저 취업입니다.",
      closing: "경제적으로 보면 석사의 가치는 전공마다 다릅니다. / 따라서 학위보다 하고 싶은 일이 먼저입니다.",
      outro: "이상으로 발표를 마치겠습니다. 경청해 주셔서 감사합니다.",
      // 부록(질의응답용)
      factors: "출신 대학과 집안 배경까지 맞추면 월급을 가른 것은 성별·대학·전공이었고 대학원은 아니었습니다.",
    },
  };
})();
