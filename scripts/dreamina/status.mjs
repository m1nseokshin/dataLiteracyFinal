// 작업 페이지(URL_)를 열어 프롬프트 앞부분(KEY)이 같은 기록의 상태를 읽는다.
// 결과: "STATUS {state, videos, tail}" 한 줄. state: queue, generating, slot_busy, failed, done, none, other
if (URL_) {
  await page.goto(URL_, {timeout: 60000});
  await page.waitForFunction(() => /Details/.test(document.body.innerText), undefined, {timeout: 40000}).catch(() => {});
  await sleep(1500);
}
const r = await page.evaluate((key) => {
  const cands = [...document.querySelectorAll("div")].filter((d) => d.innerText && d.innerText.includes(key) && d.innerText.includes("Details"));
  const ok = cands.filter((c) => c.querySelector("video") || /queue|Generating|generation at a time|fail|violat/i.test(c.innerText));
  const leaf = ok.filter((c) => !ok.some((o) => o !== c && c.contains(o)));
  const rec = leaf[leaf.length - 1];
  if (!rec) return {state: "none"};
  const t = rec.innerText;
  // 대기 중 화면의 로딩 애니메이션(capcutstatic)은 결과가 아니다
  const v = [...rec.querySelectorAll("video")].map((v) => v.src || v.querySelector("source")?.src).filter((s) => s && !/capcutstatic|web-login/.test(s));
  const state = /Waiting in queue/i.test(t) ? "queue" : /Generating|\d+%/.test(t) ? "generating" : /1 generation at a time/i.test(t) ? "slot_busy" : /fail|violat|couldn.t/i.test(t) ? "failed" : v.length ? "done" : "other";
  return {state, videos: v, tail: t.slice(-160).replace(/\s+/g, " ")};
}, KEY);
console.log("STATUS " + JSON.stringify(r));
