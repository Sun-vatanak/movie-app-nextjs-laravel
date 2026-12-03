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
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time

SAMPLE_RATE = 48000  # VoxCPM2 output rate


PROGRESS_FILE = None


def progress(step, detail=""):
    if not PROGRESS_FILE:
        return
    try:
        with open(PROGRESS_FILE, "w", encoding="utf-8") as f:
            json.dump({"step": step, "detail": str(detail)}, f)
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
    for label, extra in _routes():
        if _try(base + extra + [url]) == 0:
            videos = [f for f in glob.glob(os.path.join(work, "video.*"))
                      if not f.endswith((".srt", ".vtt"))]
            if videos:
                return videos[0]
        for f in glob.glob(os.path.join(work, "video.*")):
            if f.endswith((".srt", ".vtt")):
                continue
            try:
                os.remove(f)
            except OSError:
                pass
        print(f"The {label} route did not work - trying the next one...")
    sys.exit("The download failed - the site blocked every route. "
             "Wait a few minutes and try again, "
             "or use a direct video file link.")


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
    ap.add_argument("--url", required=True, help="Video page (YouTube, Bilibili, ...) or a direct video file link")
    ap.add_argument("--srt", default=None, help="Chinese subtitle .srt file (skip if the site provides subtitles)")
    ap.add_argument("--seconds", type=int, default=90, help="Trailer length in seconds (default 90)")
    ap.add_argument("--full", action="store_true", help="Dub the whole video: the length follows the video itself")
    ap.add_argument("--lang", choices=["zh", "en"], default="zh", help="Original subtitle language of the video: zh (Chinese) or en (English)")
    ap.add_argument("--quality", type=int, default=1080, help="Max video height in pixels (2160=4K, 1440, 1080, 720, 480; 0 = best available)")
    ap.add_argument("--out", default="trailer_khmer.mp4", help="Output file (default trailer_khmer.mp4)")
    ap.add_argument("--replace-audio", action="store_true", help="Replace the original audio instead of mixing it quietly underneath")
    ap.add_argument("--progress", default=None, help="Write JSON progress to this file (used by the admin panel)")
    args = ap.parse_args()

    global PROGRESS_FILE
    PROGRESS_FILE = args.progress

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

    # ---- 1. Download video + catch Chinese subtitles -------------------
    progress("downloading")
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
            sys.exit("The subtitles could not be downloaded in either language. "
                     "YouTube may be rate-limiting (HTTP 429) - wait about 30 minutes "
                     "without trying again, then run it once more.")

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
    if args.full:
        dur = probe_duration(video)
        if not dur:
            sys.exit("Could not read the video length. Try a trailer length instead.")
        args.seconds = int(dur) + 1
        print(f"Full video mode: {int(dur)} seconds.")
        progress("cutting", f"full video, {int(dur)}s")

    # ---- Cut the trailer ----------------------------------------------
    trailer = os.path.join(work, "trailer_src.mp4")
    progress("cutting")
    if not FFMPEG:
        sys.exit("ffmpeg is not installed. In Terminal run: brew install ffmpeg")
    if args.full:
        # Long videos (1-8 hours): do NOT re-encode - that would burn
        # hours of CPU for nothing. Remux with stream copy instead, and
        # re-encode only if the copy fails (odd container/codec).
        print("Full video: keeping the original quality (no re-encode)...")
        res = subprocess.run([FFMPEG, "-y", "-i", video, "-c", "copy", trailer],
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if res.returncode != 0 or not os.path.isfile(trailer):
            run([FFMPEG, "-y", "-i", video, "-c:v", "libx264", "-c:a", "aac", trailer])
    else:
        run([FFMPEG, "-y", "-i", video, "-t", str(args.seconds),
             "-c:v", "libx264", "-c:a", "aac", trailer])

    cues = [c for c in parse_srt(srt_path) if c["start"] < args.seconds]
    if not cues:
        sys.exit("The subtitle has no lines inside the trailer length.")
    print(f"{len(cues)} subtitle lines in the trailer.")

    # ---- 2. Translate Chinese/English -> Khmer ---------------------------
    failures = 0
    for i, cue in enumerate(cues, 1):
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

    # ---- 3. VoxCPM2 speaks the Khmer lines ------------------------------
    import numpy as np
    import soundfile as sf
    from voxcpm import VoxCPM

    progress("speaking", "loading the voice model")
    print("Loading VoxCPM2 (first run downloads the model)...")
    model = VoxCPM.from_pretrained("openbmb/VoxCPM2", load_denoiser=False)

    total = int(args.seconds * SAMPLE_RATE)
    dub_wav = os.path.join(work, "dub.wav")

    # The voice track is written straight to disk, cue by cue (seek +
    # write; unwritten gaps stay silent). An in-memory track for an
    # 8-hour video would need ~5.5 GB of RAM - this way memory stays
    # flat at any video length.
    track_file = sf.SoundFile(dub_wav, "w", samplerate=SAMPLE_RATE,
                              channels=1, subtype="PCM_16")

    def place(i, cue, wav):
        wav = np.asarray(wav, dtype=np.float32).reshape(-1)
        start = int(cue["start"] * SAMPLE_RATE)
        end = min(int(cue["end"] * SAMPLE_RATE), total)
        room = max(0, end - start)
        clip = wav[:room] if len(wav) > room else wav
        if len(clip):
            track_file.seek(start)
            track_file.write(clip)
        print(f"[{i}/{len(cues)}] voice at {cue['start']:.1f}s")
        progress("speaking", f"{i}/{len(cues)}")
        return wav

    est = max(1, round(len(cues) * 15 / 60))
    print(f"Voice step: {len(cues)} lines - roughly {est} minutes on this Mac...")

    # One video, ONE voice: speak the longest line first, save it as the
    # reference, then clone that same voice for every other line. (With
    # no shared reference, the model invents a new speaker per line.)
    ref_i = max(range(len(cues)), key=lambda j: len(cues[j]["km"]))
    ref_cue = cues[ref_i]
    print(f"Choosing the voice from line {ref_i + 1} (the longest line), "
          "then cloning it for all other lines...")
    ref_wav = place(ref_i + 1, ref_cue, model.generate(
        text=ref_cue["km"], cfg_value=2.0, inference_timesteps=10))
    reference = os.path.join(work, "reference.wav")
    sf.write(reference, ref_wav, SAMPLE_RATE)

    for i, cue in enumerate(cues, 1):
        if i - 1 == ref_i:
            continue
        wav = model.generate(text=cue["km"], cfg_value=2.0,
                             inference_timesteps=10,
                             reference_wav_path=reference)
        place(i, cue, wav)

    # Pad with silence to the exact video length, then close.
    if total > 1:
        track_file.seek(total - 1)
        track_file.write(np.zeros(1, dtype=np.float32))
    track_file.close()

    # ---- 4. Mix into the trailer ---------------------------------------
    progress("mixing")
    no_audio = not has_audio(trailer)
    if no_audio and not args.replace_audio:
        print("The downloaded video has no sound track - using the Khmer voice alone.")
    if args.replace_audio or no_audio:
        run([FFMPEG, "-y", "-i", trailer, "-i", dub_wav,
             "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-shortest", args.out])
    else:
        run([FFMPEG, "-y", "-i", trailer, "-i", dub_wav,
             "-filter_complex", "[0:a]volume=0.12[bg];[bg][1:a]amix=inputs=2:duration=first[a]",
             "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-shortest", args.out])
    print("Done:", args.out)
    progress("done", os.path.abspath(args.out))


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
