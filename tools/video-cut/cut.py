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
import json
import os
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
    ap.add_argument("--out", required=True, help="Output .mp4 file")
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
