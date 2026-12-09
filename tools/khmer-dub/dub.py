#!/usr/bin/env python3
"""
Khmer dub pipeline for Movieflix trailers.

Pipeline (exactly what the admin "AI Tools" tab describes):
  1. Download a video from another website (yt-dlp) and catch its
     original subtitles (Chinese).
  2. Translate the subtitles from Chinese to Khmer (Google Translate
     via deep-translator).
  3. Speak the Khmer lines with VoxCPM2 (openbmb/VoxCPM2), placed at
     each subtitle's timing.
  4. Mix the Khmer voice track into a trailer-length cut of the video
     with ffmpeg (original audio kept quietly underneath by default).

One-time install (Terminal):
  pip3 install yt-dlp deep-translator voxcpm soundfile numpy
  brew install ffmpeg        # if ffmpeg is missing

Usage:
  python3 dub.py --url "https://www.youtube.com/watch?v=..."
  python3 dub.py --url "https://example.com/movie.mp4" --srt chinese.srt
  python3 dub.py --url "..." --seconds 60 --out my_trailer.mp4

Notes:
  - VoxCPM2 is a 2B-parameter model. A CUDA graphics card is strongly
    recommended; on a plain Mac (CPU/MPS) it works but is slow.
  - VoxCPM2 officially supports 30 languages; Khmer is not in the
    official list, so pronunciation quality may vary.
  - Only download videos you have the right to use.
"""

import argparse
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

SAMPLE_RATE = 48000  # VoxCPM2 output rate

# The Xet download backend in newer huggingface_hub versions can crash
# or hang while fetching large model files ("open() got an unexpected
# keyword argument 'metadata_errors'"). Plain HTTPS downloads always
# work, so disable Xet for everything this tool downloads.
os.environ.setdefault("HF_HUB_DISABLE_XET", "1")


PROGRESS_FILE = None


def progress(step, detail=""):
    if not PROGRESS_FILE:
        return
    try:
        with open(PROGRESS_FILE, "w", encoding="utf-8") as f:
            json.dump({"step": step, "detail": str(detail)}, f)
    except Exception:
        pass


def _load_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def _save_json(path, data):
    try:
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
        os.replace(tmp, path)
    except Exception:
        pass


def find_tool(name):
    """Find an external tool even when PATH is thin (the admin panel
    starts this script from PHP, whose PATH is minimal)."""
    found = shutil.which(name)
    if found:
        return found
    for cand in (f"/opt/homebrew/bin/{name}", f"/usr/local/bin/{name}"):
        if os.path.isfile(cand) and os.access(cand, os.X_OK):
            return cand
    for cand in sorted(glob.glob(os.path.expanduser(f"~/Library/Python/*/bin/{name}"))):
        if os.access(cand, os.X_OK):
            return cand
    return None


def ytdlp_cmd():
    """yt-dlp as a module of this Python if possible, else the binary."""
    try:
        import yt_dlp  # noqa: F401
        return [sys.executable, "-m", "yt_dlp"]
    except Exception:
        pass
    binary = find_tool("yt-dlp")
    if binary:
        return [binary]
    sys.exit("yt-dlp is not installed. In Terminal run: pip3 install yt-dlp")


FFMPEG = find_tool("ffmpeg")
FFPROBE = find_tool("ffprobe")


def run(cmd, **kw):
    print("+", " ".join(str(c) for c in cmd))
    subprocess.run(cmd, check=True, **kw)


def _impersonate_args():
    """Chrome TLS impersonation for yt-dlp, when curl-cffi is installed.
    YouTube's subtitle server rejects plain Python requests."""
    try:
        import curl_cffi  # noqa: F401
        return ["--impersonate", "chrome"]
    except Exception:
        return []


def _routes():
    """Download routes, best first. The android/ios player worked when
    the web players were blocked, so it goes first."""
    attempts = [
        ("android/ios app player", ["--extractor-args", "youtube:player_client=android,ios"]),
        ("plain", []),
        ("embedded player", ["--extractor-args", "youtube:player_client=web_embedded,mweb"]),
    ]
    for cookies_file in (os.path.expanduser("~/cookies.txt"),
                         os.path.expanduser("~/Downloads/cookies.txt")):
        if os.path.isfile(cookies_file):
            attempts.append(("cookies.txt file", ["--cookies", cookies_file]))
            break
    attempts += [
        ("brave cookies", ["--cookies-from-browser", "brave"]),
        ("chrome cookies", ["--cookies-from-browser", "chrome"]),
        ("safari cookies", ["--cookies-from-browser", "safari"]),
    ]
    return attempts


def _try(cmd):
    print("+", " ".join(str(c) for c in cmd))
    return subprocess.run(cmd).returncode


def pot_provider_active():
    """Is the bgutil PO Token provider server running on this Mac?
    (Optional Docker helper that helps YouTube downloads pass the
    'confirm you are not a bot' check - no account or cookies needed.)"""
    import socket
    try:
        with socket.create_connection(("127.0.0.1", 4416), timeout=1):
            return True
    except OSError:
        return False


def _download_whisper_model(model_size):
    """Download a faster-whisper model with plain HTTPS, file by file,
    into ~/.cache/khmer-whisper/<size> - no Hugging Face library code
    involved, so a broken hub/xet version cannot stop it. Returns the
    model folder."""
    repo = model_size if "/" in model_size else f"Systran/faster-whisper-{model_size}"
    dest = os.path.join(os.path.expanduser("~/.cache/khmer-whisper"),
                        model_size.replace("/", "-"))
    os.makedirs(dest, exist_ok=True)
    required = ["config.json", "model.bin", "tokenizer.json"]
    optional = ["vocabulary.txt", "vocabulary.json", "preprocessor_config.json"]
    for name in required + optional:
        path = os.path.join(dest, name)
        if os.path.isfile(path) and os.path.getsize(path) > 0:
            continue
        url = f"https://huggingface.co/{repo}/resolve/main/{name}"
        print(f"Downloading the speech model file {name} ...")
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "khmer-dub"})
            with urllib.request.urlopen(req) as resp, open(path + ".part", "wb") as f:
                total = int(resp.headers.get("Content-Length") or 0)
                got = 0
                last_print = 0
                while True:
                    chunk = resp.read(1024 * 1024)
                    if not chunk:
                        break
                    f.write(chunk)
                    got += len(chunk)
                    if total and got - last_print >= 128 * 1024 * 1024:
                        last_print = got
                        print(f"  {name}: {got * 100 // total}%")
            os.replace(path + ".part", path)
        except Exception as e:
            try:
                os.remove(path + ".part")
            except OSError:
                pass
            if name in required:
                raise RuntimeError(f"Could not download the speech model file {name}: {e}")
            # Optional files (vocabulary etc.) are fine to miss.
    return dest


def load_whisper(model_size):
    """Load faster-whisper, with a plain-HTTPS fallback if the
    Hugging Face download path fails for any reason."""
    from faster_whisper import WhisperModel
    try:
        return WhisperModel(model_size, device="cpu", compute_type="int8")
    except Exception as e:
        print(f"Speech model download via the library failed ({e}); "
              "downloading it directly instead...")
        local = _download_whisper_model(model_size)
        return WhisperModel(local, device="cpu", compute_type="int8")


def transcribe_audio(video_path, work, lang, model_size="medium", limit_seconds=None):
    """No subtitles anywhere: listen to the sound and make them
    (faster-whisper speech-to-text). Returns the .srt path."""
    try:
        from faster_whisper import WhisperModel  # noqa: F401
    except ImportError:
        sys.exit("This video has no subtitles, so the tool must listen to "
                 "the sound - that needs one more install. In Terminal run: "
                 "/opt/homebrew/bin/python3.13 -m pip install "
                 "--break-system-packages faster-whisper "
                 "- then run it again.")
    if not FFMPEG:
        sys.exit("ffmpeg is not installed. In Terminal run: brew install ffmpeg")
    progress("downloading", "speech-to-text: extracting the sound")
    audio = os.path.join(work, "audio16k.wav")
    cmd = [FFMPEG, "-y", "-i", video_path]
    if limit_seconds:
        cmd += ["-t", str(limit_seconds)]
    cmd += ["-vn", "-ac", "1", "-ar", "16000", audio]
    run(cmd)
    print(f"Listening to the sound and writing subtitles (Whisper {model_size}) - "
          "the first time downloads the speech model, and long videos take a while...")
    progress("downloading", "speech-to-text: listening")
    model = load_whisper(model_size)
    # Feed the sound as raw samples, NOT as a file path: faster-whisper
    # decodes file paths with PyAV, and mismatched PyAV versions crash
    # there ("open() got an unexpected keyword argument
    # 'metadata_errors'"). Reading the WAV with soundfile (already a
    # dependency) skips PyAV entirely.
    import soundfile as sf
    samples, _sr = sf.read(audio, dtype="float32")
    if samples.ndim > 1:
        samples = samples[:, 0]
    segments, _info = model.transcribe(
        samples, language=("zh" if lang == "zh" else "en"), vad_filter=True,
        word_timestamps=True)

    # Rebuild the cues from the WORD timings. Raw Whisper segments can
    # run for minutes (one 127-second segment happened in practice):
    # every line inside such a segment then gets spoken at its start,
    # so the voice drifts seconds away from the picture. Word timings
    # keep every cue within a few seconds of the real speech.
    raw_cues = []
    for seg in segments:
        words = getattr(seg, "words", None) or []
        if words:
            cur = []
            for w in words:
                cur.append(w)
                dur = cur[-1].end - cur[0].start
                ends_sentence = (w.word or "").strip().endswith(
                    (".", "?", "!", "。", "？", "！"))
                if dur >= 6.0 or (dur >= 2.5 and ends_sentence):
                    raw_cues.append((cur[0].start, cur[-1].end,
                                     "".join(x.word for x in cur).strip()))
                    cur = []
            if cur:
                raw_cues.append((cur[0].start, cur[-1].end,
                                 "".join(x.word for x in cur).strip()))
        else:
            text_seg = (seg.text or "").strip()
            if not text_seg:
                continue
            span = seg.end - seg.start
            if span <= 8:
                raw_cues.append((seg.start, seg.end, text_seg))
            else:
                # No word timings: split the text into <=8s slices by
                # character count - rough, but never minutes-long.
                import math
                parts = max(1, math.ceil(span / 8.0))
                per = max(1, math.ceil(len(text_seg) / parts))
                for k in range(parts):
                    piece = text_seg[k * per:(k + 1) * per].strip()
                    if piece:
                        raw_cues.append((seg.start + span * k / parts,
                                         seg.start + span * (k + 1) / parts,
                                         piece))
    raw_cues = [c for c in raw_cues if c[2]]

    def ts(sec):
        ms = int(round(sec * 1000))
        h, ms = divmod(ms, 3600000)
        m, ms = divmod(ms, 60000)
        s2, ms = divmod(ms, 1000)
        return f"{h:02d}:{m:02d}:{s2:02d},{ms:03d}"

    srt_path = os.path.join(work, "transcribed.srt")
    n = 0
    with open(srt_path, "w", encoding="utf-8") as f:
        for (cue_start, cue_end, text) in raw_cues:
            n += 1
            f.write(f"{n}\n{ts(cue_start)} --> {ts(cue_end)}\n{text}\n\n")
            if n % 50 == 0:
                print(f"  ...{n} subtitle lines so far")
                progress("downloading", f"speech-to-text: {n} lines")
    if n == 0:
        sys.exit("Speech-to-text found no speech in this video.")
    print(f"Speech-to-text made {n} subtitle lines.")
    return srt_path


def download_video(url, work, quality=1080):
    """Download just the video file, trying each route in turn."""
    if quality and quality > 0:
        fmt = f"bv*[height<={quality}]+ba/b[height<={quality}]/bv*+ba/b"
        print(f"Video quality: up to {quality}p")
    else:
        fmt = "bv*+ba/b"
        print("Video quality: best available")
    base = ytdlp_cmd() + _impersonate_args() + [
        "--sleep-requests", "1",
        "-f", fmt,
        "--merge-output-format", "mp4",
        "-o", os.path.join(work, "video.%(ext)s"),
    ]
    # yt-dlp needs ffmpeg to merge the separate picture and sound
    # files YouTube serves, but it only looks on PATH - and the admin
    # panel starts this script with a bare PATH that has no ffmpeg in
    # it. Without this flag the merge silently never happens and the
    # download comes back as two files (one sound-only). Point yt-dlp
    # at the ffmpeg this script already found.
    if FFMPEG:
        base += ["--ffmpeg-location", os.path.dirname(FFMPEG)]
    for label, extra in _routes():
        if _try(base + extra + [url]) == 0:
            picked = _pick_downloaded_video(work)
            if picked:
                return picked
            print("The download came back without a usable video file "
                  "(sound only, or picture and sound in separate files "
                  "that could not be joined) - trying the next route...")
        for f in glob.glob(os.path.join(work, "video.*")):
            if f.endswith((".srt", ".vtt")):
                continue
            try:
                os.remove(f)
            except OSError:
                pass
        print(f"The {label} route did not work - trying the next one...")
    sys.exit("The download failed - the site blocked every route, or every "
             "download came back without a picture. Wait a few minutes and "
             "try again, or use a direct video file link.")


def download_subtitles(url, work, sub_langs):
    """Download just the subtitle file. YouTube rate-limits subtitle
    requests (HTTP 429), so retry all routes a few times with pauses."""
    base = ytdlp_cmd() + _impersonate_args() + [
        "--sleep-requests", "1",
        "--skip-download",
        "--write-subs", "--write-auto-subs",
        "--sub-langs", sub_langs,
        "--sub-format", "srt/vtt/best",
        "--convert-subs", "srt",
        "-o", os.path.join(work, "video.%(ext)s"),
    ]
    # Same as the download: --convert-subs needs ffmpeg, and yt-dlp
    # only finds it on PATH (see download_video).
    if FFMPEG:
        base += ["--ffmpeg-location", os.path.dirname(FFMPEG)]
    # Subtitles: use only the routes that can work on this Mac (the
    # browser-cookie routes always fail here and just add requests).
    # Fewer, slower attempts - hammering the caption endpoint is what
    # turns a short rate-limit into a long one.
    routes = _routes()[:4]
    for round_no in range(2):
        for label, extra in routes:
            _try(base + extra + [url])
            if any(os.path.getsize(f) > 10 for f in glob.glob(os.path.join(work, "*.srt"))):
                return True
        if round_no < 1:
            print("Subtitle download was rate-limited - waiting 60 seconds, then trying again...")
            progress("downloading", "subtitle rate-limited, retrying")
            time.sleep(60)
    return False


TRANSLATE_ERRORS = {}


def translate_to_khmer(text, src_code):
    """Translate one line to Khmer, trying three independent routes in
    order: Google's gtx endpoint, deep-translator's GoogleTranslator,
    Microsoft Translator, and MyMemory. Returns None if all
    fail; the first error from each route is kept in TRANSLATE_ERRORS."""
    import urllib.parse
    import urllib.request

    def t_gtx():
        q = urllib.parse.quote(text)
        url = ("https://translate.googleapis.com/translate_a/single"
               f"?client=gtx&sl={src_code}&tl=km&dt=t&q={q}")
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=20) as r:
            data = json.load(r)
        out = "".join(seg[0] for seg in data[0] if seg and seg[0])
        return out or None

    def t_deep():
        from deep_translator import GoogleTranslator
        if not hasattr(t_deep, "_tr"):
            t_deep._tr = GoogleTranslator(source=src_code, target="km")
        return t_deep._tr.translate(text) or None

    def t_microsoft():
        ms_src = "zh-Hans" if src_code == "zh-CN" else src_code
        if not hasattr(t_microsoft, "_token"):
            req = urllib.request.Request("https://edge.microsoft.com/translate/auth",
                                         headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=20) as r:
                t_microsoft._token = r.read().decode()
        body = json.dumps([{"Text": text}]).encode()
        url = ("https://api-edge.cognitive.microsofttranslator.com/translate"
               f"?from={ms_src}&to=km&api-version=3.0")
        req = urllib.request.Request(url, data=body, headers={
            "Authorization": "Bearer " + t_microsoft._token,
            "Content-Type": "application/json",
            "User-Agent": "Mozilla/5.0"})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                data = json.load(r)
        except Exception:
            if hasattr(t_microsoft, "_token"):
                del t_microsoft._token  # stale token - refetch next line
            raise
        out = data[0]["translations"][0]["text"]
        return out or None

    def t_mymemory():
        q = urllib.parse.quote(text)
        pair = urllib.parse.quote(src_code) + "|km"
        url = f"https://api.mymemory.translated.net/get?q={q}&langpair={pair}"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=20) as r:
            data = json.load(r)
        out = (data.get("responseData") or {}).get("translatedText")
        if out and out.strip().lower() != text.strip().lower():
            return out
        return None

    for name, fn in (("google-gtx", t_gtx), ("google-deep", t_deep), ("microsoft", t_microsoft), ("mymemory", t_mymemory)):
        try:
            result = fn()
            if result:
                return result
        except Exception as e:
            TRANSLATE_ERRORS.setdefault(name, e)
    return None


def parse_srt(path):
    """Return a list of {start, end, text} in seconds."""
    raw = open(path, encoding="utf-8-sig").read()
    cues = []
    for block in re.split(r"\n\s*\n", raw.strip()):
        lines = [l.strip() for l in block.splitlines() if l.strip()]
        t_idx = next((i for i, l in enumerate(lines) if "-->" in l), None)
        if t_idx is None:
            continue
        def to_sec(ts):
            ts = ts.replace(",", ".")
            h, m, rest = ts.split(":")
            return int(h) * 3600 + int(m) * 60 + float(rest)
        start_s, end_s = [x.strip() for x in lines[t_idx].split("-->")]
        text = " ".join(lines[t_idx + 1:])
        if text:
            cues.append({"start": to_sec(start_s), "end": to_sec(end_s), "text": text})
    return cues


def run_pipeline():
    ap = argparse.ArgumentParser(description="Make a Khmer-voiced trailer.")
    ap.add_argument("--url", default=None, help="Video page (YouTube, Bilibili, ...) or a direct video file link")
    ap.add_argument("--file", default=None, help="A video file already on this computer (no download)")
    ap.add_argument("--audio", default=None, help="An AUDIO file on this computer: translate its speech to a Khmer voice audio file (no video)")
    ap.add_argument("--asr-model", default="medium", help="Whisper model for speech-to-text when a video has no subtitles (tiny, base, small, medium, large-v3)")
    ap.add_argument("--srt", default=None, help="Chinese subtitle .srt file (skip if the site provides subtitles)")
    ap.add_argument("--seconds", type=int, default=90, help="Trailer length in seconds (default 90)")
    ap.add_argument("--full", action="store_true", help="Dub the whole video: the length follows the video itself")
    ap.add_argument("--lang", choices=["zh", "en"], default="zh", help="Original subtitle language of the video: zh (Chinese) or en (English)")
    ap.add_argument("--quality", type=int, default=1080, help="Max video height in pixels (2160=4K, 1440, 1080, 720, 480; 0 = best available)")
    ap.add_argument("--out", default="trailer_khmer.mp4", help="Output file (default trailer_khmer.mp4)")
    ap.add_argument("--replace-audio", action="store_true", help="Replace the original audio instead of mixing it quietly underneath")
    ap.add_argument("--progress", default=None, help="Write JSON progress to this file (used by the admin panel)")
    args = ap.parse_args()
    if not args.url and not args.file and not args.audio:
        ap.error("give --url, --file or --audio")

    global PROGRESS_FILE
    PROGRESS_FILE = args.progress

    # Long-video resume files, in a fixed folder keyed by the video URL
    # (NOT in the temp work dir, which is deleted, and NOT next to the
    # output, which the admin panel puts in a new job folder on every
    # Start): if a 1-8 hour job is interrupted (Mac sleeps, Terminal
    # closed, crash), running the same video again - Start button or
    # Terminal - picks up where it stopped instead of starting over.
    # Deleted automatically when the mix succeeds.
    resume_key = hashlib.sha1(f"{args.url or args.file or args.audio}|{args.lang}".encode()).hexdigest()[:16]
    resume_dir = os.path.expanduser(f"~/.khmer-dub-resume/{resume_key}")
    os.makedirs(resume_dir, exist_ok=True)
    state_path = os.path.join(resume_dir, "state.json")
    dub_wav_path = os.path.join(resume_dir, "dub.wav")
    ref_path = os.path.join(resume_dir, "reference.wav")
    resume_state = _load_json(state_path) or {}
    # A stale state from a different video must not be reused.
    if resume_state.get("key") != resume_key:
        resume_state = {}

    work = tempfile.mkdtemp(prefix="khmer-dub-")
    print("Working in", work)

    # ---- 0. Translation check (fail fast, before spending downloads) --
    src_code = "en" if args.lang == "en" else "zh-CN"
    probe = "Hello, how are you?" if args.lang == "en" else "你好,最近怎么样?"
    if not translate_to_khmer(probe, src_code):
        detail = "; ".join(f"{k}: {v}" for k, v in TRANSLATE_ERRORS.items()) or "no response"
        sys.exit(f"Translation to Khmer is not working right now ({detail}). "
                 "Nothing was downloaded - wait a few minutes and try again.")
    print("Translation check: OK")

    # ---- 1. Get the video + catch its subtitles -------------------------
    progress("downloading")
    if args.audio:
        # Audio translator: an audio file in, a Khmer voice audio out.
        # The speech is transcribed (there are no subtitles in audio),
        # then the normal translate + voice steps take over.
        if not os.path.isfile(args.audio):
            sys.exit(f"Audio file not found: {args.audio}")
        video = args.audio
        print("Using your audio file:", video)
        if not args.srt:
            args.srt = transcribe_audio(video, work, args.lang, args.asr_model, None)
    elif args.file:
        # The user's own video file: nothing to download.
        if not os.path.isfile(args.file):
            sys.exit(f"Video file not found: {args.file}")
        video = args.file
        print("Using your video file:", video)
        if not args.srt:
            sibling = os.path.splitext(args.file)[0] + ".srt"
            if os.path.isfile(sibling):
                args.srt = sibling
                print("Found the subtitle file next to the video:", sibling)
        if not args.srt:
            args.srt = transcribe_audio(video, work, args.lang, args.asr_model,
                                        None if args.full else args.seconds)
    else:
        print("PO token provider:", "active" if pot_provider_active() else "not running")
        sub_langs = "en,en-US,en-GB,en-orig,en.*" if args.lang == "en" else "zh-Hans,zh-Hant,zh,zh-CN,zh-TW"
        video = download_video(args.url, work, args.quality)
        if not args.srt:
            ok = download_subtitles(args.url, work, sub_langs)
            if not ok:
                other = "zh" if args.lang == "en" else "en"
                other_langs = ("en,en-US,en-GB,en-orig,en.*" if other == "en"
                               else "zh-Hans,zh-Hant,zh,zh-CN,zh-TW")
                print("No subtitles in the chosen language - trying "
                      + ("English" if other == "en" else "Chinese") + " subtitles instead...")
                progress("downloading", "trying the other subtitle language")
                ok = download_subtitles(args.url, work, other_langs)
                if ok:
                    args.lang = other
                    src_code = "en" if other == "en" else "zh-CN"
            if not ok:
                print("No subtitles could be downloaded - making them from "
                      "the sound instead (speech-to-text)...")
                progress("downloading", "speech-to-text (no subtitles)")
                args.srt = transcribe_audio(video, work, args.lang, args.asr_model,
                                            None if args.full else args.seconds)

    srt_path = args.srt
    if not srt_path:
        subs = sorted(f for f in glob.glob(os.path.join(work, "*.srt"))
                      if os.path.getsize(f) > 10)
        if not subs:
            label = "English" if args.lang == "en" else "Chinese"
            sys.exit(f"No {label} subtitles were found for this video. "
                     "Download the subtitle yourself and pass it with --srt.")
        srt_path = subs[0]
    print("Subtitle file:", srt_path)

    # ---- Full mode: the length follows the video itself -----------------
    if args.full or args.audio:
        dur = probe_duration(video)
        if not dur:
            sys.exit("Could not read the video length. Try a trailer length instead.")
        args.seconds = int(dur) + 1
        print(f"Full video mode: {int(dur)} seconds.")
        progress("cutting", f"full video, {int(dur)}s")

    # ---- Cut the trailer ----------------------------------------------
    trailer = None
    progress("cutting")
    if not FFMPEG:
        sys.exit("ffmpeg is not installed. In Terminal run: brew install ffmpeg")
    if args.audio:
        pass  # No video: nothing to cut, the voice track is the product.
    elif args.full:
        trailer = os.path.join(work, "trailer_src.mp4")
        # Long videos (1-8 hours): do NOT re-encode - that would burn
        # hours of CPU for nothing. Remux with stream copy instead, and
        # re-encode only if the copy fails (odd container/codec).
        print("Full video: keeping the original quality (no re-encode)...")
        res = subprocess.run([FFMPEG, "-y", "-i", video, "-c", "copy", trailer],
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if res.returncode != 0 or not os.path.isfile(trailer):
            run([FFMPEG, "-y", "-i", video, "-c:v", "libx264", "-c:a", "aac", trailer])
    else:
        trailer = os.path.join(work, "trailer_src.mp4")
        run([FFMPEG, "-y", "-i", video, "-t", str(args.seconds),
             "-c:v", "libx264", "-c:a", "aac", trailer])

    cues = [c for c in parse_srt(srt_path) if c["start"] < args.seconds]
    if not cues:
        sys.exit("The subtitle has no lines inside the trailer length.")
    print(f"{len(cues)} subtitle lines in the trailer.")

    # ---- 2. Translate Chinese/English -> Khmer ---------------------------
    # Resume: lines already translated in an earlier interrupted run
    # (same video, same cues) are reused, not translated again.
    saved_km = {}
    for sc in resume_state.get("cues") or []:
        saved_km[(sc.get("start"), sc.get("text"))] = sc.get("km")
    failures = 0
    for i, cue in enumerate(cues, 1):
        if saved_km.get((cue["start"], cue["text"])):
            cue["km"] = saved_km[(cue["start"], cue["text"])]
            print(f"[{i}/{len(cues)}] (resumed) {cue['text']}  ->  {cue['km']}")
            progress("translating", f"{i}/{len(cues)} (resumed)")
            continue
        translated = None
        for attempt in range(2):
            translated = translate_to_khmer(cue["text"], src_code)
            if translated:
                break
            time.sleep(3)
        if translated:
            cue["km"] = translated
        else:
            failures += 1
            cue["km"] = cue["text"]
        print(f"[{i}/{len(cues)}] {cue['text']}  ->  {cue['km']}")
        progress("translating", f"{i}/{len(cues)}")
    # Save the translated cues now, so a later interruption does not
    # lose the translation work either.
    _save_json(state_path, {"key": resume_key, "total": int(args.seconds),
                            "cues": cues, "done": resume_state.get("done") or [],
                            "ref_done": bool(resume_state.get("ref_done"))})
    if failures == len(cues):
        detail = "; ".join(f"{k}: {v}" for k, v in TRANSLATE_ERRORS.items()) or "no response"
        sys.exit(f"Translation to Khmer failed for every line ({detail}). "
                 "Wait a few minutes and try again.")
    if failures:
        print(f"Warning: {failures}/{len(cues)} lines could not be translated and stay in the original language.")

    # Save the Khmer subtitle next to the output, for the admin tab.
    khmer_srt = os.path.splitext(args.out)[0] + "_khmer.srt"
    def fmt(ts):
        h = int(ts // 3600); m = int((ts % 3600) // 60); s = ts % 60
        return f"{h:02d}:{m:02d}:{s:06.3f}".replace(".", ",")
    with open(khmer_srt, "w", encoding="utf-8") as f:
        for i, cue in enumerate(cues, 1):
            f.write(f"{i}\n{fmt(cue['start'])} --> {fmt(cue['end'])}\n{cue['km']}\n\n")
    print("Khmer subtitle saved:", khmer_srt)

    # ---- Who is speaking: a man or a woman, line by line ---------------
    # Listen to each line of the ORIGINAL sound and measure the voice
    # pitch: men speak low, women speak high. Every line is tagged
    # cue["voice"] so the speaking step clones ONE male Khmer voice
    # for the men's lines and ONE female Khmer voice for the women's
    # lines, matched to the characters in the video.
    progress("speaking", "listening to who speaks each line (man or woman)")
    import numpy as _np
    import soundfile as _sf

    def estimate_pitch(samples, sr=16000):
        frame = int(0.04 * sr)
        hop = int(0.02 * sr)
        lo = max(1, sr // 400)
        hi = sr // 60
        f0s = []
        for off in range(0, max(0, len(samples) - frame), hop):
            seg = samples[off:off + frame].astype(_np.float64)
            if float(_np.sqrt(_np.mean(seg ** 2))) < 0.02:
                continue
            seg = seg - seg.mean()
            ac = _np.correlate(seg, seg, "full")[frame - 1:]
            if ac[0] <= 0:
                continue
            lag = int(_np.argmax(ac[lo:hi])) + lo
            if ac[lag] / ac[0] < 0.45:
                continue
            f0s.append(sr / lag)
        if len(f0s) < 2:
            return None
        return float(_np.median(f0s))

    try:
        classify_wav = os.path.join(work, "classify.wav")
        run([FFMPEG, "-y", "-i", video, "-vn", "-ac", "1", "-ar", "16000",
             "-t", str(args.seconds), classify_wav])
        labels = []
        with _sf.SoundFile(classify_wav) as cf:
            sr_c = cf.samplerate
            for cue in cues:
                cf.seek(int(cue["start"] * sr_c))
                n = int((cue["end"] - cue["start"]) * sr_c)
                samples = cf.read(n, dtype="float32")
                if getattr(samples, "ndim", 1) > 1:
                    samples = samples.mean(axis=1)
                pitch = (estimate_pitch(samples, sr_c)
                         if len(samples) > int(0.1 * sr_c) else None)
                labels.append(None if pitch is None
                              else ("male" if pitch < 165 else "female"))
        known = [j for j, lab in enumerate(labels) if lab]
        for j in range(len(cues)):
            if labels[j] is None and known:
                labels[j] = labels[min(known, key=lambda k: abs(k - j))]
            cues[j]["voice"] = labels[j] or "male"
        n_male = sum(1 for c in cues if c["voice"] == "male")
        print(f"Speakers: {n_male} lines sound male, "
              f"{len(cues) - n_male} lines sound female - each side gets "
              "its own Khmer voice.")
    except Exception as e:
        print("Speaker check failed, using one voice for all lines:", e)
        for cue in cues:
            cue["voice"] = "male"

    # ---- 3. VoxCPM2 speaks the Khmer lines ------------------------------
    import numpy as np
    import soundfile as sf
    from voxcpm import VoxCPM

    progress("speaking", "loading the voice model")
    print("Loading VoxCPM2 (first run downloads the model)...")
    model = VoxCPM.from_pretrained("openbmb/VoxCPM2", load_denoiser=False)

    total = int(args.seconds * SAMPLE_RATE)
    # The voice track lives next to the output, not in the temp dir,
    # so it survives an interrupted run and can be resumed.
    dub_wav = dub_wav_path

    # Resume only if the saved state really belongs to this same video
    # (same cue list and same length); otherwise start the voice fresh.
    old_cues = resume_state.get("cues") or []
    cues_match = (len(old_cues) == len(cues) and all(
        old_cues[j].get("start") == cues[j]["start"]
        and old_cues[j].get("text") == cues[j]["text"]
        for j in range(len(cues))))
    resume_voice = bool(
        cues_match and resume_state.get("total") == int(args.seconds)
        and resume_state.get("voice_scheme") == 2
        and os.path.isfile(dub_wav)
        and (resume_state.get("done") or resume_state.get("refs_done")))
    done = set(resume_state.get("done") or []) if resume_voice else set()
    if resume_voice:
        print(f"Resuming voice: {len(done)}/{len(cues)} lines already spoken, "
              "skipping them.")
    elif os.path.isfile(dub_wav):
        try:
            os.remove(dub_wav)
        except OSError:
            pass

    # The voice track is written straight to disk, cue by cue (seek +
    # write; unwritten gaps stay silent). An in-memory track for an
    # 8-hour video would need ~5.5 GB of RAM - this way memory stays
    # flat at any video length.
    if resume_voice:
        track_file = sf.SoundFile(dub_wav, "r+")
    else:
        track_file = sf.SoundFile(dub_wav, "w", samplerate=SAMPLE_RATE,
                                  channels=1, subtype="PCM_16")

    # A line may use the silence up to the NEXT line's start (not just
    # its own subtitle window), so speech is not cut off mid-word.
    cue_limits = [(cues[j + 1]["start"] if j + 1 < len(cues) else float(args.seconds))
                  for j in range(len(cues))]

    def place(i, cue, wav, limit=None):
        wav = np.asarray(wav, dtype=np.float32).reshape(-1)
        # Smooth, even sound: level every line to the same loudness
        # (the model makes some lines loud and some quiet), cap the
        # peaks, and fade each line's edges so lines join without
        # clicks or pops.
        if len(wav):
            rms = float(np.sqrt(np.mean(wav ** 2)))
            if rms > 1e-4:
                wav = wav * (0.18 / rms)
                peak = float(np.max(np.abs(wav)))
                if peak > 0.95:
                    wav = wav * (0.95 / peak)
            fade = min(int(0.04 * SAMPLE_RATE), len(wav) // 2)
            if fade > 0:
                ramp = np.linspace(0.0, 1.0, fade, dtype=np.float32)
                wav[:fade] = wav[:fade] * ramp
                wav[-fade:] = wav[-fade:] * ramp[::-1]
        start = int(cue["start"] * SAMPLE_RATE)
        end = min(int((limit if limit is not None else cue["end"]) * SAMPLE_RATE), total)
        room = max(0, end - start)
        clip = wav[:room] if len(wav) > room else wav
        if len(clip):
            track_file.seek(start)
            track_file.write(clip)
        print(f"[{i}/{len(cues)}] voice at {cue['start']:.1f}s")
        progress("speaking", f"{i}/{len(cues)}")
        return wav

    est = max(1, round(len(cues) * 25 / 60))
    print(f"Voice step: {len(cues)} lines - roughly {est} minutes on this Mac...")

    refs_done = dict(resume_state.get("refs_done") or {}) if resume_voice else {}

    def save_voice_state():
        _save_json(state_path, {"key": resume_key, "total": int(args.seconds),
                                "cues": cues, "done": sorted(done),
                                "voice_scheme": 2, "refs_done": refs_done})

    def eta_text(done_count, started_at):
        made = max(1, done_count)
        avg = (time.time() - started_at) / made
        left = max(0, (len(cues) - len(done)) * avg)
        if left < 60:
            return f"~{int(left)}s left"
        if left < 3600:
            return f"~{int(left // 60)} min left"
        return f"~{left / 3600:.1f} h left"

    # One voice per character side: for each group (men / women),
    # speak its longest line first, save it as that group's reference,
    # then clone that same voice for the group's other lines. (With no
    # shared reference, the model invents a new speaker per line.)
    groups = {}
    for j, c in enumerate(cues):
        groups.setdefault(c.get("voice") or "male", []).append(j)
    references = {}
    voice_t0 = time.time()
    voice_made = 0
    for gname, idxs in groups.items():
        g_ref = os.path.join(resume_dir, f"reference_{gname}.wav")
        references[gname] = g_ref
        # A saved voice profile wins: if the user has given a voice to
        # copy (a reference clip in ~/.khmer-dub-voices/<gender>.wav,
        # taken from a video whose sound they like), every line of
        # this gender is cloned from THAT voice instead.
        profile = os.path.expanduser(f"~/.khmer-dub-voices/{gname}.wav")
        if os.path.isfile(profile):
            references[gname] = profile
            refs_done[gname] = True
            print(f"Using your saved {gname} voice for the {gname} lines "
                  "- cloned from your reference clip.")
            continue
        ref_j = max(idxs, key=lambda j: len(cues[j]["km"]))
        if ref_j in done and refs_done.get(gname) and os.path.isfile(g_ref):
            print(f"Resuming: the {gname} voice was already cloned from "
                  f"line {ref_j + 1}, reusing it.")
            continue
        print(f"Choosing the {gname} voice from line {ref_j + 1} (the "
              f"longest {gname} line), then cloning it for the other "
              f"{gname} lines...")
        ref_wav = place(ref_j + 1, cues[ref_j], model.generate(
            text=cues[ref_j]["km"], cfg_value=2.0, inference_timesteps=20),
            limit=cue_limits[ref_j])
        sf.write(g_ref, ref_wav, SAMPLE_RATE)
        done.add(ref_j)
        refs_done[gname] = True
        voice_made += 1
        save_voice_state()

    for i, cue in enumerate(cues, 1):
        if (i - 1) in done:
            continue
        wav = model.generate(text=cue["km"], cfg_value=2.0,
                             inference_timesteps=20,
                             reference_wav_path=references[cue.get("voice") or "male"])
        place(i, cue, wav, limit=cue_limits[i - 1])
        done.add(i - 1)
        voice_made += 1
        save_voice_state()
        progress("speaking", f"{len(done)}/{len(cues)} · "
                 f"{eta_text(voice_made, voice_t0)}")

    # Pad with silence to the exact video length, then close.
    if total > 1:
        track_file.seek(total - 1)
        track_file.write(np.zeros(1, dtype=np.float32))
    track_file.close()

    # ---- 4. Mix into the trailer / export the audio --------------------
    progress("mixing")
    if args.audio:
        # Audio translator: the Khmer voice track IS the product.
        run([FFMPEG, "-y", "-i", dub_wav, args.out])
    else:
        # Music stays, original voices go: the background is the
        # video's own sound ducked down under every line (music and
        # effects remain, chatter is covered), with the Khmer voice
        # on top at full volume. If the video has no sound, or the
        # background build fails, the Khmer voice plays alone.
        # Plain-language guard: a sound-only file has no picture to
        # map, so ffmpeg would die here with a cryptic "Invalid
        # argument" (exit 234). Say so plainly instead.
        if not has_video(trailer):
            sys.exit("The video file has sound but no picture, so there "
                     "is nothing to attach the Khmer voice to. Try a "
                     "different video link.")
        bg = None
        if has_audio(trailer):
            progress("mixing", "keeping the music, removing the original voices")
            try:
                bg = make_ducked_background(trailer, cues, work)
            except Exception as e:
                print("Background build failed, using the Khmer voice alone:", e)
                bg = None
        if bg:
            run([FFMPEG, "-y", "-i", trailer, "-i", bg, "-i", dub_wav,
                 "-filter_complex", "[1:a][2:a]amix=inputs=2:duration=first:normalize=0[a]",
                 "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-shortest", args.out])
        else:
            run([FFMPEG, "-y", "-i", trailer, "-i", dub_wav,
                 "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-shortest", args.out])
    print("Done:", args.out)
    # Finished - the resume files are no longer needed.
    for p in (state_path, dub_wav_path, ref_path):
        try:
            os.remove(p)
        except OSError:
            pass
    progress("done", os.path.abspath(args.out))


def make_ducked_background(trailer, cues, work):
    """Build the background track: the video's own sound with the
    original VOICES removed, so the music and effects stay but every
    line of chatter is replaced by the Khmer voice. Two layers:
    (1) a vocal cut - dialogue is mixed in the center of a stereo
    track, so subtracting the channels cancels the voices while the
    wide music survives; skipped when the source is near-mono (the
    cut would kill the music too, detected by an RMS probe);
    (2) ducking - the background also drops to near zero around
    every subtitle line (padded, to catch speech the subtitles
    start late or end early), which covers reverb tails the cut
    leaves behind. Streams in 10-second blocks (flat memory at any
    video length). Returns the bg wav path, or None on failure -
    the caller then falls back to the Khmer voice alone."""
    import numpy as np
    import soundfile as sf

    LOW = 0.03    # background level while a Khmer line is speaking
    RAMP = 0.25   # seconds to fade down / up around each line
    PAD = 0.4     # extra duck time before and after each line
    src = os.path.join(work, "bg_src.wav")
    out = os.path.join(work, "bg_ducked.wav")
    run([FFMPEG, "-y", "-i", trailer, "-vn", "-ac", "2", "-ar", "48000", src])

    def rms_of(path):
        total, count = 0.0, 0
        with sf.SoundFile(path) as f:
            while True:
                block = f.read(48000 * 10, dtype="float32")
                if len(block) == 0:
                    break
                total += float((block.astype(np.float64) ** 2).sum())
                count += block.size
        return (total / max(count, 1)) ** 0.5

    bed = src
    karaoke = os.path.join(work, "bg_novoice.wav")
    try:
        run([FFMPEG, "-y", "-i", src, "-af",
             "pan=stereo|c0=c0-c1|c1=c0-c1", karaoke])
        src_rms = rms_of(src)
        if src_rms > 0 and rms_of(karaoke) >= 0.25 * src_rms:
            bed = karaoke
            print("Background: original voices cut out, music kept.")
        else:
            print("Background: sound is near-mono, vocal cut skipped "
                  "(ducking only).")
    except Exception as e:
        print("Vocal cut failed, ducking the original sound:", e)

    intervals = sorted((max(0.0, float(c["start"]) - PAD),
                        float(c["end"]) + PAD) for c in cues)
    block_frames = 48000 * 10
    with sf.SoundFile(bed) as fin, sf.SoundFile(
            out, "w", samplerate=fin.samplerate, channels=fin.channels,
            subtype="PCM_16") as fout:
        pos = 0
        while True:
            block = fin.read(block_frames, dtype="float32")
            if len(block) == 0:
                break
            n = len(block)
            t = pos / fin.samplerate + np.arange(n, dtype=np.float64) / fin.samplerate
            g = np.ones(n, dtype=np.float64)
            for (a, b) in intervals:
                if b + RAMP < t[0]:
                    continue
                if a - RAMP > t[-1]:
                    break
                down = (t >= a - RAMP) & (t < a)
                g[down] = np.minimum(g[down], 1.0 - (1.0 - LOW) * (t[down] - (a - RAMP)) / RAMP)
                during = (t >= a) & (t <= b)
                g[during] = np.minimum(g[during], LOW)
                up = (t > b) & (t <= b + RAMP)
                g[up] = np.minimum(g[up], LOW + (1.0 - LOW) * (t[up] - b) / RAMP)
            if block.ndim == 1:
                block = block * g
            else:
                block = block * g[:, None]
            fout.write(block)
            pos += n
    return out


def has_audio(path):
    """True if the media file has an audio stream (ffprobe)."""
    if not FFPROBE:
        return True
    try:
        out = subprocess.run(
            [FFPROBE, "-v", "error", "-select_streams", "a",
             "-show_entries", "stream=index", "-of", "csv=p=0", path],
            capture_output=True, text=True, timeout=60,
        )
        return bool(out.stdout.strip())
    except Exception:
        return True


def has_video(path):
    """True if the media file has a video stream (ffprobe, ffmpeg fallback)."""
    if FFPROBE:
        try:
            out = subprocess.run(
                [FFPROBE, "-v", "error", "-select_streams", "v",
                 "-show_entries", "stream=index", "-of", "csv=p=0", path],
                capture_output=True, text=True, timeout=60,
            )
            return bool(out.stdout.strip())
        except Exception:
            pass
    if not FFMPEG:
        return True
    try:
        out = subprocess.run([FFMPEG, "-i", path],
                             capture_output=True, text=True, timeout=60)
        return bool(re.search(r"Stream #\d+:\d+.*: Video:", out.stderr))
    except Exception:
        return True


def _pick_downloaded_video(work):
    """Choose the downloaded video file: one with both picture and
    sound. yt-dlp sometimes leaves the two in separate files when it
    cannot find ffmpeg to merge them, so join a video-only +
    audio-only pair with our own ffmpeg before giving up. Returns
    the path, or None when nothing usable was downloaded."""
    cands = sorted(f for f in glob.glob(os.path.join(work, "video.*"))
                   if not f.endswith((".srt", ".vtt")))
    for f in cands:
        if has_video(f) and has_audio(f):
            return f
    v_only = next((f for f in cands if has_video(f)), None)
    a_only = next((f for f in cands if not has_video(f) and has_audio(f)), None)
    if v_only and a_only and FFMPEG:
        merged = os.path.join(work, "video.mp4")
        r = subprocess.run([FFMPEG, "-y", "-i", v_only, "-i", a_only,
                            "-c", "copy", merged],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if r.returncode == 0 and has_video(merged) and has_audio(merged):
            print("Joined the separate picture and sound files.")
            return merged
    return None


def probe_duration(path):
    """Length of a media file in seconds (ffprobe, ffmpeg fallback)."""
    if FFPROBE:
        try:
            out = subprocess.run(
                [FFPROBE, "-v", "error", "-show_entries", "format=duration",
                 "-of", "csv=p=0", path],
                capture_output=True, text=True, timeout=60,
            )
            return float(out.stdout.strip())
        except Exception:
            pass
    if not FFMPEG:
        return None
    try:
        out = subprocess.run([FFMPEG, "-i", path],
                             capture_output=True, text=True, timeout=60)
        m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", out.stderr)
        if m:
            return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
    except Exception:
        pass
    return None


def main():
    try:
        run_pipeline()
    except SystemExit as e:
        if e.code not in (0, None):
            progress("error", e.code)
        raise
    except Exception as e:
        progress("error", str(e))
        print("ERROR:", e)
        sys.exit(1)


if __name__ == "__main__":
    main()
