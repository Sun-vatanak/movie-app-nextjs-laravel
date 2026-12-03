#!/usr/bin/env python3
"""
Video Downloader - save a video from a website or app link into a
folder on this computer.

    python3 download.py --url https://youtu.be/... --quality 1080 \
        --folder ~/Downloads

Uses yt-dlp (YouTube, Bilibili, Facebook, TikTok and 1000+ other
sites), trying several player routes, best first. The file is saved
with the video's title as its name. Re-running the same link resumes
an interrupted download (.part files) instead of starting over.

Download only videos you have the right to keep and use.
"""

import argparse
import glob
import json
import os
import socket
import subprocess
import sys
import time

PROGRESS_FILE = None


def progress(step, detail=None):
    print(f"[{step}] {detail or ''}".rstrip())
    if PROGRESS_FILE:
        try:
            with open(PROGRESS_FILE, "w", encoding="utf-8") as f:
                json.dump({"step": step, "detail": detail or ""}, f)
        except OSError:
            pass


def pot_provider_active():
    try:
        with socket.create_connection(("127.0.0.1", 4416), timeout=2):
            return True
    except OSError:
        return False


def ytdlp_cmd():
    try:
        import yt_dlp  # noqa: F401
        return [sys.executable, "-m", "yt_dlp"]
    except ImportError:
        pass
    for p in (os.path.expanduser("~/Library/Python/3.9/bin/yt-dlp"),
              "/opt/homebrew/bin/yt-dlp", "/usr/local/bin/yt-dlp"):
        if os.path.isfile(p):
            return [p]
    sys.exit("yt-dlp is not installed. In Terminal run: "
             "/opt/homebrew/bin/python3.13 -m pip install --break-system-packages yt-dlp")


def impersonate_args():
    try:
        import curl_cffi  # noqa: F401
        return ["--impersonate", "chrome"]
    except ImportError:
        return []


def routes():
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
    return attempts


def download(url, folder, quality):
    if quality and quality > 0:
        fmt = f"bv*[height<={quality}]+ba/b[height<={quality}]/bv*+ba/b"
        print(f"Video quality: up to {quality}p")
    else:
        fmt = "bv*+ba/b"
        print("Video quality: best available")
    template = os.path.join(folder, "%(title).80s.%(ext)s")
    base = ytdlp_cmd() + impersonate_args() + [
        "--sleep-requests", "1",
        "-f", fmt,
        "--merge-output-format", "mp4",
        "--no-playlist",
        "-o", template,
        "--print", "after_move:filepath",
    ]
    before = set(glob.glob(os.path.join(folder, "*")))
    for label, extra in routes():
        print(f"Trying the {label} route...")
        res = subprocess.run(base + extra + [url],
                             capture_output=True, text=True)
        if res.stdout:
            print(res.stdout, end="" if res.stdout.endswith("\n") else "\n")
        if res.returncode == 0:
            for line in reversed(res.stdout.splitlines()):
                path = line.strip()
                if path and os.path.isfile(path) and not path.endswith(".part"):
                    return path
            # Fallback: the newest new file in the folder.
            new_files = [f for f in set(glob.glob(os.path.join(folder, "*"))) - before
                         if os.path.isfile(f) and not f.endswith((".part", ".ytdl"))]
            if new_files:
                return max(new_files, key=os.path.getmtime)
        tail = (res.stderr or "").strip().splitlines()
        if tail:
            print("  " + tail[-1])
        print(f"The {label} route did not work - trying the next one...")
    sys.exit("The download failed - the site blocked every route. "
             "Wait a few minutes and try again.")


def main():
    ap = argparse.ArgumentParser(description="Download a video into a folder on this computer.")
    ap.add_argument("--url", required=True, help="Video page link (YouTube, Bilibili, Facebook, TikTok, ...)")
    ap.add_argument("--quality", type=int, default=1080,
                    help="Max height in pixels (2160=4K, 1440, 1080, 720, 480; 0 = best)")
    ap.add_argument("--folder", required=True, help="Folder to save into (created if missing)")
    ap.add_argument("--progress", default=None, help="Write JSON progress to this file")
    args = ap.parse_args()

    global PROGRESS_FILE
    PROGRESS_FILE = args.progress

    try:
        folder = os.path.expanduser(args.folder)
        os.makedirs(folder, exist_ok=True)
        print("Saving into:", folder)
        print("PO token provider:", "active" if pot_provider_active() else "not running")
        progress("downloading")
        started = time.time()
        path = download(args.url, folder, args.quality)
        size_mb = os.path.getsize(path) / (1024 * 1024)
        print(f"Done in {int(time.time() - started)}s: {path} ({size_mb:.1f} MB)")
        progress("done", path)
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
