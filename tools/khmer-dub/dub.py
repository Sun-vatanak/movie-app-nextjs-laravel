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


def download_video(url, work, sub_langs):
    """Download with yt-dlp. YouTube blocks plain downloads more and
    more, so try several routes: different player clients, a cookies.txt
    file if the user exported one, then browser cookies (Brave first -
    that is this Mac's browser - then Chrome, then Safari)."""
    base = ytdlp_cmd() + [
        "-f", "mp4/best",
        "-o", os.path.join(work, "video.%(ext)s"),
        "--write-subs", "--write-auto-subs",
        "--sub-langs", sub_langs,
        "--sub-format", "srt/vtt/best",
        "--convert-subs", "srt",
    ]
    attempts = [
        ("plain", []),
        ("android/ios app player", ["--extractor-args", "youtube:player_client=android,ios"]),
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
    for label, extra in attempts:
        cmd = base + extra + [url]
        print("+", " ".join(str(c) for c in cmd))
        proc = subprocess.run(cmd)
        videos = [f for f in glob.glob(os.path.join(work, "video.*"))
                  if not f.endswith((".srt", ".vtt"))]
        if proc.returncode == 0 and videos:
            return videos[0]
        for f in glob.glob(os.path.join(work, "video.*")):
            try:
                os.remove(f)
            except OSError:
                pass
        print(f"The {label} route did not work - trying the next one...")
    sys.exit("The download failed - the site blocked every route. "
             "Export your YouTube cookies to a cookies.txt file (see the AI Tools help) and try again, "
             "or use a direct video file link.")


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
    sub_langs = "en,en-US,en-GB,en-orig,en.*" if args.lang == "en" else "zh-Hans,zh-Hant,zh,zh-CN,zh-TW"
    video = download_video(args.url, work, sub_langs)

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
    for i, cue in enumerate(cues, 1):
        try:
            cue["km"] = translator.translate(cue["text"]) or cue["text"]
        except Exception:
            cue["km"] = cue["text"]
        print(f"[{i}/{len(cues)}] {cue['text']}  ->  {cue['km']}")
        progress("translating", f"{i}/{len(cues)}")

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
