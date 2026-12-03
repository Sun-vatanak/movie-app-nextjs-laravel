#!/usr/bin/env python3
"""
Video Cutter - cut a clip out of a video file, ready to post.

    python3 cut.py --file /path/movie.mp4 --start 1:30 --end 2:45 \
        --aspect vertical --out clip.mp4

--start / --end accept seconds ("90"), M:SS ("1:30") or H:MM:SS
("1:02:03"). --aspect vertical center-crops to 9:16 and scales to
1080x1920 (Facebook Reels / YouTube Shorts); original keeps the
video as it is. The clip is re-encoded (H.264 + AAC, faststart) so
the cut is frame-accurate and plays everywhere.

Cutting a video does not change who owns it - only post videos you
have the right to use.
"""

import argparse
import array
import json
import math
import os
import re
import subprocess
import sys

PROGRESS_FILE = None


def progress(step, detail=None):
    print(f"[{step}] {detail or ''}".rstrip())
    if PROGRESS_FILE:
        try:
            with open(PROGRESS_FILE, "w", encoding="utf-8") as f:
                json.dump({"step": step, "detail": detail or ""}, f)
        except OSError:
            pass


def find_tool(name):
    for base in (os.environ.get("PATH", ""),):
        for d in base.split(":"):
            p = os.path.join(d, name)
            if os.path.isfile(p) and os.access(p, os.X_OK):
                return p
    for p in (f"/opt/homebrew/bin/{name}", f"/usr/local/bin/{name}"):
        if os.path.isfile(p) and os.access(p, os.X_OK):
            return p
    return None


FFMPEG = find_tool("ffmpeg")
FFPROBE = find_tool("ffprobe")


def probe_duration(path):
    if not FFPROBE:
        return None
    out = subprocess.run(
        [FFPROBE, "-v", "error", "-show_entries", "format=duration",
         "-of", "csv=p=0", path],
        capture_output=True, text=True)
    try:
        return float(out.stdout.strip())
    except ValueError:
        return None


def energy_profile(path):
    """Loudness per second: RMS of the audio decoded to 8 kHz mono.
    Returns a list of floats (one per second), empty without audio."""
    proc = subprocess.Popen(
        [FFMPEG, "-v", "error", "-i", path, "-vn", "-ac", "1",
         "-ar", "8000", "-f", "s16le", "-"],
        stdout=subprocess.PIPE)
    per_second = []
    while True:
        raw = proc.stdout.read(8000 * 2)
        if not raw:
            break
        samples = array.array("h")
        samples.frombytes(raw[: len(raw) - (len(raw) % 2)])
        if samples:
            per_second.append(
                math.sqrt(sum(x * x for x in samples) / len(samples)) / 32768.0)
    proc.wait()
    return per_second


def scene_times(path):
    """Timestamps where the picture changes sharply (scene cuts)."""
    proc = subprocess.run(
        [FFMPEG, "-v", "info", "-i", path, "-vf",
         "select='gt(scene,0.35)',metadata=print", "-an", "-f", "null", "-"],
        capture_output=True, text=True)
    return sorted(float(m) for m in
                  re.findall(r"pts_time:([0-9.]+)", proc.stderr or ""))


def pick_highlights(duration, energy, scenes, count, length):
    """Score every window of `length` seconds by loudness plus scene
    change density and greedily pick the best non-overlapping ones.
    Returns [(start, end, score)] best first."""
    if duration <= length:
        return [(0.0, duration, 1.0)]

    def norm(values):
        peak = sorted(values)[int(0.9 * (len(values) - 1))] if values else 0.0
        if peak <= 0:
            return [0.0] * len(values)
        return [min(1.0, v / peak) for v in values]

    starts = [float(x) for x in range(0, int(duration - length) + 1, 2)]
    if not starts:
        starts = [0.0]
    energy_norm = norm(energy)
    raw = []
    for st in starts:
        en = [energy_norm[int(st) + k]
              for k in range(int(length)) if int(st) + k < len(energy_norm)]
        e_score = sum(en) / len(en) if en else 0.0
        s_count = sum(1 for t in scenes if st <= t < st + length)
        raw.append((st, e_score, s_count / length))
    s_peak = max((r[2] for r in raw), default=0.0) or 1.0
    scored = sorted(
        ((st, 0.7 * e + 0.3 * (sd / s_peak)) for st, e, sd in raw),
        key=lambda x: -x[1])
    picked = []
    for st, score in scored:
        if all(st >= e or st + length <= s0 for s0, e, _ in picked):
            picked.append((st, st + length, round(score, 2)))
        if len(picked) >= count:
            break
    return picked


def cut_window(src, start, end, aspect, out):
    cmd = [FFMPEG, "-y", "-ss", str(start), "-i", src, "-t", str(end - start)]
    if aspect == "vertical":
        cmd += ["-vf", "crop=min(iw\,ih*9/16):min(ih\,iw*16/9),scale=1080:1920"]
    cmd += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
            "-c:a", "aac", "-movflags", "+faststart", out]
    run(cmd)


def run(cmd):
    print("+", " ".join(str(c) for c in cmd))
    subprocess.run([str(c) for c in cmd], check=True)


def parse_time(value):
    """'90', '1:30' or '1:02:03' -> seconds (float)."""
    value = str(value).strip()
    if not value:
        raise ValueError("empty time")
    parts = value.split(":")
    total = 0.0
    for part in parts:
        total = total * 60 + float(part)
    return total


def main():
    ap = argparse.ArgumentParser(description="Cut a clip from a video file.")
    ap.add_argument("--file", required=True, help="Video file on this computer")
    ap.add_argument("--start", default="0", help="Start time: seconds, M:SS or H:MM:SS")
    ap.add_argument("--end", default=None, help="End time (same formats); omit to cut to the end")
    ap.add_argument("--aspect", choices=["original", "vertical"], default="original",
                    help="vertical = 9:16 crop for Reels / Shorts")
    ap.add_argument("--out", default=None, help="Output .mp4 file (manual mode)")
    ap.add_argument("--auto", action="store_true",
                    help="AI mode: find the best moments and cut them all")
    ap.add_argument("--count", type=int, default=3,
                    help="Auto mode: how many clips to make (1-5)")
    ap.add_argument("--length", type=int, default=60,
                    help="Auto mode: seconds per clip")
    ap.add_argument("--outdir", default=None,
                    help="Auto mode: folder for clip-1.mp4, clip-2.mp4, ...")
    ap.add_argument("--progress", default=None, help="Write JSON progress to this file")
    args = ap.parse_args()

    global PROGRESS_FILE
    PROGRESS_FILE = args.progress

    try:
        if not os.path.isfile(args.file):
            sys.exit(f"Video file not found: {args.file}")
        if not FFMPEG:
            sys.exit("ffmpeg is not installed. In Terminal run: brew install ffmpeg")
        try:
            start = parse_time(args.start)
            end = parse_time(args.end) if args.end else None
        except ValueError:
            sys.exit("Bad time format - use seconds (90), M:SS (1:30) or H:MM:SS (1:02:03).")
        if end is not None and end <= start:
            sys.exit("The end time must be after the start time.")

        if args.auto:
            if not args.outdir:
                sys.exit("--auto needs --outdir")
            duration = probe_duration(args.file)
            if not duration:
                sys.exit("Could not read the video length.")
            count = min(5, max(1, args.count))
            length = min(600, max(10, args.length))
            progress("analyzing",
                     "listening for the loudest moments and scene changes")
            energy = energy_profile(args.file)
            scenes = scene_times(args.file)
            picks = pick_highlights(duration, energy, scenes, count, length)
            if not picks:
                sys.exit("No moments found to cut.")
            os.makedirs(args.outdir, exist_ok=True)
            clips = []
            for i, (st, en, score) in enumerate(picks):
                progress("cutting", f"clip {i + 1} of {len(picks)} "
                                     f"({int(st // 60)}:{int(st % 60):02d} - "
                                     f"{int(en // 60)}:{int(en % 60):02d})")
                name = f"clip-{i + 1}.mp4"
                cut_window(args.file, st, en, args.aspect,
                           os.path.join(args.outdir, name))
                clips.append({"file": name, "start": round(st, 1),
                              "end": round(en, 1), "score": score})
            with open(os.path.join(args.outdir, "result.json"), "w",
                      encoding="utf-8") as f:
                json.dump({"clips": clips}, f)
            print("Done:", len(clips), "clips")
            progress("done", f"{len(clips)} clips")
            return

        if not args.out:
            sys.exit("Manual mode needs --out")
        progress("cutting", f"from {args.start}" + (f" to {args.end}" if args.end else " to the end"))
        cmd = [FFMPEG, "-y", "-ss", str(start), "-i", args.file]
        if end is not None:
            cmd += ["-t", str(end - start)]
        if args.aspect == "vertical":
            cmd += ["-vf", "crop=min(iw\\,ih*9/16):min(ih\\,iw*16/9),scale=1080:1920"]
        cmd += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
                "-c:a", "aac", "-movflags", "+faststart", args.out]
        run(cmd)
        print("Done:", args.out)
        progress("done", os.path.abspath(args.out))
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
