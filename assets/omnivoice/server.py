"""Dịch vụ đọc giọng OmniVoice cho Paper Puppet.

App tự chạy file này bằng Python trong thư mục OmniVoice đã cài. Chỉ dùng thư viện chuẩn và những gì OmniVoice đã kéo theo.

    GET  /health                                        {"engine": "omnivoice", "device": "xpu"}
    POST /speak  {"text", "ref_audio" (base64), "ref_text"}   đọc theo đoạn mẫu, trả WAV
    POST /speak  {"text", "instruct"}                         đọc bằng giọng tả bằng chữ, trả WAV

Model OmniVoice có giấy phép CC-BY-NC: không dùng cho video kiếm tiền.
Biến môi trường: HOST, PORT, OMNIVOICE_DEVICE (cuda, xpu, cpu; bỏ trống thì tự chọn).
"""
import base64
import gc
import hashlib
import io
import json
import os
import sys
import threading
import traceback
from collections import OrderedDict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from importlib.util import find_spec

import numpy as np
import soundfile as sf
import torch
from omnivoice import OmniVoice

MODEL = "k2-fsa/OmniVoice"
HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "8101"))
LOCAL = {"127.0.0.1", "localhost"}
MAX_BODY = 30_000_000
KEEP = 16
# Chữ số đọc thành chữ cần num2words; không có thì OmniVoice tự đoán.
READS_NUMBERS = find_spec("num2words") is not None


def choices():
    """Các cách chạy, thử lần lượt tới khi ra tiếng thật. Vài card tính float16 ra toàn số hỏng."""
    wanted = os.environ.get("OMNIVOICE_DEVICE", "").strip()
    if wanted:
        gpu = None if wanted == "cpu" else wanted
    elif torch.cuda.is_available():
        gpu = "cuda"
    elif hasattr(torch, "xpu") and torch.xpu.is_available():
        gpu = "xpu"
    else:
        gpu = None
    return ([(gpu, torch.float16), (gpu, torch.float32)] if gpu else []) + [("cpu", torch.float32)]


def audible(audio):
    return audio.size > 0 and bool(np.isfinite(audio).all()) and float(np.abs(audio).max()) > 1e-3


def free():
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()
    elif hasattr(torch, "xpu") and torch.xpu.is_available():
        torch.xpu.empty_cache()


class Engine:
    def __init__(self):
        self.busy = threading.Lock()
        self.prompts = OrderedDict()
        for device, dtype in choices():
            self.model = None
            free()
            try:
                self.model = OmniVoice.from_pretrained(MODEL, device_map=device, dtype=dtype)
                if audible(self.generate("Xin chào.", instruct="female")):
                    self.device = device
                    print(f"OmniVoice đã sẵn sàng trên {device}, {dtype}", flush=True)
                    return
                print(f"Chạy trên {device} bằng {dtype} không ra tiếng, thử cách khác", file=sys.stderr, flush=True)
            except RuntimeError as e:  # hết bộ nhớ card, hoặc card thiếu phép tính
                print(f"Không chạy được trên {device} bằng {dtype}: {e}", file=sys.stderr, flush=True)
        raise SystemExit("OmniVoice không đọc được trên máy này")

    def generate(self, text, **how):
        out = self.model.generate(text=text, language="vi", normalize_text=READS_NUMBERS, **how)
        return np.asarray(out[0], dtype=np.float32).reshape(-1)

    def prompt(self, data, said):
        """Đoạn mẫu chỉ phải xử lý một lần, các câu sau cùng giọng dùng lại."""
        key = hashlib.sha256(data + b"\0" + said.encode()).hexdigest()
        if key not in self.prompts:
            wave, rate = sf.read(io.BytesIO(data), dtype="float32", always_2d=True)
            self.prompts[key] = self.model.create_voice_clone_prompt((torch.from_numpy(wave.T.copy()), rate), ref_text=said)
            if len(self.prompts) > KEEP:
                self.prompts.popitem(last=False)
        self.prompts.move_to_end(key)
        return self.prompts[key]

    def speak(self, body):
        text = body["text"].strip()
        if body.get("instruct"):
            audio = self.generate(text, instruct=body["instruct"])
        else:
            audio = self.generate(text, voice_clone_prompt=self.prompt(base64.b64decode(body["ref_audio"]), body["ref_text"]))
        if not audible(audio):
            raise RuntimeError("đọc ra toàn im lặng, hãy đọc lại hoặc đổi đoạn mẫu")
        out = io.BytesIO()
        sf.write(out, audio, self.model.sampling_rate, format="WAV", subtype="PCM_16")
        return out.getvalue()


class Handler(BaseHTTPRequestHandler):
    engine = None

    def reply(self, code, data, kind="application/json"):
        if not isinstance(data, bytes):
            data = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("content-type", kind)
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def fail(self, code, message):
        # Thân lời gọi có thể chưa đọc hết, nên không dùng lại kết nối này.
        self.close_connection = True
        self.reply(code, {"error": {"message": message}})

    def allowed(self):
        """Trang web lạ không được mượn trình duyệt để gọi vào đây."""
        host = (self.headers.get("host") or "").rsplit(":", 1)[0]
        return self.headers.get("origin") is None and (HOST not in LOCAL or host in LOCAL)

    def do_GET(self):
        if not self.allowed():
            return self.fail(403, "không được phép")
        if self.path != "/health":
            return self.fail(404, "không có đường dẫn này")
        self.reply(200, {"engine": "omnivoice", "device": self.engine.device})

    def do_POST(self):
        if not self.allowed():
            return self.fail(403, "không được phép")
        if self.path != "/speak":
            return self.fail(404, "không có đường dẫn này")
        size = int(self.headers.get("content-length") or 0)
        if not 0 < size <= MAX_BODY:
            return self.fail(413, "nội dung trống hoặc quá lớn")
        raw = self.rfile.read(size)
        # Mỗi lúc một câu: app nhận 429 thì tự chờ rồi gọi lại.
        if not self.engine.busy.acquire(blocking=False):
            return self.fail(429, "đang đọc câu khác")
        try:
            wav = self.engine.speak(json.loads(raw))
        except (KeyError, ValueError, AttributeError) as e:
            return self.fail(400, f"lời gọi không đúng: {e}")
        except Exception as e:
            traceback.print_exc()
            return self.fail(500, str(e)[:300])
        finally:
            self.engine.busy.release()
        self.reply(200, wav, "audio/wav")

    def log_message(self, *_):
        pass


class Server(ThreadingHTTPServer):
    # Trên Windows, dùng lại địa chỉ nghĩa là hai chương trình cùng chiếm một cổng.
    allow_reuse_address = os.name != "nt"
    daemon_threads = True


if __name__ == "__main__":
    Handler.engine = Engine()
    Server((HOST, PORT), Handler).serve_forever()
