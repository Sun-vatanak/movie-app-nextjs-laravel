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


def download_video(url, work):
    """Download just the video file, trying each route in turn."""
    base = ytdlp_cmd() + _impersonate_args() + [
        "--sleep-requests", "1",
        "-f", "mp4/best",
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
            if glob.glob(os.path.join(work, "*.srt")):
                return
        if round_no < 1:
            print("Subtitle download was rate-limited - waiting 60 seconds, then trying again...")
            progress("downloading", "subtitle rate-limited, retrying")
            time.sleep(60)
    sys.exit("YouTube rate-limited the subtitle download (HTTP 429). "
             "Wait about 30 minutes without trying again, then run it once more.")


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
    ap.add_argument("--out", default="trailer_khmer.mp4", help="Output file (default trailer_khmer.mp4)")
    ap.add_argument("--replace-audio", action="store_true", help="Replace the original audio instead of mixing it quietly underneath")
    ap.add_argument("--progress", default=None, help="Write JSON progress to this file (used by the admin panel)")
    args = ap.parse_args()

    global PROGRESS_FILE
    PROGRESS_FILE = args.progress

    work = tempfile.mkdtemp(prefix="khmer-dub-")
    print("Working in", work)

    # ---- 1. Download video + catch Chinese subtitles -------------------
    progress("downloading")
    print("PO token provider:", "active" if pot_provider_active() else "not running")
    sub_langs = "en,en-US,en-GB,en-orig,en.*" if args.lang == "en" else "zh-Hans,zh-Hant,zh,zh-CN,zh-TW"
    video = download_video(args.url, work)
    if not args.srt:
        download_subtitles(args.url, work, sub_langs)

    srt_path = args.srt
    if not srt_path:
        subs = sorted(glob.glob(os.path.join(work, "*.srt")))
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
    cut_cmd = [FFMPEG, "-y", "-i", video]
    if not args.full:
        cut_cmd += ["-t", str(args.seconds)]
    cut_cmd += ["-c:v", "libx264", "-c:a", "aac", trailer]
    run(cut_cmd)

    cues = [c for c in parse_srt(srt_path) if c["start"] < args.seconds]
    if not cues:
        sys.exit("The subtitle has no lines inside the trailer length.")
    print(f"{len(cues)} subtitle lines in the trailer.")

    # ---- 2. Translate Chinese -> Khmer ---------------------------------
    from deep_translator import GoogleTranslator
    translator = GoogleTranslator(source="en" if args.lang == "en" else "zh-CN", target="km")
    failures = 0
    first_error = None
    for i, cue in enumerate(cues, 1):
        translated = None
        for attempt in range(3):
            try:
                translated = translator.translate(cue["text"])
                if translated:
                    break
            except Exception as e:
                if first_error is None:
                    first_error = e
                time.sleep(2 * (attempt + 1))
        if translated:
            cue["km"] = translated
        else:
            failures += 1
            cue["km"] = cue["text"]
        print(f"[{i}/{len(cues)}] {cue['text']}  ->  {cue['km']}")
        progress("translating", f"{i}/{len(cues)}")
    if failures == len(cues):
        sys.exit("Translation to Khmer failed for every line"
                 + (f" ({first_error})" if first_error else "")
                 + ". Google Translate is not answering - wait a few minutes and try again.")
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
    track = np.zeros(total, dtype=np.float32)
    for i, cue in enumerate(cues, 1):
        wav = model.generate(text=cue["km"], cfg_value=2.0, inference_timesteps=10)
        wav = np.asarray(wav, dtype=np.float32).reshape(-1)
        start = int(cue["start"] * SAMPLE_RATE)
        end = min(int(cue["end"] * SAMPLE_RATE), total)
        room = max(0, end - start)
        clip = wav[:room] if len(wav) > room else wav
        track[start:start + len(clip)] += clip
        print(f"[{i}/{len(cues)}] voice at {cue['start']:.1f}s")
        progress("speaking", f"{i}/{len(cues)}")

    dub_wav = os.path.join(work, "dub.wav")
    sf.write(dub_wav, track, SAMPLE_RATE)

    # ---- 4. Mix into the trailer ---------------------------------------
    progress("mixing")
    if args.replace_audio:
        run([FFMPEG, "-y", "-i", trailer, "-i", dub_wav,
             "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-shortest", args.out])
    else:
        run([FFMPEG, "-y", "-i", trailer, "-i", dub_wav,
             "-filter_complex", "[0:a]volume=0.12[bg];[bg][1:a]amix=inputs=2:duration=first[a]",
             "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-shortest", args.out])
    print("Done:", args.out)
    progress("done", os.path.abspath(args.out))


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
