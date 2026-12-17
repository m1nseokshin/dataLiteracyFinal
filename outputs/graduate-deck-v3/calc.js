/* 대학원 본전 계산기.
   계산식은 scripts/lfs_analysis.py의 본전 나이와 같다(석사에 가장 유리하게 잡은 값).
   - 졸업 10년 차까지 덜 번 돈(청년패널)과 등록금을 빚으로 두고,
   - 그 뒤 나이마다 (노동패널 학사 연소득 × 석사의 추가 소득 비율)을 갚아 나가,
   - 처음으로 빚이 0 이하가 되는 나이가 본전이다. 60세까지 못 갚으면 null.
   추가 소득 비율 = (1 + 임금 차이) × (석사 취업률 / 학사 취업률) − 1, 나이대별 값은 지역별고용조사(종교인 제외, 가중).
   화면과 계산을 분리해 두었다: compute()는 숫자만, mount()는 화면만 그린다. */
(() => {
  const BANDS = [[25, 29], [30, 34], [35, 39], [40, 44], [45, 49], [50, 54], [55, 59]];
  const FIELDS = ["경영·행정·법", "사회과학", "인문", "예술·디자인"];
  const RETIRE = 60;
  const bandKey = (a) => { const b = BANDS.find(([lo, hi]) => lo <= Math.min(a, 59) && Math.min(a, 59) <= hi); return b ? `${b[0]}-${b[1]}` : null; };

  // field: 전공, tuition: 2년 등록금(만 원). 25세에 졸업해 35세부터 갚는다고 본다(분석과 같은 가정).
  // 졸업 나이를 바꿔 보는 입력은 두지 않았다: 나이대별 추정값이 들쭉날쭉해 결과가 나이에 따라 뒤죽박죽이 된다.
  function compute(C, {field, tuition, gradAge = 25}) {
    const start = gradAge + 10;
    const debt = C.gap[field] + tuition;
    let cum = -debt, hit = null;
    const path = [{age: start - 1, cum}];
    for (let a = start; a <= RETIRE; a++) {
      const k = bandKey(a), p = C.prem[field][k] / 100, e = C.emp[field][k];
      const raise = Math.max((1 + p) * (e.ba + e.pct / 100) / e.ba - 1, -1);
      const annual = a >= 60 ? C.annual["60-64"] : C.annual[k];
      cum += annual * raise;
      path.push({age: a, cum});
      if (hit == null && cum >= 0) hit = a;
    }
    return {age: hit, debt, gap: C.gap[field], tuition, start, path, last: cum};
  }

  const won = (n) => Math.round(n).toLocaleString("ko-KR");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));

  function chart(r) {
    const W = 760, H = 210, x0 = 16, x1 = W - 16, ages = r.path.map((p) => p.age);
    const lo = Math.min(...r.path.map((p) => p.cum)), hi = Math.max(0, ...r.path.map((p) => p.cum));
    const pad = (hi - lo) * .12 || 100;
    const x = (a) => x0 + (a - ages[0]) / (ages.at(-1) - ages[0]) * (x1 - x0);
    const y = (v) => 30 + (hi + pad - v) / (hi + pad - (lo - pad)) * (H - 30 - 40);
    const pts = r.path.map((p) => `${x(p.age).toFixed(1)},${y(p.cum).toFixed(1)}`).join(" ");
    const hitP = r.age != null ? r.path.find((p) => p.age === r.age) : null;
    const end = r.path.at(-1);
    const early = hitP && hitP.age - ages[0] < 8; // 본전이 일찍 오면 0원 이름표를 오른쪽 아래로 옮겨 겹치지 않게 한다
    return `<svg viewBox="0 0 ${W} ${H}" class="c-svg" role="img" aria-label="나이별 누적 손익 그래프">
      <line x1="${x0}" x2="${x1}" y1="${y(0)}" y2="${y(0)}" class="c-zero"/>
      ${early ? `<text x="${x1}" y="${y(0) + 26}" text-anchor="end" class="c-t">본전(0원)</text>` : `<text x="${x0}" y="${y(0) - 10}" class="c-t">본전(0원)</text>`}
      <polyline points="${pts}" pathLength="1" class="c-line"/>
      <text x="${x0}" y="${H - 4}" class="c-t">${r.start - 1}세 −${won(r.debt)}만 원</text>
      ${hitP ? `<circle cx="${x(hitP.age)}" cy="${y(0)}" r="9" class="c-dot"/><text x="${x(hitP.age) - 16}" y="${y(0) - 14}" text-anchor="end" class="c-hit">${hitP.age}세</text>`
             : `<circle cx="${x(end.age)}" cy="${y(end.cum)}" r="9" class="c-dot"/><text x="${x(end.age) - 14}" y="${y(end.cum) - 16}" text-anchor="end" class="c-hit">${end.age}세에도 −${won(-end.cum)}만 원</text>`}
      <text x="${x1}" y="${H - 4}" text-anchor="end" class="c-t">${RETIRE}세 은퇴</text></svg>`;
  }

  // root 안에 계산기를 그린다. opts.panel = content.js의 panel. 반환값의 set()으로 선택을 바꾼다(발표 중 장면이 쓴다).
  function mount(root, panel, init = {}) {
    const C = panel.calc;
    const st = {field: init.field || "인문", tier: init.tier || "national"};
    const tiersOf = (f) => C.tiers[f] || C.tiers.default; // 전공마다 고를 수 있는 등록금([키, 이름, 만 원])
    root.innerHTML = `
      <div class="c-in">
        <div class="c-row"><span class="c-lab">전공</span><div class="c-seg" data-k="field">${FIELDS.map((f) => `<button type="button" data-v="${esc(f)}">${esc(f)}</button>`).join("")}</div></div>
        <div class="c-row"><span class="c-lab">대학원 등록금</span><div class="c-seg" data-k="tier"></div></div>
      </div>
      <div class="c-out"><p class="c-k">본전을 찾는 나이</p><p class="c-big"></p><p class="c-sub"></p><p class="c-flag"></p><div class="c-chart"></div></div>`;
    const $ = (s) => root.querySelector(s);
    function render() {
      const tiers = tiersOf(st.field);
      if (!tiers.some(([k]) => k === st.tier)) st.tier = tiers[0][0]; // 사립 등록금 자료가 없는 전공이면 국립으로
      $('.c-seg[data-k="tier"]').innerHTML = tiers.map(([k, name, w]) => `<button type="button" data-v="${k}">${esc(name)} <small>${won(w)}만 원</small></button>`).join("");
      const r = compute(C, {field: st.field, tuition: tiers.find(([k]) => k === st.tier)[2]});
      root.querySelectorAll(".c-seg").forEach((g) => g.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === st[g.dataset.k])));
      $(".c-big").innerHTML = r.age != null ? `${r.age}<small>세</small>` : `<span class="never">${RETIRE}세까지 못 찾음</span>`;
      $(".c-big").classList.toggle("is-never", r.age == null);
      $(".c-sub").textContent = `졸업 후 10년 덜 번 돈 ${won(r.gap)}만 원 + 등록금 ${won(r.tuition)}만 원 = ${won(r.debt)}만 원`;
      $(".c-flag").textContent = (C.substitute || []).includes(st.field) ? "※ 예술·디자인은 자료가 없어 덜 번 돈은 사회계열 값, 학사 소득은 문과 값을 썼습니다." : "";
      $(".c-chart").innerHTML = chart(r);
      root.classList.remove("flash"); void root.offsetWidth; root.classList.add("flash"); // 그래프가 다시 그려지는 효과
      return r;
    }
    root.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      const k = b.parentElement.dataset.k; if (k) st[k] = b.dataset.v;
      render();
    });
    render();
    return {state: st, render, set(next) { Object.assign(st, next); return render(); }};
  }

  window.BreakevenCalc = {compute, mount, chart, FIELDS, RETIRE};
})();
