/* 표지 인트로: 유리 굴절처럼 일렁이다 가라앉으며 제목이 나타난다. 이후 마우스로 건드릴 수 있다.
   - 인트로: 가운데에서 퍼지는 물결 고리 + 제목의 SVG 변위 필터(처음엔 크게 일그러졌다가 0으로 수렴) + 색 번짐
   - 인터랙션: 포인터를 따라 제목이 기울고 빛이 따라오며, 누르면 그 자리에서 물결이 퍼져 제목이 다시 일렁인다 */
(() => {
  const NS = "http://www.w3.org/2000/svg";
  const ease = (t) => 1 - Math.pow(1 - t, 3);

  function mount(root) {
    const h1 = root.querySelector("h1"), sub = root.querySelector("p"), small = root.querySelector("small");
    const stage = document.createElement("div");
    stage.className = "ti-stage";
    // 로고 마크: 둥근 사각형 안에 A(회색)와 B(주황) 두 점이 마주 본다
    stage.innerHTML = `<div class="ti-glow"></div><div class="ti-rings"></div>
      <div class="ti-mark" aria-hidden="true"><i></i><b></b></div>`;
    root.prepend(stage);
    const mark = stage.querySelector(".ti-mark"), rings = stage.querySelector(".ti-rings"), glow = stage.querySelector(".ti-glow");

    root.classList.add("ti-pre");
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("width", "0"); svg.setAttribute("height", "0"); svg.style.position = "absolute";
    const id = "ti-rip-" + Math.random().toString(36).slice(2, 7);
    svg.innerHTML = `<filter id="${id}" x="-10%" y="-40%" width="120%" height="180%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.006 0.05" numOctaves="2" seed="4" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="0" xChannelSelector="R" yChannelSelector="G"/></filter>`;
    root.append(svg);
    const disp = svg.querySelector("feDisplacementMap");

    let raf = 0, token = 0;
    const targets = [h1, sub].filter(Boolean);
    const setFx = (scale, blur, split) => {
      disp.setAttribute("scale", scale.toFixed(1));
      targets.forEach((el) => {
        el.style.filter = scale > 0.4 || blur > 0.1 ? `url(#${id})${blur > 0.1 ? ` blur(${blur.toFixed(1)}px)` : ""}` : "";
        el.style.textShadow = split > 0.2 ? `${split.toFixed(1)}px 0 rgba(255,106,60,.55), ${(-split).toFixed(1)}px 0 rgba(56,101,189,.55)` : "";
      });
    };
    const run = (dur, from, fn, done) => {
      cancelAnimationFrame(raf);
      const my = ++token, t0 = performance.now();
      const step = (now) => {
        if (my !== token) return;
        const p = Math.min(1, (now - t0) / dur);
        fn(1 - ease(p), p);
        if (p < 1) raf = requestAnimationFrame(step); else { setFx(0, 0, 0); done && done(); }
      };
      raf = requestAnimationFrame(step);
    };
    const ring = (x, y, delay = 0, size = 1) => {
      const r = document.createElement("span");
      r.className = "ti-ring"; r.style.cssText = `left:${x}px;top:${y}px;--s:${size};animation-delay:${delay}ms`;
      rings.append(r); setTimeout(() => r.remove(), 1900 + delay);
    };
    const center = () => { const b = root.getBoundingClientRect(); return [b.width / 2, b.height / 2 - b.height * .08]; };

    function play() {
      root.classList.remove("ti-done", "ti-run", "ti-mark-on"); root.classList.add("ti-pre");
      const [cx, cy] = center();
      [0, 180, 360, 560].forEach((d, i) => ring(cx, cy, d, 1 + i * .25));
      // 1) 제목: 강하게 일그러진 채 흐릿 → 맑아짐
      requestAnimationFrame(() => {
        root.classList.add("ti-run");
        run(1700, 0, (k) => setFx(120 * k, 16 * k, 14 * k));
      });
      // 2) 마크가 위에서 내려앉는다
      setTimeout(() => root.classList.add("ti-mark-on"), 900);
      setTimeout(() => { root.classList.remove("ti-pre"); root.classList.add("ti-done"); }, 1900);
    }

    // ---------- 인터랙션 ----------
    let last = null, trail = null, calm = 0;
    root.addEventListener("pointermove", (e) => {
      const b = root.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
      const nx = x / b.width - .5, ny = y / b.height - .5;
      root.style.setProperty("--tx", (nx * 14).toFixed(2) + "px");
      root.style.setProperty("--ty", (ny * 10).toFixed(2) + "px");
      root.style.setProperty("--rx", (-ny * 5).toFixed(2) + "deg");
      root.style.setProperty("--ry", (nx * 7).toFixed(2) + "deg");
      glow.style.transform = `translate(${x}px, ${y}px)`; glow.style.opacity = 1;
      // 빠르게 움직일수록 색이 번진다
      if (last) {
        const v = Math.min(1, Math.hypot(e.clientX - last[0], e.clientY - last[1]) / 60);
        targets.forEach((el) => { if (!el.style.filter) el.style.textShadow = v > .12 ? `${(v * 5).toFixed(1)}px 0 rgba(255,106,60,.45), ${(-v * 5).toFixed(1)}px 0 rgba(56,101,189,.45)` : ""; });
      }
      // 포인터가 멀리 움직일 때마다 그 자리에서 작은 물결이 번진다
      if (!trail || Math.hypot(e.clientX - trail[0], e.clientY - trail[1]) > 160) { ring(x, y, 0, .55); trail = [e.clientX, e.clientY]; }
      last = [e.clientX, e.clientY];
      clearTimeout(calm); calm = setTimeout(() => targets.forEach((el) => { if (!el.style.filter) el.style.textShadow = ""; }), 140);
    });
    root.addEventListener("pointerleave", () => { glow.style.opacity = 0; root.style.setProperty("--rx", "0deg"); root.style.setProperty("--ry", "0deg"); root.style.setProperty("--tx", "0px"); root.style.setProperty("--ty", "0px"); targets.forEach((el) => (el.style.textShadow = "")); });
    root.addEventListener("pointerdown", (e) => {
      const b = root.getBoundingClientRect();
      ring(e.clientX - b.left, e.clientY - b.top, 0, 1.1); ring(e.clientX - b.left, e.clientY - b.top, 160, .8);
      run(900, 0, (k) => setFx(70 * k, 3 * k, 8 * k));
    });
    return {play};
  }
  window.TitleIntro = {mount};
})();
