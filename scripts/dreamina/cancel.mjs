// Unlimited 슬롯을 차지한 다른 생성(대기·생성 중)을 찾아 취소한다. 앞에 MINE(지킬 프롬프트 앞부분 목록), DRY 상수가 붙는다.
// 사이드바의 최근 세션을 차례로 열어 "Cancel generation" 버튼이 있는 기록을 찾는다. 결과: "CANCEL {...}" 줄들.
await page.goto("https://dreamina.capcut.com/ai-tool/ai-video", {timeout: 60000});
await sleep(4000);
const sessions = await page.evaluate(() => {
  const x = document.body.innerText; const i = x.indexOf("Generative sessions"); const j = x.indexOf("Show more", i);
  return x.slice(i, j).split("\n").map((s) => s.trim()).filter((s) => s && s !== "Generative sessions");
});
const found = [];
for (const name of sessions.slice(0, 8)) {
  const p = await page.evaluate((n) => { const els = [...document.querySelectorAll("*")].filter((e) => e.offsetParent && e.children.length === 0 && e.textContent.trim() === n && e.getBoundingClientRect().x < 260); const e = els[0]; if (!e) return null; const r = e.getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; }, name);
  if (!p) continue;
  await page.mouse.click(p.x, p.y, {label: "open session"});
  await page.waitForFunction(() => /Details/.test(document.body.innerText), undefined, {timeout: 20000}).catch(() => {});
  await sleep(2000);
  const running = await page.evaluate((mine) => {
    return [...document.querySelectorAll("button")].filter((b) => b.offsetParent && /Cancel generation/i.test(b.innerText)).map((b) => {
      let rec = b; while (rec && !(rec.innerText || "").includes("Details")) rec = rec.parentElement;
      const t = rec ? rec.innerText : "";
      const r = b.getBoundingClientRect();
      return {prompt: t.slice(0, 70).replace(/\s+/g, " "), mine: mine.some((k) => t.includes(k)), x: r.x + r.width / 2, y: r.y + r.height / 2};
    });
  }, MINE);
  for (const r of running) {
    found.push({session: name, prompt: r.prompt, mine: r.mine});
    if (DRY || r.mine) continue;
    await page.mouse.click(r.x, r.y, {label: "cancel other generation"});
    await sleep(1500);
    // 확인 창이 뜨면 확인
    const ok = await page.evaluate(() => { const b = [...document.querySelectorAll("button")].filter((b) => b.offsetParent && /^(Confirm|Cancel generation|OK|Yes)$/i.test(b.innerText.trim())).pop(); if (!b) return null; const r = b.getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2, t: b.innerText.trim()}; });
    if (ok) { await page.mouse.click(ok.x, ok.y, {label: "confirm cancel"}); await sleep(1500); }
    found[found.length - 1].cancelled = true;
  }
}
console.log("CANCEL " + JSON.stringify({sessions: sessions.slice(0, 8), found}));
