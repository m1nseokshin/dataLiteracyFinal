"""덱 장면 영상을 Dreamina Seedance 2.5(Unlimited)로 차례로 만들어 받는다.

입력: <media>/scenes.json (id, dur, prompt). 제출한 작업 주소는 <media>/jobs.json에 적고, 다시 실행하면 이어서 확인한다.
Unlimited는 계정 전체에서 한 번에 한 편만 돈다. 자리가 막혀 있으면 12~20분 뒤에 다시 제출한다.
사람이 쓰는 속도에 맞춘다: 제출 후 50~60분은 확인하지 않고 그 뒤 8~12분 간격으로 확인, 다른 사람의 작업은 취소하지 않는다(취소가 필요하면 --cancel).
비용이 0이 아니면 제출하지 않는다(submit.mjs).

사용: python3 scripts/dreamina/run.py outputs/graduate-deck-v3/media [장면 id ...]
"""
import json, os, random, re, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
MEDIA = os.path.abspath(sys.argv[1])
ONLY = [a for a in sys.argv[2:] if not a.startswith("--")]
JOBS = os.path.join(MEDIA, "jobs.json")
scenes = json.load(open(os.path.join(MEDIA, "scenes.json")))
jobs = json.load(open(JOBS)) if os.path.exists(JOBS) else {}
KEYS = [s["prompt"][:40] for s in scenes]


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def save():
    json.dump(jobs, open(JOBS, "w"), indent=1)


def ego(head, script):
    body = head + "\n" + open(os.path.join(HERE, "space.mjs")).read() + open(os.path.join(HERE, script)).read()
    try:
        r = subprocess.run(["ego-browser", "nodejs"], input=body, capture_output=True, text=True, timeout=400)
    except subprocess.TimeoutExpired:
        return "TIMEOUT"
    return r.stdout + r.stderr


def status(key, url):
    out = ego("const KEY = %s;\nconst URL_ = %s;" % (json.dumps(key), json.dumps(url)), "status.mjs")
    m = re.search(r"STATUS (\{.*\})", out)
    return json.loads(m.group(1)) if m else {"state": "error", "raw": out[-200:]}


def cancel_others():
    out = ego("const MINE = %s;\nconst DRY = false;" % json.dumps(KEYS), "cancel.mjs")
    m = re.search(r"CANCEL (\{.*\})", out)
    log("cancel check", m.group(1)[:300] if m else out[-200:])


def fetch(sc, url):
    dst = os.path.join(MEDIA, sc["id"] + ".mp4")
    tmp = dst + ".part"
    subprocess.run(["curl", "-sSL", "-o", tmp, url], capture_output=True)
    pr = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=width,height:format=duration", "-of", "csv=p=0", tmp],
                        capture_output=True, text=True).stdout.split()
    dims = [x for x in pr if x.count(",") == 1]
    if dims and int(dims[0].split(",")[0]) > int(dims[0].split(",")[1]):  # 가로 영상만 결과로 인정
        os.replace(tmp, dst)
        log("got", sc["id"], pr)
        return True
    log("rejected download", sc["id"], pr)
    if os.path.exists(tmp):
        os.remove(tmp)
    return False


def submit(sc):
    for attempt in range(60):
        out = ego("const DUR = %d;\nconst PROMPT = %s;" % (sc["dur"], json.dumps(sc["prompt"])), "submit.mjs")
        m = re.search(r"(?:^|\n)SUBMITTED (\S+)", out)
        if m:
            # 제출 직후에는 기록이 늦게 뜰 때가 있다. 몇 번 더 본 뒤에 실패로 판단한다(실패로 잘못 보면 슬롯을 막은 채 다시 제출하게 된다)
            for _ in range(4):
                time.sleep(random.uniform(30, 50))
                st = status(sc["prompt"][:40], m.group(1))
                if st["state"] != "none":
                    break
            log(sc["id"], "after submit", st.get("state"))
            if st["state"] in ("queue", "generating", "done"):
                jobs[sc["id"]] = m.group(1)
                save()
                return m.group(1)
        else:
            log(sc["id"], "submit", (re.findall(r"ABORT[^\n]*", out) or [out[-150:]])[-1])
        if "--cancel" in sys.argv:
            cancel_others()
        time.sleep(random.uniform(12 * 60, 20 * 60))
    return None


for sc in scenes:
    if ONLY and sc["id"] not in ONLY:
        continue
    if os.path.exists(os.path.join(MEDIA, sc["id"] + ".mp4")):
        continue
    key = sc["prompt"][:40]
    url = jobs.get(sc["id"]) or submit(sc)
    if not url:
        log("gave up", sc["id"])
        continue
    t0 = time.time()
    # 한 편에 보통 1시간쯤 걸린다. 그 전에는 들여다보지 않고, 끝날 무렵부터 8~12분마다 본다
    first = jobs.get(sc["id"] + "@checked") is None
    if first:
        time.sleep(random.uniform(50 * 60, 60 * 60))
    while time.time() - t0 < 4 * 3600:
        st = status(key, url)
        if st["state"] == "done" and st.get("videos"):
            if fetch(sc, st["videos"][0]):
                break
        elif st["state"] in ("failed", "slot_busy"):
            log(sc["id"], st["state"], st.get("tail", ""))
            jobs.pop(sc["id"], None)
            save()
            url = submit(sc)
            if not url:
                break
        time.sleep(random.uniform(8 * 60, 12 * 60))
    else:
        log("timeout", sc["id"])
log("all finished")
