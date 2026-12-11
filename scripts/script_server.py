"""발표 덱을 로컬에서 띄우고, 대본 페이지(/script/)에서 고친 대본을 content.js에 저장한다.

사용: python3 scripts/script_server.py [포트]   (기본 8001)
이 컴퓨터(127.0.0.1)에서만 접속된다.
"""
import json
import os
import re
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "outputs" / "graduate-deck-v3"
CONTENT = ROOT / "content.js"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8001
HOSTS = {f"localhost:{PORT}", f"127.0.0.1:{PORT}"}


def save_note(note_id: str, text: str) -> None:
    """content.js의 notes 블록에서 해당 장표 한 줄만 바꾼다."""
    src = CONTENT.read_text(encoding="utf-8")
    start = src.index("    notes: {\n")
    end = src.index("\n    },", start)
    block = src[start:end]
    line = re.compile(rf'^(      {re.escape(note_id)}: )".*",$', re.M)
    literal = json.dumps(text, ensure_ascii=False)
    block, n = line.subn(lambda m: f"{m.group(1)}{literal},", block)
    if n != 1:
        raise KeyError(note_id)
    tmp = CONTENT.with_suffix(".js.tmp")
    tmp.write_text(src[:start] + block + src[end:], encoding="utf-8")
    os.replace(tmp, CONTENT)


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")  # 저장한 대본이 새로고침에 바로 보이게
        super().end_headers()

    def reply(self, status: int, body: dict) -> None:
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/api/notes":  # 대본 페이지가 저장할 수 있는 서버인지 확인하는 용도
            return self.reply(200, {"writable": True})
        super().do_GET()

    def do_POST(self):
        if self.path != "/api/notes":
            return self.reply(404, {"error": "없는 주소"})
        # 다른 웹사이트가 이 주소로 몰래 쓰지 못하게, 이 페이지에서 온 JSON 요청만 받는다
        host, origin = self.headers.get("Host"), self.headers.get("Origin")
        if host not in HOSTS or origin != f"http://{host}" or self.headers.get_content_type() != "application/json":
            return self.reply(403, {"error": "허용되지 않은 요청"})
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
            note_id, text = body["id"], body["text"].strip()
            if not re.fullmatch(r"\w+", note_id) or not text:
                raise ValueError("빈 대본은 저장하지 않습니다")
            save_note(note_id, text)
        except KeyError as e:
            return self.reply(400, {"error": f"대본을 찾지 못함: {e}"})
        except (ValueError, TypeError, AttributeError) as e:
            return self.reply(400, {"error": str(e)})
        except OSError as e:
            return self.reply(500, {"error": f"파일 저장 실패: {e}"})
        self.reply(200, {"saved": note_id})


if __name__ == "__main__":
    print(f"덱 http://localhost:{PORT}/  ·  대본 http://localhost:{PORT}/script/", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), partial(Handler, directory=str(ROOT))).serve_forever()
