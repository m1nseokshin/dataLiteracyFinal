// Seedance 2.5 영상 한 편을 Unlimited(16:9, 720P, 비용 0)로 제출한다. 앞에 DUR, PROMPT 상수가 붙는다.
// 비용이 0이 아니면 제출하지 않는다. 결과: "SUBMITTED <작업 페이지 주소>" 또는 "ABORT: ..." 한 줄.
const SUFFIX = " Paper-craft miniature diorama of matte cardstock, photoreal, soft cinematic light, shallow depth of field. Keep the upper-left third empty. No text, no letters, no logos, no music.";
const text = PROMPT + SUFFIX;
if (text.length > 708) { console.log("ABORT: prompt too long " + text.length); process.exit(0); }

await page.goto("https://dreamina.capcut.com/ai-tool/ai-video", {timeout: 60000});
await page.keyboard.press("Escape");
await page.waitForSelector('loc=role:textbox[name="Prompt"]', {timeout: 30000});
await sleep(2500);

const center = (sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e || !e.offsetParent) return null; const r = e.getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; }, sel);
const leafText = (t) => page.evaluate((t) => { const els = [...document.querySelectorAll("*")].filter((e) => e.offsetParent && e.children.length === 0 && e.textContent.trim() === t); const e = els[els.length - 1]; if (!e) return null; const r = e.getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; }, t);

// 비율·해상도: 늘 16:9, 720P
const ratioBtn = () => page.evaluate(() => { const b = [...document.querySelectorAll("button")].find((b) => b.offsetParent && /^\d+:\d+\s*\d+P$/.test(b.innerText.replace(/\s+/g, " ").trim())); if (!b) return null; const r = b.getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2, t: b.innerText.replace(/\s+/g, " ").trim()}; });
let rb = await ratioBtn();
if (rb && rb.t !== "16:9 720P") {
  await page.mouse.click(rb.x, rb.y, {label: "open ratio"}); await sleep(900);
  for (const want of ["16:9", "720P"]) { const p = await leafText(want); if (p) { await page.mouse.click(p.x, p.y, {label: "pick " + want}); await sleep(500); } }
  await page.keyboard.press("Escape"); await sleep(600);
  rb = await ratioBtn();
}
if (!rb || rb.t !== "16:9 720P") { console.log("ABORT: ratio " + (rb && rb.t)); process.exit(0); }

// 길이: 늘 한 번 설정한다(설정을 건드려야 Unlimited 스위치가 나타날 때가 있다)
let inp = await center("input[role=spinbutton]");
if (!inp) {
  const b = await page.evaluate(() => { const b = [...document.querySelectorAll("button")].find((b) => b.offsetParent && /^\d+s$/.test(b.innerText.trim())); if (!b) return null; const r = b.getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; });
  if (b) { await page.mouse.click(b.x, b.y, {label: "open duration"}); await sleep(900); }
  inp = await center("input[role=spinbutton]");
}
if (!inp) { console.log("ABORT: no duration input"); process.exit(0); }
await page.mouse.click(inp.x, inp.y, {label: "duration"});
await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.type(String(DUR)); await page.keyboard.press("Enter");
await sleep(500); await page.keyboard.press("Escape"); await sleep(800);

// Unlimited 스위치: 나타날 때까지 기다리고 켠다
await page.waitForSelector('button[aria-label="Unlimited"]', {timeout: 15000}).catch(() => {});
const sw = await page.evaluate(() => { const s = document.querySelector('button[aria-label="Unlimited"]'); if (!s || !s.offsetParent) return null; const r = s.getBoundingClientRect(); return {on: s.getAttribute("aria-checked") === "true", x: r.x + r.width / 2, y: r.y + r.height / 2}; });
if (!sw) { console.log("ABORT: no unlimited switch"); process.exit(0); }
if (!sw.on) { await page.mouse.click(sw.x, sw.y, {label: "turn on Unlimited"}); await sleep(800); }

// 프롬프트
await page.click('loc=role:textbox[name="Prompt"]', {label: "focus prompt"});
await page.keyboard.press("ControlOrMeta+a"); await page.keyboard.press("Backspace");
await page.keyboard.insertText(text);
await sleep(2000);

// 비용 확인: 스위치가 켜져 있고 표시 비용이 0이어야 한다
const cost = await page.evaluate(() => { const s = document.querySelector('button[aria-label="Unlimited"]'); if (!s || !s.offsetParent || s.getAttribute("aria-checked") !== "true") return null; const m = document.body.innerText.match(/Unlimited\s+(\d+)/); return m ? +m[1] : null; });
const settings = await page.evaluate(() => [...document.querySelectorAll("button")].filter((b) => b.offsetParent).map((b) => b.innerText.replace(/\s+/g, " ").trim()).filter((t) => /^\d+s$|720P|Seedance/.test(t)));
console.log("settings", JSON.stringify(settings), "cost", cost);
if (cost !== 0) { console.log("ABORT: not free"); process.exit(0); }

// 생성 버튼: 프롬프트 상자 안, 스위치 오른쪽의 마지막 아이콘 버튼
const gen = await page.evaluate(() => {
  const sw = document.querySelector('button[aria-label="Unlimited"]');
  let box = sw; while (box && !box.querySelector("[role=textbox]")) box = box.parentElement;
  if (!box) return null;
  const sr = sw.getBoundingClientRect();
  const bs = [...box.querySelectorAll("button")].filter((b) => b.offsetParent && !b.innerText.trim() && b !== sw)
    .map((b) => ({b, r: b.getBoundingClientRect()}))
    .filter((o) => o.r.x > sr.x && Math.abs(o.r.y + o.r.height / 2 - (sr.y + sr.height / 2)) < 24)
    .sort((a, b) => a.r.x - b.r.x);
  const c = bs[bs.length - 1];
  return c && {x: c.r.x + c.r.width / 2, y: c.r.y + c.r.height / 2, dis: c.b.disabled};
});
if (!gen || gen.dis) { console.log("ABORT: no generate button"); process.exit(0); }
await page.mouse.click(gen.x, gen.y, {label: "generate video"});
await sleep(6000);
const u = await page.url();
console.log(/generate/.test(u) ? "SUBMITTED " + u : "ABORT: not submitted " + u);
