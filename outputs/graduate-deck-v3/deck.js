/* 장면 영상 덱. 레이어 두 장(A/B)을 번갈아 쓰며 장면을 바꾸고, 그 위에 비트별 문장을 얹는다. */
(() => {
  const $ = (s) => document.querySelector(s);
  const pad = (n) => String(n).padStart(2, "0");
  const fmt = (sec) => Math.floor(sec / 60) + ":" + pad(Math.floor(sec % 60));
  const content = window.graduateDeckContent;
  const scenes = window.graduateDeckScenes;
  const TALK = content.talk;
  const MAIN = scenes.filter((s) => !s.backup).length; // 발표 장표 수(부록 제외)
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));

  // ---------- 소리: 전환마다 짧게 합성한 효과음 ----------
  const sound = (() => {
    let ac = null, master = null, noise = null, muted = false;
    function init() {
      if (ac) { if (ac.state === "suspended") ac.resume(); return; }
      try { ac = new AudioContext(); } catch { return; }
      master = ac.createGain(); master.gain.value = muted ? 0 : .7; master.connect(ac.destination);
      noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    function env(g, t, a, peak, r) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + r); }
    function hiss({dur = 1, f0 = 400, f1 = 1600, q = .8, gain = .3, type = "bandpass", at = 0}) {
      if (!ac) return; const t = ac.currentTime + at;
      const src = ac.createBufferSource(); src.buffer = noise; src.loop = true;
      const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q;
      f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const g = ac.createGain(); env(g, t, dur * .45, gain, dur * .6);
      src.connect(f).connect(g).connect(master); src.start(t); src.stop(t + dur * 1.2);
    }
    function tone({freq = 60, to = freq, dur = .6, gain = .4, type = "sine", at = 0, a = .005}) {
      if (!ac) return; const t = ac.currentTime + at;
      const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
      const g = ac.createGain(); env(g, t, a, gain, dur);
      o.connect(g).connect(master); o.start(t); o.stop(t + dur + .1);
    }
    const play = {
      fade: () => hiss({dur: 1.3, f0: 300, f1: 900, gain: .14}),
      portal: () => { hiss({dur: 1.5, f0: 160, f1: 1800, q: .9, gain: .3}); tone({freq: 55, to: 80, dur: 1.4, gain: .25, a: .6}); },
      slam: () => { hiss({dur: .25, f0: 300, f1: 2000, gain: .2}); tone({freq: 110, to: 38, dur: .7, gain: .7, at: .24}); hiss({dur: .5, f0: 900, f1: 200, type: "lowpass", gain: .35, at: .25}); },
      tear: () => { for (let i = 0; i < 9; i++) hiss({dur: .09, f0: 1600 + i * 120, f1: 2600, q: .5, gain: .22 + Math.random() * .12, at: i * .065}); },
      wipe: () => hiss({dur: .9, f0: 700, f1: 3200, q: .6, gain: .2}),
      fold: () => { for (let i = 0; i < 6; i++) hiss({dur: .12, f0: 2400, f1: 1200, type: "highpass", gain: .12, at: i * .12 + Math.random() * .05}); hiss({dur: .3, f0: 500, f1: 200, gain: .25, at: .85}); },
      daybreak: () => [262, 330, 392, 523].forEach((f, i) => tone({freq: f, dur: 2.4, gain: .07, a: 1, at: i * .12})),
      back: () => hiss({dur: .4, f0: 1200, f1: 400, gain: .12}),
      beat: () => hiss({dur: .12, f0: 3000, f1: 4000, type: "highpass", gain: .05}),
      key: () => tone({freq: 1800 + Math.random() * 400, dur: .03, gain: .05, type: "square"}),
    };
    return {
      init, play: (k) => { if (!muted && play[k]) play[k](); },
      toggle() { muted = !muted; if (master) master.gain.value = muted ? 0 : .7; return muted; },
    };
  })();

  // ---------- 배경: 장면 영상, 대신 보여 줄 색 화면, 기본 템플릿 ----------
  const videos = {}; // key -> <video> 또는 null(파일 없음)
  // 영상은 통째로 받아 메모리에 둔다. 발표 중에 끊기지 않고, 범위 요청을 못 하는 서버에서도 원하는 초로 옮길 수 있다.
  // 다 받을 때까지 기다리면 첫 화면이 30초쯤 까맣게 남으므로, 첫 장면에 필요한 것만 기다리고 나머지는 장면 순서대로 뒤에서 받는다.
  const mediaJobs = {};
  function loadOne(k) {
    return mediaJobs[k] ||= (async () => {
      videos[k] = null;
      try {
        let r = null;
        for (let t = 0; t < 3 && !(r && r.ok); t++) { // 한 번 실패해도 장면이 빠지지 않게 두 번 더 받는다
          try { r = await fetch(`media/${k}.mp4`, {cache: "no-store"}); } catch { r = null; }
          if (r && r.status === 404) return;
          if (!(r && r.ok)) await new Promise((res) => setTimeout(res, 600));
        }
        if (!(r && r.ok)) return;
        const url = URL.createObjectURL(await r.blob());
        const v = document.createElement("video");
        Object.assign(v, {src: url, muted: true, playsInline: true, preload: "auto"});
        v.setAttribute("muted", ""); v.setAttribute("playsinline", "");
        await new Promise((res) => { v.addEventListener("loadeddata", res, {once: true}); v.addEventListener("error", res, {once: true}); setTimeout(res, 8000); });
        if (!v.error) { videos[k] = v; mediaArrived(k); }
      } catch { /* 파일이 없으면 색 화면으로 대신한다 */ }
    })();
  }
  function loadMedia(first = []) {
    const queue = [...first, ...scenes.flatMap((s) => [s.video, s.alt])].filter(Boolean);
    let i = 0;
    return Promise.all([0, 1].map(async () => { while (i < queue.length) await loadOne(queue[i++]); }));
  }
  // 영상이 오기 전에 그 장면에 들어와 색 화면이 떠 있으면, 도착하는 대로 영상으로 바꾼다
  function mediaArrived(k) {
    const sc = scenes[cur];
    if (!sc || sc.template || (sc.video !== k && sc.alt !== k) || !front.querySelector(".ph")) return;
    const el = background(sc);
    if (el.tagName !== "VIDEO") return;
    front.replaceChildren(el); syncVideo(sc, true);
  }
  function placeholder(sc) {
    const d = document.createElement("div");
    d.className = "ph";
    const [a, b] = sc.palette || ["#333", "#111"];
    d.style.background = `radial-gradient(120% 120% at 70% 60%, ${a}, ${b})`;
    d.innerHTML = `<b>장면 영상 준비 중 · ${esc(sc.video)}</b>`;
    return d;
  }
  // 표지, 목차, 인사말은 같은 팝업북을 공유한다. 자료 소개는 기존 서식을 유지한다.
  function storyPage(sc) {
    const el = document.createElement("div"), m = sc.meta;
    const agenda = sc.id === "agenda", end = sc.id === "outro";
    el.className = "sys story story-" + sc.id;
    const pointer = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M5 4l15 7-6 2 4 6-3 2-4-6-4 5z"/></svg>';
    const arrow = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 12h19m-8-8 8 8-8 8"/></svg>';
    const hint = "제목이나 건물을 눌러 길을 선택해 보세요";
    const copy = agenda
      ? `<h1>${esc(m.heading)}</h1><ol>${sc.agenda.map(([en,kr],i)=>`<li style="--i:${i}"><button type="button"><small>${pad(i+1)}</small><strong>${esc(en)}</strong>${arrow}<span>${esc(kr)}</span></button></li>`).join("")}</ol>`
      : `<p class="story-lead">${esc(m.subtitle)}</p>` + (end
        ? `<h1>${esc(m.title[0])}</h1><div class="story-hint"><button type="button">목차로 돌아가기</button></div>`
        : `<h1><button type="button" aria-pressed="false">${esc(m.title[0])}</button><button type="button" aria-pressed="false"><em>vs</em>${esc(m.title[1].replace(/^vs /,""))}</button></h1><p class="story-hint">${pointer}<span aria-live="polite">${hint}</span></p>`);
    el.innerHTML = `<div class="story-main">
      <div class="book" aria-hidden="true"><img src="media/book-${end?4:0}.webp" alt=""></div>
      <div class="story-copy">${copy}</div></div>
      <footer class="s-foot"><span>${esc(m.author)}</span><span>${esc(m.course)}</span></footer>`;
    const book = el.querySelector(".book"), buttons = [...el.querySelectorAll("button")];
    const view = window.PopupBook?.mount(book,end?4:0);
    if (sc.id === "title") {
      const plain=document.createElement("div");
      plain.className="plain-title";
      plain.innerHTML=`<h1>${esc(m.title.join(" "))}</h1><p>${esc(m.subtitle)}</p><small>${esc(m.course)}　·　${esc(m.author)}</small>`;
      el.append(plain);
      const intro = window.TitleIntro?.mount(plain);
      let first=true;
      el._reveal=(open,instant)=>{
        instant ||= first;
        first=false;
        el.classList.toggle("flat",!open);
        if (!open) setTimeout(() => intro?.play(), instant ? 250 : 120);
        el.querySelector(".story-main").inert=!open;
        if (!open && choice) choose(choice);
        view?.reveal(open,instant);
        if(open && !instant) sound.play("portal");
      };
    }
    if (end && view && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      book.removeAttribute("aria-hidden");
      book.tabIndex = 0;
      book.setAttribute("role","button");
      book.setAttribute("aria-label","학사모 던지기");
      book.title = "학사모 던지기";
      book.onkeydown = e => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) view.toss();
      };
      book.onclick = e => { if (e.detail === 0) view.toss(); };
    }
    let choice = 0;
    function choose(dir) {
      choice = dir === choice ? 0 : dir;
      buttons.forEach((b,i)=>b.setAttribute("aria-pressed",choice===(i?1:-1)));
      el.querySelector(".story-hint span").textContent = !choice ? hint : choice < 0
        ? "바로 일하면 2년 동안 얼마나 벌 수 있을까요?" : "석사 과정에 쓴 비용은 언제 되찾을 수 있을까요?";
      view?.choose(choice);
    }
    function navigate(i) {
      sound.init();
      auto = false;
      stage.focus();
      go(i);
    }
    let previewIndex = 0, previewTimer;
    function preview(i) {
      if (buttons[i].classList.contains("preview")) return;
      if (previewIndex !== i) view?.chapter(i);
      previewIndex = i;
      buttons.forEach((b,j) => b.classList.toggle("preview",i===j));
      book.querySelector("img").src = `media/book-${i}.webp`;
    }
    if (agenda) {
      // 리모컨만 쓸 때도 대본의 목차 시간에 맞춰 한 번씩 보여 준다.
      preview(0);
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
        previewTimer = setInterval(() => {
          if (previewIndex === buttons.length-1 || !el.isConnected) return clearInterval(previewTimer);
          preview(previewIndex+1);
        }, TALK[sc.id]*1000/buttons.length);
        el._stopPreview = () => clearInterval(previewTimer);
      }
    }
    buttons.forEach((b,i)=>{
      if (agenda) {
        b.onpointermove = b.onfocus = () => { clearInterval(previewTimer); preview(i); };
        b.onclick = () => navigate(scenes.findIndex(s=>s.ch===i+1 && !s.backup));
      } else if (end) b.onclick = () => navigate(scenes.findIndex(s=>s.id==="agenda"));
      else b.onclick = () => { choose(i?1:-1); if (!b.matches(":focus-visible")) stage.focus(); };
    });
    // 책 위에서는 드래그로 회전하고 바깥에서는 쓸어 넘긴다.
    let drag = null, rotation = 0;
    book.onpointerdown = e => {
      if (e.button || !e.isPrimary) return;
      clearInterval(previewTimer);
      drag = {x:e.clientX, y:e.clientY, rotation};
      book.setPointerCapture(e.pointerId);
    };
    book.onpointermove = e => {
      const r = book.getBoundingClientRect();
      if (drag) {
        rotation = Math.max(-.57,Math.min(.57,drag.rotation + 2*(e.clientX-drag.x)/r.width));
        view?.turn(rotation, Math.max(-.18,Math.min(.22,(e.clientY-drag.y)/r.height)));
      } else if(e.pointerType==="mouse") view?.turn(rotation+((e.clientX-r.left)/r.width-.5)*.26,((e.clientY-r.top)/r.height-.5)*.15);
    };
    book.onpointerleave = () => { if(!drag) view?.turn(rotation,0); };
    book.onpointercancel = () => {drag=null; view?.turn(rotation,0);};
    book.onpointerup = e => {
      if (!drag || !e.isPrimary) return;
      const tap = Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<9;
      drag=null;
      view?.turn(rotation,0);
      if (!tap) return;
      const r = book.getBoundingClientRect();
      if (end) view?.toss();
      else if (!agenda) {
        const x=(e.clientX-r.left)/r.width, y=(e.clientY-r.top)/r.height;
        if (y<.1 || y>.85) return advance();
        choose(view?.pathAt(x,y) ?? (x<.5?-1:1));
      }
      else advance();
    };
    return el;
  }

  function sysPage(sc) {
    const d = document.createElement("div");
    const M = sc.meta || {};
    const meta = M.labelEn || M.labelKr ? `<header class="s-meta"><b>${esc(M.labelEn || "")}</b><span>${esc(M.labelKr || "")}</span></header>` : "";
    const rise = (t, delay) => `<span class="s-ln"><span style="animation-delay:${delay.toFixed(2)}s">${esc(t)}</span></span>`;
    if (sc.template === "title" || sc.template === "thanks") {
      d.className = "sys s-cover";
      d.innerHTML = meta + `<div class="s-stack">
          <p class="s-lead">${esc(M.subtitle || "")}</p>
          <h1 class="s-display">${M.title.map((w, i) => rise(w, .3 + i * .16)).join("")}</h1>
        </div>
        <footer class="s-foot"><span>${esc(M.author || "")}</span><span>${esc(M.course || "")}</span></footer>`;
    } else {
      d.className = "sys s-contents";
      // 큰 "Contents"가 먼저 올라오고, 그다음 목차 목록이 차례로 나온다
      d.innerHTML = `<h1 class="s-display s-ctitle">${rise(M.heading || "Contents", .2)}</h1><ol class="s-list">${sc.agenda.map(([en, kr], i) => `<li style="--i:${i}"><i class="s-rule"></i><span class="s-no">${pad(i + 1)}</span><span class="s-en">${rise(en, 1.05 + i * .1)}</span><span class="s-kr">${esc(kr)}</span></li>`).join("")}</ol>
        <footer class="s-foot"><span>${esc(M.author || "")}</span><span>${esc(M.course || "")}</span></footer>`;
    }
    return d;
  }
  // 본전 계산기 장표: 같은 계산기(calc.js)를 장표 안에 띄운다. 비트마다 b.calc의 선택으로 바뀌고, 청중 앞에서 직접 눌러 볼 수도 있다.
  function calcPage(sc) {
    const d = document.createElement("div");
    const M = sc.meta || {};
    d.className = "sys s-calc";
    d.innerHTML = `<header class="s-meta"><b>${esc(M.labelEn || "")}</b><span>${esc(M.labelKr || "")}</span></header>
      <h1 class="c-head">${esc(M.heading || "")}</h1><div class="c-body"></div>
      <p class="c-note">${esc(M.note || "")}</p>
      <footer class="s-foot"><span>${esc(M.author || "")}</span><span>${esc(M.url || M.course || "")}</span></footer>
      <div class="dm-cur" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 3l14 8-6 1.8 3.6 6-2.6 1.6-3.6-6L6 18z"/></svg></div>`;
    const body = d.querySelector(".c-body");
    // 처음엔 다른 전공이 선택돼 있다가, 시연 커서가 눌러서 바꾼다
    d._calc = window.BreakevenCalc.mount(body, content.panel, {field: "사회과학", tier: "national"});
    for (const t of ["pointerdown", "pointerup"]) body.addEventListener(t, (e) => e.stopPropagation()); // 눌러 볼 때 다음 장으로 넘어가지 않게
    return d;
  }
  // 서비스 설명 장표: 단계 세 개가 하나씩 나온다(비트의 show = 보이는 단계 수)
  function servicePage(sc) {
    const d = document.createElement("div"), M = sc.meta || {}, dm = M.demo, P = content.panel, BC = window.BreakevenCalc;
    d.className = "sys s-service";
    // 시연에 쓰는 숫자는 실제 계산기와 같은 모델에서 가져온다(전공·등록금 기준)
    const tier = (P.calc.tiers[dm.field] || P.calc.tiers.default).find(([k]) => k === dm.tier);
    const r = BC.compute(P.calc, {field: dm.field, tuition: tier[2]});
    const verdict = r.age ? `B 대학원은 <mark>${r.age}세</mark>에 본전` : `B 대학원은 <mark>60세에도</mark> 본전 전`;
    d.innerHTML = `<header class="s-meta"><b>${esc(M.labelEn || "")}</b><span>${esc(M.labelKr || "")}</span></header>
      <h1 class="c-head">${esc(M.heading || "")}</h1><p class="v-lead">${esc(M.lead || "")}</p>
      <div class="dm" aria-hidden="true">
        <div class="dm-bar"><i></i><i></i><i></i><span>${esc(M.labelKr || "")}</span></div>
        <div class="dm-body">
          <div class="dm-in">
            <div class="dm-f" data-k="major"><label>내 학부</label><div class="dm-box"><span></span><u></u></div><em>${esc(dm.field)} 계열로 인식</em></div>
            <div class="dm-f" data-k="school"><label>가려는 대학원</label><div class="dm-box"><span></span><u></u></div><em>${esc(tier[1])} · 등록금 2년 약 ${won(tier[2])}만 원</em></div>
            <div class="dm-f" data-k="job"><label>지원할 직무</label><div class="dm-box"><span></span><u></u></div><em>직무별 임금 차이는 확장 예정</em></div>
            <button class="dm-go" type="button" tabindex="-1">두 길 비교하기</button>
          </div>
          <div class="dm-out">
            <p class="dm-empty">조건을 넣으면 두 길의 비교가 여기에 나옵니다</p>
            <div class="dm-res">
              <div class="dm-ab"><span class="a">A 바로 취업</span><b>vs</b><span class="b">B 대학원 진학</span></div>
              <p class="v-cap">A를 0으로 두고 본 B의 누적 순이익(만 원)</p>
              <div class="dm-chart">${BC.chart(r)}</div>
              <p class="dm-verdict"><b>${verdict}</b><span>${r.age ? "그 전까지는 A 바로 취업이 이득입니다" : "계속 A 바로 취업이 이득입니다"}</span></p>
            </div>
          </div>
        </div>
        <div class="dm-cur"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3l14 8-6 1.8 3.6 6-2.6 1.6-3.6-6L6 18z"/></svg></div>
      </div>
      <p class="dm-note">시연 화면(제안) · 계산은 현재 버전(전공·등록금 기준)이며, 직무 입력은 다음 단계입니다</p>
      <footer class="s-foot"><span>${esc(M.author || "")}</span><span>${esc(M.url || M.course || "")}</span></footer>`;
    d._demo = makeDemo(d, dm);
    return d;
  }
  // 커서가 입력칸을 차례로 누르고 글자를 치다가 '비교하기'를 누르면 결과가 나오는 자동 시연
  function makeDemo(root, dm) {
    const q = (s) => root.querySelector(s), win = q(".dm"), cur = q(".dm-cur"), go = q(".dm-go");
    const keys = ["major", "school", "job"], field = (k) => q(`.dm-f[data-k=${k}]`);
    let timers = [];
    const clear = () => { timers.forEach(clearTimeout); timers = []; };
    const at = (ms, fn) => timers.push(setTimeout(() => { if (root.isConnected) fn(); }, ms));
    const to = (el, dx = .5, dy = .55, ms = 650) => {
      const w = win.getBoundingClientRect(), b = el.getBoundingClientRect(), s = w.width / win.offsetWidth || 1;
      cur.style.transitionDuration = ms + "ms";
      cur.style.transform = `translate(${(b.left - w.left + b.width * dx) / s}px, ${(b.top - w.top + b.height * dy) / s}px)`;
    };
    const tap = () => { cur.classList.remove("tap"); void cur.offsetWidth; cur.classList.add("tap"); };
    const fill = (k) => { const f = field(k); f.querySelector("span").textContent = dm[k]; f.classList.remove("focus"); f.classList.add("done"); };
    const empty = () => { keys.forEach((k) => { const f = field(k); f.querySelector("span").textContent = ""; f.classList.remove("focus", "done"); }); };
    const type = (k, ms) => {
      const f = field(k), box = f.querySelector(".dm-box"), s = f.querySelector("span"), text = dm[k];
      at(ms, () => { to(box, .3, .5); });
      at(ms + 720, () => { tap(); f.classList.add("focus"); });
      [...text].forEach((_, i) => at(ms + 950 + i * 85, () => { s.textContent = text.slice(0, i + 1); }));
      const end = ms + 950 + text.length * 85 + 250;
      at(end, () => { f.classList.remove("focus"); f.classList.add("done"); });
      return end + 150;
    };
    const showResult = () => { win.classList.add("has-res"); const c = q(".dm-chart"); c.classList.remove("flash"); void c.offsetWidth; c.classList.add("flash"); };
    const hideCursor = () => { cur.style.opacity = 0; };
    const parkCursor = () => { cur.style.transitionDuration = "0ms"; cur.style.opacity = 0; cur.style.transform = `translate(${win.offsetWidth * .86}px, ${win.offsetHeight * .86}px)`; };
    return {
      set(beat, instant) {
        clear();
        const filled = keys.every((k) => field(k).classList.contains("done"));
        if (beat === 0) {
          win.classList.remove("has-res", "busy"); go.classList.remove("press");
          if (instant) { keys.forEach(fill); hideCursor(); return; }
          empty(); parkCursor();
          at(80, () => { cur.style.opacity = 1; });
          let t = 250;
          keys.forEach((k) => { t = type(k, t); });
          at(t, () => to(go, .5, .5, 700));
        } else {
          if (instant) { keys.forEach(fill); hideCursor(); showResult(); win.classList.add("has-res"); return; }
          if (!filled) { keys.forEach(fill); parkCursor(); }
          cur.style.opacity = 1;
          at(0, () => to(go, .5, .5, 600));
          at(750, () => { tap(); go.classList.add("press"); });
          at(900, () => { go.classList.remove("press"); showResult(); });
          at(1700, () => { cur.style.opacity = 0; });
        }
      },
    };
  }
  function template(kind, sc) {
    if (["title","agenda","outro"].includes(sc.id)) return storyPage(sc);
    if (kind === "service") return servicePage(sc);
    if (kind === "calc") return calcPage(sc);
    if (kind === "title" || kind === "agenda" || kind === "thanks") return sysPage(sc);
    const d = document.createElement("div");
    d.className = "tpl" + (kind === "outro" ? " center" : "");
    if (kind === "intro") {
      d.innerHTML = `<h1><span class="t">문과 취업, 정말 어려울까?</span></h1><div class="s">진로 선택에 대한 고찰</div>
        <ul><li>서론</li><li>취업 현황</li><li>대학원 진학 비교</li><li>결론</li></ul>
        <svg class="chart" viewBox="0 0 400 240"><text x="200" y="16" text-anchor="middle" font-size="13" fill="#444">취업률 추이</text>
        ${[0, 1, 2, 3, 4].map((i) => `<line x1="40" x2="390" y1="${200 - i * 40}" y2="${200 - i * 40}" stroke="#ddd"/><text x="32" y="${204 - i * 40}" font-size="10" text-anchor="end" fill="#777">${i * 25}</text>`).join("")}
        <polyline points="40,150 127,140 215,128 302,118 390,104" fill="none" stroke="#4472c4" stroke-width="2.5"/>
        <polyline points="40,170 127,150 215,140 302,120 390,96" fill="none" stroke="#ed7d31" stroke-width="2.5"/>
        <text x="200" y="232" font-size="10" text-anchor="middle" fill="#777">— 계열1   — 계열2</text></svg>
        <div class="bar"></div><div class="pg">1</div>`;
    } else {
      d.innerHTML = `<h1>질문 있으신가요?</h1><div class="ask"><span class="t"></span></div><div class="bar"></div><div class="pg">${MAIN}</div>`;
    }
    return d;
  }
  function background(sc) {
    if (sc.template) return template(sc.template, sc);
    const v = videos[sc.video] || (sc.alt && videos[sc.alt]);
    if (v) {
      // fit: 영상을 줄여 오른쪽에 두고 가장자리를 배경색으로 흐리게 녹인다(가운데 사물이 글자 자리를 가릴 때)
      const f = sc.fit;
      v.style.transform = (f ? (f.shift ? `translateX(${f.shift}%)` : `scale(${f.scale})`) : "") + (sc.flip ? " scaleX(-1)" : "");
      v.style.transformOrigin = f ? "100% 50%" : "";
      const m = !f ? "" : f.shift ? "linear-gradient(to right, transparent 0%, #000 14%)" : "linear-gradient(to right, transparent 0%, #000 16%), linear-gradient(to bottom, transparent 0%, #000 12%, #000 88%, transparent 100%)";
      v.style.webkitMaskImage = v.style.maskImage = m;
      v.style.webkitMaskComposite = f && !f.shift ? "source-in" : ""; v.style.maskComposite = f && !f.shift ? "intersect" : "";
    }
    return v || placeholder(sc);
  }

  // ---------- 전환 ----------
  const stage = $("#stage");
  let front = $("#layerA"), backL = $("#layerB");
  const ease = "cubic-bezier(.65,0,.25,1)";
  function jag(x, n = 14, amp = 3.2, seed = 3) {
    // 찢긴 종이 가장자리: x(%)를 중심으로 들쭉날쭉한 세로선
    const pts = [];
    for (let i = 0; i <= n; i++) { const y = (i / n) * 100; const j = Math.sin(i * 12.9898 + seed) * 43758.5453; pts.push(`${(x + (j - Math.floor(j) - .5) * amp * 2 + (y - 50) * .18).toFixed(2)}% ${y}%`); }
    return `polygon(-20% 0%, ${pts.join(", ")}, -20% 100%)`;
  }
  const TRANS = {
    none: {dur: 0},
    fade: {dur: 1300, inK: [{opacity: 0}, {opacity: 1}], outK: [{transform: "scale(1)"}, {transform: "scale(1.04)"}]},
    lift: {dur: 900, easing: "cubic-bezier(.2,.8,.2,1)", inK: [{transform: "translateY(7%)", opacity: 0}, {transform: "translateY(0)", opacity: 1}], outK: [{transform: "scale(1)", opacity: 1}, {transform: "scale(.96)", opacity: 0}]},
    portal: {dur: 1600, inK: [{clipPath: "circle(0% at 50% 52%)", transform: "scale(1.25)"}, {clipPath: "circle(80% at 50% 52%)", transform: "scale(1)"}], outK: [{transform: "scale(1)", filter: "blur(0px)"}, {transform: "scale(1.35)", filter: "blur(10px)"}]},
    slam: {dur: 900, easing: "cubic-bezier(.55,0,.75,.2)", inK: [{transform: "translateY(-104%)"}, {transform: "translateY(0)", offset: .6}, {transform: "translateY(-1.2%)", offset: .75}, {transform: "translateY(0)"}], outK: [{filter: "brightness(1)"}, {filter: "brightness(1)", offset: .55}, {filter: "brightness(.35)", transform: "scale(.97)"}], shake: true},
    tear: {dur: 1300, inK: Array.from({length: 11}, (_, i) => ({clipPath: jag(-10 + i * 13)})), outK: [{transform: "translateX(0) rotate(0)"}, {transform: "translateX(-4%) rotate(-.6deg)"}]},
    wipe: {dur: 1100, inK: [{clipPath: "inset(0 0 0 100%)"}, {clipPath: "inset(0 0 0 0)"}], outK: [{transform: "translateX(0)"}, {transform: "translateX(-12%)"}]},
    fold: {dur: 1400, inK: [{transform: "rotateY(-80deg)", transformOrigin: "100% 50%", opacity: .3}, {transform: "rotateY(0)", transformOrigin: "100% 50%", opacity: 1}], outK: [{transform: "rotateY(0)", transformOrigin: "0% 50%", filter: "brightness(1)"}, {transform: "rotateY(30deg) translateX(-15%)", transformOrigin: "0% 50%", filter: "brightness(.4)"}]},
    daybreak: {dur: 2000, inK: [{opacity: 0, filter: "brightness(2.6) saturate(.4)"}, {opacity: 1, filter: "brightness(1) saturate(1)"}], outK: [{filter: "brightness(1)"}, {filter: "brightness(2.4)"}]},
    back: {dur: 550, inK: [{opacity: 0}, {opacity: 1}]},
  };
  let running = [];
  function swap(sc, kind) {
    running.forEach((a) => a.finish()); running = [];
    front.firstElementChild?._stopPreview?.();
    window.PopupBook?.stop();
    const el = background(sc);
    backL.replaceChildren(el);
    backL.style.background = sc.fit ? sc.fit.bg : "#000";
    if (el.tagName === "VIDEO") { el.currentTime = 0; el.play().catch(() => {}); }
    const inL = backL, outL = front;
    inL.inert = false; outL.inert = true;
    inL.style.zIndex = 2; outL.style.zIndex = 1;
    front = inL; backL = outL;
    const still = (el.matches(".story") || outL.querySelector(".story")) && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sameBook = el.matches(".story") && outL.querySelector(".story");
    const t = still || sameBook ? TRANS.none : TRANS[kind] || TRANS.fade;
    sound.play(kind === "back" ? "back" : kind);
    const opts = {duration: t.dur, easing: t.easing || ease, fill: "none"};
    if (t.inK) running.push(inL.animate(t.inK, opts));
    if (t.outK) running.push(outL.animate(t.outK, opts));
    if (t.shake) running.push(stage.animate([{transform: "none"}, {transform: "translate(0,0)", offset: .58}, {transform: "translate(-.5%, .7%)", offset: .64}, {transform: "translate(.4%, -.4%)", offset: .72}, {transform: "translate(-.2%, .2%)", offset: .82}, {transform: "none"}], {duration: t.dur}));
    const done = () => { if (outL !== front) { const old = outL.firstChild; if (old && old.tagName === "VIDEO") old.pause(); outL.replaceChildren(); } };
    if (t.dur) setTimeout(done, t.dur + 30); else done();
    return t.dur;
  }

  // ---------- 문장 ----------
  const textEl = $("#text"), scrim = $("#scrim");
  function lineHTML(line) {
    return esc(line).replace(/\[\[(.+?)\]\]/g, (_, w) => `<span class="sel">${w}</span>`);
  }
  const won = (n) => Math.round(n).toLocaleString("ko-KR");
  const VIZ = {
    myth: () => `<div class="stat"><span><small>학사</small>314.6만 원</span><span class="arrow">→</span><span><small>석사</small>496.2만 원</span></div>`,
    // 앞 값 → 뒤 값 두 숫자 (myth와 같은 모양). 비트에 from: [이름, 값], to: [이름, 값]
    stat: (sc, bt) => `<div class="stat"><span><small>${esc(bt.from[0])}</small>${esc(bt.from[1])}</span><span class="arrow">→</span><span><small>${esc(bt.to[0])}</small>${esc(bt.to[1])}</span></div>`,
    // n명 중 hi명만 색을 칠한 점 그림. 비트에 dots: [n, hi, 아래 글]
    dots: (sc, bt) => {
      const [n, hi, cap] = bt.dots, step = 62;
      return `<svg viewBox="0 0 ${n * step} 120" style="width:calc(var(--u)*${Math.min(44, n * 3.4)})">
        ${Array.from({length: n}, (_, i) => `<circle class="pop" style="--i:${i}" cx="${i * step + 28}" cy="36" r="26" fill="${i < hi ? "#ff8a5b" : "currentColor"}" fill-opacity="${i < hi ? 1 : .32}"/>`).join("")}
        <text x="0" y="108" font-size="30" font-weight="700" fill="currentColor" fill-opacity=".9">${esc(cap)}</text></svg>`;
    },
    // 두 집단을 짝지어 비교하는 가로 막대. 비트에 rows: [[이름, A값, B값]], legend: [A이름, B이름], unit, max
    pairs: (sc, bt) => {
      const rows = bt.rows, [la, lb] = bt.legend, unit = bt.unit || "%", max = bt.max || Math.max(...rows.flat().filter((v) => typeof v === "number"));
      const x0 = 270, W = 440, f = (v) => Math.max(3, v / max * W), rh = bt.chartTitle ? 82 : 92, top = bt.chartTitle ? 84 : 44;
      const num = (v) => (Number.isInteger(v) ? v : v.toFixed(1)) + unit;
      const body = rows.map(([lab, a, b], i) => {
        const y = top + i * rh;
        return `<text x="0" y="${y + 30}" font-size="26" fill="currentColor">${esc(lab)}</text>
          <rect class="grow" x="${x0}" y="${y}" width="${f(a)}" height="26" fill="currentColor" fill-opacity=".55"/><text x="${x0 + f(a) + 12}" y="${y + 21}" font-size="25" font-weight="700" fill="currentColor" fill-opacity=".85">${num(a)}</text>
          <rect class="grow" style="transition-delay:1.1s" x="${x0}" y="${y + 34}" width="${f(b)}" height="26" fill="#ff8a5b"/><text x="${x0 + f(b) + 12}" y="${y + 55}" font-size="25" font-weight="700" fill="#ff8a5b">${num(b)}</text>`;
      }).join("");
      return `<svg viewBox="0 0 800 ${top + rows.length * rh}" style="width:calc(var(--u)*42)">
        ${bt.chartTitle ? `<text x="0" y="24" font-size="27" font-weight="700" fill="currentColor">${esc(bt.chartTitle)}</text>` : ""}
        <rect x="${x0}" y="${bt.chartTitle ? 50 : 6}" width="22" height="14" fill="currentColor" fill-opacity=".55"/><text x="${x0 + 32}" y="${bt.chartTitle ? 64 : 20}" font-size="21" fill="currentColor" fill-opacity=".8">${esc(la)}</text>
        <rect x="${x0 + 190}" y="${bt.chartTitle ? 50 : 6}" width="22" height="14" fill="#ff8a5b"/><text x="${x0 + 222}" y="${bt.chartTitle ? 64 : 20}" font-size="21" fill="#ff8a5b">${esc(lb)}</text>
        <line x1="${x0}" x2="${x0}" y1="${top - 8}" y2="${top + rows.length * rh - 22}" stroke="currentColor" stroke-opacity=".5"/>${body}</svg>`;
    },
    // 졸업 후 연차별로 쌓이는 덜 번 돈(청년패널). panel.gap.cum
    cum: () => {
      const C = content.panel.gap.cum, mx = Math.ceil(Math.max(...C) / 1000) * 1000, x = (i) => 60 + i / (C.length - 1) * 640, y = (v) => 215 - v / mx * 190;
      const pts = [[0, 0], ...C.map((v, i) => [i + 1, v])].map(([yr, v]) => `${(60 + yr / C.length * 640).toFixed(1)},${y(v).toFixed(1)}`);
      const last = C.at(-1), lx = 60 + 640;
      return `<svg viewBox="0 0 820 270" style="width:calc(var(--u)*44)">
        ${[0, 2000, 4000, 6000].filter((v) => v <= mx).map((v) => `<line x1="60" x2="700" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" stroke-opacity="${v ? .16 : .5}" ${v ? 'stroke-dasharray="3 6"' : ""}/><text x="50" y="${y(v) + 5}" font-size="15" text-anchor="end" fill="currentColor" fill-opacity=".65">${v ? won(v) : 0}</text>`).join("")}
        <polyline class="draw" points="${pts.join(" ")}" fill="none" stroke="#ff8a5b" stroke-width="4" stroke-linejoin="round"/>
        <circle cx="${lx}" cy="${y(last)}" r="8" fill="#ff8a5b"/>
        <text x="${lx + 14}" y="${y(last) + 6}" font-size="27" font-weight="700" fill="#ff8a5b">${won(last)}만 원</text>
        ${[1, 5, 10].map((yr) => `<text x="${60 + yr / C.length * 640}" y="248" font-size="16" text-anchor="middle" fill="currentColor" fill-opacity=".7">${yr}년 차</text>`).join("")}
        <text x="60" y="14" font-size="16" fill="currentColor" fill-opacity=".65">누적으로 덜 번 돈(만 원)</text></svg>`;
    },
    wage: () => {
      const P = content.panel.wage, x = (v) => 40 + (v + 20) / 85 * 800;
      const pc = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v) + "%";
      return `<svg viewBox="0 0 880 200" style="width:calc(var(--u)*36)">
        <line x1="${x(0)}" x2="${x(0)}" y1="10" y2="190" stroke="currentColor" stroke-opacity=".5" stroke-dasharray="4 5"/>
        <text x="${x(0)}" y="8" font-size="22" text-anchor="middle" fill="currentColor" fill-opacity=".7">0</text>
        <text x="${x(0) + 12}" y="36" font-size="27" fill="currentColor" fill-opacity=".8">교육부 평균(2024, 전 계열)</text>
        <rect class="grow" x="${x(0)}" y="52" width="${x(P.moe) - x(0)}" height="26" fill="currentColor" fill-opacity=".45"/>
        <text x="${x(P.moe) + 12}" y="72" font-size="30" font-weight="700" fill="currentColor" fill-opacity=".8">${pc(P.moe)}</text>
        <text x="${x(0) + 12}" y="120" font-size="27" fill="currentColor" fill-opacity=".8">같은 조건(청년패널, 문과 석사)</text>
        <line x1="${x(P.ci[0])}" x2="${x(P.ci[1])}" y1="152" y2="152" stroke="#ff8a5b" stroke-width="3"/>
        <line x1="${x(P.ci[0])}" x2="${x(P.ci[0])}" y1="142" y2="162" stroke="#ff8a5b" stroke-width="3"/>
        <line x1="${x(P.ci[1])}" x2="${x(P.ci[1])}" y1="142" y2="162" stroke="#ff8a5b" stroke-width="3"/>
        <circle cx="${x(P.pct)}" cy="152" r="9" fill="#ff8a5b"/>
        <text x="${x(P.ci[1]) + 14}" y="160" font-size="30" font-weight="700" fill="#ff8a5b">${pc(P.pct)}</text></svg>`;
    },
    agenda: (sc) => `<ol class="agenda">${sc.agenda.map(([t, d], i) => `<li style="--i:${i}"><b>${pad(i + 1)}</b><span>${esc(t)}</span><em>${esc(d)}</em></li>`).join("")}</ol>`,
    lateprem: () => {
      const A = content.panel.klips.byAge, W = 760, x0 = 60, bw = (W - x0) / A.length, y = (v) => 210 - v * 6.5;
      const bars = A.map(([lab, v, lo, hi], i) => {
        const cx = x0 + i * bw + bw / 2, late = lo > 0; // 신뢰구간이 0을 넘는(통계적으로 뚜렷한) 나이대만 주황
        return `<rect class="grow-y" x="${cx - bw * .3}" y="${Math.min(y(v), y(0))}" width="${bw * .6}" height="${Math.abs(y(v) - y(0))}" fill="${late ? "#ff8a5b" : "currentColor"}" fill-opacity="${late ? 1 : .55}"/>
          <text x="${cx}" y="${y(v) - 10}" font-size="24" font-weight="700" text-anchor="middle" fill="${late ? "#ff8a5b" : "currentColor"}">${v > 0 ? "+" : ""}${Math.round(v)}%</text>
          <text x="${cx}" y="244" font-size="19" text-anchor="middle" fill="currentColor" fill-opacity=".75">${lab.replace("-", "~")}</text>`;
      }).join("");
      return `<svg viewBox="0 0 800 256" style="width:calc(var(--u)*44)"><line x1="${x0}" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="currentColor" stroke-opacity=".5"/>${bars}</svg>`;
    },
    split: (sc, bt) => {
      const L = content.panel.lfs, x = (v) => 250 + (v + 20) / 65 * 500, rv = !!(bt && bt.reveal);
      const pc = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(Math.round(v)) + "%";
      const row = (lab, r, yy, col, sub, grow = true) => `<text x="0" y="${yy + 9}" font-size="26" fill="currentColor">${lab}</text>
        ${sub ? `<text x="0" y="${yy + 36}" font-size="18" fill="currentColor" fill-opacity=".7">${sub}</text>` : ""}
        <rect class="${grow ? "grow" : ""}" x="${Math.min(x(0), x(r.pct))}" y="${yy - 13}" width="${Math.max(3, Math.abs(x(r.pct) - x(0)))}" height="26" fill="${col}" fill-opacity=".9"/>
        <text x="${r.pct >= 0 ? x(r.pct) + 12 : x(r.pct) - 12}" y="${yy + 10}" font-size="27" font-weight="700" text-anchor="${r.pct >= 0 ? "start" : "end"}" fill="${col}">${pc(r.pct)}</text>`;
      const [b, s, h] = L.fields;
      return `<svg viewBox="0 0 800 290" style="width:calc(var(--u)*${rv ? 36 : 44})">
        <line x1="${x(0)}" x2="${x(0)}" y1="14" y2="284" stroke="currentColor" stroke-opacity=".5" stroke-dasharray="4 6"/>
        ${row("경영·행정·법", b, 40, "#ffffff", "", !rv)}${row("사회과학", s, 104, "#ffffff", "", !rv)}${row("인문", L.humAll, 168, "#ff8a5b", rv ? "종교인 포함" : "", !rv)}${rv ? row("인문", h, 240, "#ff8a5b", "종교인 제외") : ""}</svg>`;
    },
    beven: (sc, bt) => {
      const B = content.panel.lfs.be, x = (a) => 230 + (a - 35) / 25 * 520, n = (bt && bt.show) || 3;
      const rows = [["경영·행정·법", B["경영·행정·법"]], ["사회과학", B["사회과학"]], ["인문", B["인문"]]].slice(0, n).map(([lab, [lo, hi]], i) => {
        const yy = 40 + i * 70, never = hi == null, col = never ? "#ff8a5b" : "#ffffff";
        const txt = lo == null ? "60세까지 못 찾음" : never ? `국립 ${lo}세 · 사립 못 찾음` : lo === hi ? `${lo}세` : `${lo}~${hi}세`;
        return `<text x="0" y="${yy + 9}" font-size="26" fill="currentColor">${lab}</text>
          <rect class="${!(bt && bt.show) || i === n - 1 ? "grow" : ""}" x="${x(35)}" y="${yy - 12}" width="${(never ? x(60) : x(hi)) - x(35)}" height="24" fill="${col}" fill-opacity="${never ? .45 : .8}"/>
          <text x="${never ? x(60) - 8 : x(hi) + 12}" y="${yy + 10}" font-size="27" font-weight="700" text-anchor="${never ? "end" : "start"}" fill="${col}">${txt}</text>`;
      }).join("");
      return `<svg viewBox="0 0 800 240" style="width:calc(var(--u)*44)">
        <line x1="${x(35)}" x2="${x(35)}" y1="10" y2="210" stroke="currentColor" stroke-opacity=".5"/>
        <line x1="${x(60)}" x2="${x(60)}" y1="10" y2="210" stroke="currentColor" stroke-opacity=".5" stroke-dasharray="4 6"/>
        <text x="${x(35)}" y="234" font-size="19" text-anchor="middle" fill="currentColor" fill-opacity=".75">35세</text>
        <text x="${x(60)}" y="234" font-size="19" text-anchor="middle" fill="currentColor" fill-opacity=".75">60세(은퇴)</text>${rows}</svg>`;
    },
    effects: () => {
      const E = content.panel.effects.items, x0 = 400, sc = 9, rowH = 46;
      const rows = E.map((r, i) => {
        const me = r.name === "대학원 진학", col = me ? "#ff8a5b" : "currentColor", yy = 20 + i * rowH;
        const a = x0 + Math.min(0, r.pct) * sc, w = Math.abs(r.pct) * sc;
        return `<text x="${x0 - 14 - (r.pct < 0 ? w : 0)}" y="${yy + 19}" font-size="22" text-anchor="end" fill="${col}" font-weight="${me ? 700 : 500}">${r.name}</text>
          <rect class="grow" x="${a}" y="${yy}" width="${Math.max(3, w)}" height="26" fill="${col}" fill-opacity="${me ? 1 : .55}"/>
          <text x="${r.pct < 0 ? x0 + 12 : x0 + w + 12}" y="${yy + 20}" font-size="22" font-weight="700" fill="${col}">${r.pct > 0 ? "+" : "−"}${Math.abs(Math.round(r.pct))}%</text>`;
      }).join("");
      return `<svg viewBox="0 0 760 ${E.length * rowH + 30}" style="width:calc(var(--u)*40)"><line x1="${x0}" x2="${x0}" y1="8" y2="${E.length * rowH + 20}" stroke="currentColor" stroke-opacity=".45"/>${rows}</svg>`;
    },
    time: () => {
      const T = content.panel.time, x = (t) => 40 + (t - 1) / (T.grad.length - 1) * 600, y = (v) => 250 - v * 220;
      const line = (arr) => arr.map((v, i) => `${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
      const a = T.nongrad.at(-1), b = T.grad.at(-1), hi = b > a;
      return `<svg viewBox="0 0 820 280" style="width:calc(var(--u)*44)">
        <line x1="40" x2="640" y1="250" y2="250" stroke="currentColor" stroke-opacity=".5"/>
        <line x1="40" x2="640" y1="${y(.5)}" y2="${y(.5)}" stroke="currentColor" stroke-opacity=".18" stroke-dasharray="3 6"/>
        <text x="30" y="${y(.5) + 5}" font-size="14" text-anchor="end" fill="currentColor" fill-opacity=".6">50%</text>
        <text x="40" y="274" font-size="15" fill="currentColor" fill-opacity=".7">졸업 1년 차</text>
        <text x="640" y="274" font-size="15" text-anchor="end" fill="currentColor" fill-opacity=".7">${T.grad.length}년 차</text>
        <polyline class="draw" points="${line(T.nongrad)}" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/>
        <polyline class="draw" points="${line(T.grad)}" fill="none" stroke="#ff8a5b" stroke-width="3.5" stroke-linejoin="round"/>
        <text x="652" y="${y(a) + (hi ? 18 : -6)}" font-size="18" font-weight="700" fill="currentColor">바로 취업 ${Math.round(a * 100)}%</text>
        <text x="652" y="${y(b) + (hi ? -6 : 18)}" font-size="18" font-weight="700" fill="#ff8a5b">석사 진학 ${Math.round(b * 100)}%</text>
        <text x="${x(1) + 8}" y="${y(T.grad[0]) + 6}" font-size="15" fill="#ff8a5b">${Math.round(T.grad[0] * 100)}%</text></svg>`;
    },
  };
  let textTimers = [];
  function clearText(instant) {
    textTimers.forEach(clearTimeout); textTimers = [];
    for (const b of [...textEl.children]) {
      if (instant) { b.remove(); continue; }
      b.classList.add("out"); setTimeout(() => b.remove(), 400);
    }
  }
  function showText(sc, beat, delay) {
    const b = sc.beats[beat];
    scrim.className = sc.template ? "none" : (sc.tone || "light") + (sc.scrim ? " " + sc.scrim : "");
    if (!b || !b.h) return;
    const blk = document.createElement("div");
    blk.className = `blk ${sc.tone || "light"}${b.small ? " small" : ""}`;
    const eb0 = b.eb ?? sc.eb, src = b.src ?? sc.src;
    const SEC = window.graduateDeckSections || [];
    const ch = b.ch ?? sc.ch;
    const eb = eb0 && ch ? `${pad(ch)} ${SEC[ch - 1] ? SEC[ch - 1][0] : ""} · ${eb0}` : eb0; // 목차 번호와 섹션 이름을 머리말에 붙인다
    // 제목 장표(title): 글자가 하나씩 올라오고 밑줄이 그어진다
    const titleLine = (l, li) => [...l].map((c, ci) => `<span style="transition-delay:${(.15 + li * .35 + ci * .045).toFixed(3)}s">${c === " " ? "&nbsp;" : esc(c)}</span>`).join("");
    const h2 = b.title
      ? `<h2 class="title">${b.h.split("\n").map((l, i) => `<span class="ln">${titleLine(l, i)}</span>`).join("")}</h2><span class="tline"></span>`
      : `<h2>${b.h.split("\n").map((l, i) => `<span class="ln"><span style="transition-delay:${i * .12}s">${lineHTML(l)}</span></span>`).join("")}</h2>`;
    blk.innerHTML = (eb ? `<p class="eb">${esc(eb)}</p>` : "") + h2
      + (b.body || b.sub ? `<p class="sub">${esc(b.body || b.sub)}</p>` : "")
      + (b.viz ? `<div class="viz${sc.vizPanel ? " vpanel" : ""}">${VIZ[b.viz](sc, b)}</div>` : "")
      + (src ? `<p class="src">${esc(src)}</p>` : "");
    textEl.append(blk);
    blk.querySelectorAll(".draw").forEach((p) => p.style.setProperty("--len", Math.ceil(p.getTotalLength())));
    textTimers.push(setTimeout(() => { blk.classList.add("on"); }, delay));
    textTimers.push(setTimeout(() => { blk.classList.add("open"); blk.querySelectorAll(".sel").forEach((s) => s.classList.add("on")); if (blk.querySelector(".sel")) sound.play("beat"); }, delay + 1100));
  }

  // ---------- 템플릿 장면의 타이핑 ----------
  function typeInto(el, text, {erase = "", speed = 70, after} = {}) {
    let i = erase.length, phase = erase ? "erase" : "type", j = 0;
    const caret = '<span class="caret"></span>';
    const step = () => {
      if (phase === "erase") { i--; el.innerHTML = esc(erase.slice(0, Math.max(0, i))) + caret; sound.play("key"); if (i <= 0) phase = "type"; textTimers.push(setTimeout(step, 28)); return; }
      j++; el.innerHTML = esc(text.slice(0, j)) + caret; sound.play("key");
      if (j < text.length) textTimers.push(setTimeout(step, speed + Math.random() * 60));
      else if (after) textTimers.push(setTimeout(after, 500));
    };
    step();
  }
  function templateBeat(sc, beat, instant) {
    if (sc.id === "title") {
      front.firstElementChild._reveal(beat>0,instant);
      return;
    }
    if (sc.template === "service") {
      const demo = front.querySelector(".s-service")?._demo;
      if (demo) { if (beat === 0 && !instant) setTimeout(() => demo.set(0, false), 800); else demo.set(beat, instant); }
      return;
    }
    if (sc.template === "calc") {
      const c = front.querySelector(".s-calc")?._calc, b = sc.beats[beat] || {};
      if (!c || !b.calc) return;
      const page = front.querySelector(".s-calc"), cur = page.querySelector(".dm-cur"), later = (ms, fn) => textTimers.push(setTimeout(fn, ms));
      const press = (btn, ms) => { // 커서가 버튼으로 가서 누른다
        const w = page.getBoundingClientRect(), r = btn.getBoundingClientRect(), s = w.width / page.offsetWidth || 1;
        cur.style.transitionDuration = ms + "ms"; cur.style.opacity = 1;
        cur.style.transform = `translate(${(r.left - w.left + r.width * .3) / s}px, ${(r.top - w.top + r.height * .55) / s}px)`;
      };
      const tap = () => { cur.classList.remove("tap"); void cur.offsetWidth; cur.classList.add("tap"); };
      if (instant || c.state.field === b.calc.field) { cur.style.opacity = 0; c.set(b.calc); return; }
      const btn = page.querySelector(`.c-seg[data-k="field"] button[data-v="${b.calc.field}"]`);
      if (!btn) { c.set(b.calc); return; }
      const t0 = beat === 0 ? 900 : 100; // 첫 화면은 장면이 들어오는 동안 기다린다
      later(t0 - 80, () => { cur.style.transitionDuration = "0ms"; if (beat === 0) cur.style.transform = `translate(${page.offsetWidth * .5}px, ${page.offsetHeight * .75}px)`; });
      later(t0, () => press(btn, 800));
      later(t0 + 850, tap);
      later(t0 + 950, () => c.set(b.calc));
      later(t0 + 1900, () => { cur.style.opacity = 0; });
      return;
    }
    const tpl = front.querySelector(".tpl");
    if (!tpl) return;
    const b = sc.beats[beat] || {};
    if (sc.template === "intro") {
      const h1 = tpl.querySelector("h1"), t = h1.querySelector(".t");
      if (!b.typed) { h1.classList.remove("sel", "on"); h1.querySelector(".box")?.remove(); t.textContent = "문과 취업, 정말 어려울까?"; tpl.querySelectorAll("ul, .s, .chart").forEach((e) => (e.style.opacity = 1)); return; }
      h1.classList.add("sel"); if (!h1.querySelector(".box")) h1.insertAdjacentHTML("beforeend", `<span class="box">${"<i></i>".repeat(8)}</span>`);
      requestAnimationFrame(() => h1.classList.add("on"));
      tpl.querySelectorAll("ul, .s, .chart").forEach((e) => { e.style.transition = "opacity .6s"; e.style.opacity = 0; });
      if (instant) { t.textContent = b.typed; return; }
      textTimers.push(setTimeout(() => typeInto(t, b.typed, {erase: t.textContent, speed: 85}), 700));
    } else {
      const ask = tpl.querySelector(".ask"), t = ask.querySelector(".t");
      if (!b.typed) { t.textContent = ""; ask.classList.remove("sel", "on"); return; }
      ask.style.position = "absolute";
      const finish = () => { t.innerHTML = esc(b.typed); if (!ask.querySelector(".uline")) ask.insertAdjacentHTML("beforeend", '<span class="uline"></span>'); requestAnimationFrame(() => requestAnimationFrame(() => ask.querySelector(".uline").classList.add("on"))); };
      if (instant) { finish(); return; }
      textTimers.push(setTimeout(() => typeInto(t, b.typed, {speed: 95, after: finish}), 900));
    }
  }

  // ---------- 영상 멈춤 지점: 비트의 until(초)까지만 재생하고, 다음 비트에서 이어 튼다 ----------
  let pauseAt = null;
  (function watch() {
    const v = front.querySelector("video");
    if (v && pauseAt != null && !v.paused && v.currentTime >= pauseAt) v.pause();
    requestAnimationFrame(watch);
  })();
  function syncVideo(sc, jumped) {
    const v = front.querySelector("video");
    if (!v) return;
    const b = sc.beats[beat] || {};
    // 바로 뒤 비트로 건너뛰어 들어왔다면 앞 비트들의 멈춤 지점부터 튼다
    const from = Math.max(0, ...sc.beats.slice(0, beat).map((x) => x.until || 0));
    if (jumped && v.currentTime < from) {
      if (v.readyState >= 1) v.currentTime = from;
      else v.addEventListener("loadedmetadata", () => { v.currentTime = from; }, {once: true});
    }
    pauseAt = b.until ?? null;
    if (pauseAt != null && v.currentTime >= pauseAt) { v.currentTime = pauseAt; v.pause(); return; }
    v.play().catch(() => {});
  }

  // ---------- 진행 ----------
  let cur = 0, beat = 0, auto = false, autoTimer = null, startedAt = 0;
  const listeners = [];
  const emit = () => listeners.forEach((f) => f());
  function hash() { history.replaceState(null, "", `#${scenes[cur].id}${beat ? "-" + (beat + 1) : ""}`); }
  function enterBeat(instant, delay = 300) {
    const sc = scenes[cur];
    document.body.classList.toggle("tpl-on", !!sc.template);
    clearText(instant);
    if (sc.template) { scrim.className = "none"; templateBeat(sc, beat, instant); }
    else { showText(sc, beat, instant ? 30 : delay); syncVideo(sc, instant); }
    hash(); emit(); scheduleAuto();
  }
  function go(to, toBeat = 0, {reverse = false, jump = false} = {}) {
    const prev = scenes[cur], next = scenes[to];
    const same = to === cur;
    cur = to; beat = toBeat;
    if (same) { sound.play("beat"); enterBeat(jump); return; }
    const shared = next.video && next.video === prev.video && (next.continue || prev.continue) && !jump;
    let d = 0;
    if (!shared) d = swap(next, jump ? "none" : reverse ? "back" : (next.enter || "fade"));
    if (jump && next.video && !next.continue && videos[next.video]) { /* 처음부터 */ }
    enterBeat(jump, shared ? 350 : Math.max(300, d * .55));
  }
  function advance() {
    sound.init();
    const sc = scenes[cur];
    if (beat < sc.beats.length - 1) go(cur, beat + 1);
    else if (cur < MAIN - 1 || (scenes[cur].backup && cur < scenes.length - 1)) go(cur + 1, 0);
    else if (auto) { auto = false; emit(); }
  }
  function back() {
    sound.init();
    if (beat > 0) go(cur, beat - 1, {jump: false});
    else if (cur > 0) go(cur - 1, scenes[cur - 1].beats.length - 1, {reverse: true});
  }
  function jumpTo(i, b = 0) { go(i, b, {jump: true}); }
  function scheduleAuto() {
    clearTimeout(autoTimer);
    if (!auto) return;
    const sc = scenes[cur];
    autoTimer = setTimeout(advance, (TALK[sc.id] * 1000) / sc.beats.length);
  }

  // ---------- 입력 ----------
  let down = null;
  stage.addEventListener("pointerdown", (e) => { down = e.target.closest(".story button, .book") ? null : {x: e.clientX, y: e.clientY, t: performance.now()}; });
  stage.addEventListener("pointerup", (e) => {
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y, dt = performance.now() - down.t; down = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) { dx < 0 ? advance() : back(); return; }
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && dt < 600 && e.button === 0) advance();
  });
  stage.addEventListener("contextmenu", (e) => { e.preventDefault(); back(); });
  let wheelAt = 0;
  addEventListener("wheel", (e) => {
    if (!$("#overview").hidden) return;
    const now = performance.now();
    if (now - wheelAt < 900 || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 30) return;
    wheelAt = now; (e.deltaY || e.deltaX) > 0 ? advance() : back();
  }, {passive: true});

  const counter = $("#counter"), notes = $("#notes"), sourcesPanel = $("#sources"), help = $("#help"), overview = $("#overview"), blackout = $("#blackout"), toast = $("#toast");
  let notesWin = null, toastT = null;
  function say(msg) { toast.textContent = msg; toast.hidden = false; toast.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => { toast.style.opacity = 0; setTimeout(() => (toast.hidden = true), 400); }, 1400); }
  function refresh() {
    const sc = scenes[cur], note = content.notes[sc.id] || "";
    counter.textContent = sc.backup ? "부록" : `${pad(cur + 1)} / ${pad(MAIN)}`;
    const elapsed = startedAt ? (performance.now() - startedAt) / 1000 : 0;
    const meta = `${fmt(elapsed)} · ${sc.backup ? "부록" : `${cur + 1} / ${MAIN}`} · ${beat + 1} / ${sc.beats.length} · ${TALK[sc.id] || 0}초${auto ? " · 자동" : ""}`;
    if (!notes.hidden) { notes.querySelector("p").textContent = note; notes.querySelector(".meta").textContent = meta; }
    if (notesWin && !notesWin.closed) { const d = notesWin.document; d.getElementById("t").textContent = sc.title; d.getElementById("n").textContent = note; d.getElementById("m").textContent = meta; }
    if (!sourcesPanel.hidden) renderSources();
  }
  listeners.push(refresh);
  setInterval(refresh, 1000);
  function renderSources() {
    const sc = scenes[cur], list = sourcesPanel.querySelector("ul");
    list.replaceChildren();
    const keys = sc.sources || [];
    if (!keys.length) { const li = document.createElement("li"); li.textContent = "이 장표에는 따로 인용한 출처가 없습니다."; list.append(li); }
    for (const k of keys) {
      const s = content.sources[k], li = document.createElement("li"), a = document.createElement("a");
      a.href = s.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = `${s.label} — ${s.text} ↗`;
      li.append(a); list.append(li);
    }
  }
  function openNotesWindow() {
    notesWin = open("", "deck-notes", "width=900,height=600");
    if (!notesWin) return;
    notesWin.document.title = "발표 대본";
    notesWin.document.body.innerHTML = '<style>body{margin:0;background:#111216;color:#f2f2f4;font:30px/1.55 "Pretendard Variable",system-ui,sans-serif;padding:44px;display:grid;gap:22px}#t,#m{color:#a5a5ad;font-size:21px;font-variant-numeric:tabular-nums}</style><div id="t"></div><div id="n"></div><div id="m"></div>';
    refresh();
  }
  overview.querySelector("ol").append(...scenes.map((sc, i) => {
    const li = document.createElement("li"), btn = document.createElement("button");
    btn.type = "button"; btn.innerHTML = `<span>${sc.backup ? "부록" : pad(i + 1)}</span>${esc(sc.title)}`;
    btn.onclick = () => { overview.hidden = true; auto = false; jumpTo(i); };
    li.append(btn); return li;
  }));
  let idle = null;
  function wake() { document.body.classList.remove("idle"); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add("idle"), 2200); }
  addEventListener("pointermove", wake);
  addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key;
    if (!overview.hidden && k !== "Escape" && k.toLowerCase() !== "o") return;
    if ((k === " " || k === "Enter") && e.target.closest?.(".story button")) return;
    if (["ArrowRight", "PageDown", " ", "Enter", "ArrowDown"].includes(k)) { e.preventDefault(); if (!e.repeat) advance(); return; }
    if (["ArrowLeft", "PageUp", "Backspace", "ArrowUp"].includes(k)) { e.preventDefault(); if (!e.repeat) back(); return; }
    if (e.repeat) return;
    sound.init();
    switch (k.toLowerCase()) {
      case "home": jumpTo(0); break;
      case "end": jumpTo(MAIN - 1); break;
      case "n": notes.hidden = !notes.hidden; refresh(); break;
      case "p": openNotesWindow(); break;
      case "s": sourcesPanel.hidden = !sourcesPanel.hidden; refresh(); break;
      case "o": overview.hidden = !overview.hidden; break;
      case "m": say(sound.toggle() ? "소리 끔" : "소리 켬"); break;
      case "a": auto = !auto; if (auto && !startedAt) startedAt = performance.now(); say(auto ? "자동 진행" : "수동 진행"); scheduleAuto(); refresh(); break;
      case "b": case ".": blackout.hidden = !blackout.hidden; break;
      case "?": help.hidden = !help.hidden; break;
      case "f": if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else document.documentElement.requestFullscreen().catch(() => {}); break;
      case "escape": notes.hidden = sourcesPanel.hidden = help.hidden = overview.hidden = blackout.hidden = true; auto = false; break;
    }
  });

  // ---------- 시작: #hook-2 같은 주소는 그 장면, 그 비트로 연다 ----------
  addEventListener("DOMContentLoaded", async () => {
    const m = location.hash.slice(1).match(/^([a-z]+)(?:-(\d+))?$/);
    let i = 0, b = 0;
    if (m) { const k = scenes.findIndex((s) => s.id === m[1]); if (k >= 0) { i = k; b = Math.min(scenes[k].beats.length - 1, Math.max(0, (+m[2] || 1) - 1)); } }
    cur = i; beat = b;
    const first = [scenes[cur].video, scenes[cur].alt].filter(Boolean);
    if (first.length) await Promise.race([Promise.all(first.map(loadOne)), new Promise((r) => setTimeout(r, 15000))]);
    loadMedia(first);
    const el = background(scenes[cur]);
    front.replaceChildren(el); front.style.zIndex = 2;
    front.style.background = scenes[cur].fit ? scenes[cur].fit.bg : "#000";
    if (el.tagName === "VIDEO") el.play().catch(() => {});
    enterBeat(b > 0, 500);
    window.deck = {advance, back, jumpTo, scenes, videos, get cur() { return cur; }, get beat() { return beat; }};
    stage.focus(); wake();
  });
})();
