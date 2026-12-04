#!/usr/bin/env python3
"""Video Joiner: put several clips together into ONE full video.

Reads a job folder:
  inputs.json   {"files": ["/abs/path/clip1.mp4", ...]}  (in order)
Writes:
  joined.mp4    every clip scaled/padded onto the first clip's
                canvas, 30 fps, clips without sound get a silent
                track, H.264 + AAC, faststart.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys

_progress_path = None


def progress(step, detail=""):
    print(f"[{step}] {detail}", flush=True)
    if _progress_path:
        try:
            with open(_progress_path, "w") as f:
                json.dump({"step": step, "detail": detail}, f)
        except OSError:
            pass


def find_tool(name):
    for cand in (shutil.which(name), f"/opt/homebrew/bin/{name}",
                 f"/usr/local/bin/{name}"):
        if cand and os.path.isfile(cand) and os.access(cand, os.X_OK):
            return cand
    return name


def probe(ffprobe, path):
    r = subprocess.run(
        [ffprobe, "-v", "error", "-show_entries",
         "stream=codec_type,width,height:format=duration",
         "-of", "json", path],
        capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"Cannot read video: {os.path.basename(path)}")
    info = json.loads(r.stdout)
    w = h = 0
    has_audio = False
    for st in info.get("streams", []):
        if st.get("codec_type") == "video":
            w, h = int(st.get("width") or 0), int(st.get("height") or 0)
        elif st.get("codec_type") == "audio":
            has_audio = True
    dur = float(info.get("format", {}).get("duration") or 0)
    if not w or not h:
        raise RuntimeError(f"No picture found in: {os.path.basename(path)}")
    return w, h, dur, has_audio


def main():
    global _progress_path
    ap = argparse.ArgumentParser()
    ap.add_argument("--job", required=True)
    ap.add_argument("--progress")
    args = ap.parse_args()
    _progress_path = args.progress
    try:
        with open(os.path.join(args.job, "inputs.json")) as f:
            files = json.load(f)["files"]
        if len(files) < 2:
            raise RuntimeError("Pick at least two videos to join.")
        for p in files:
            if not os.path.isfile(p):
                raise RuntimeError(f"Video not found: {p}")
        ffmpeg, ffprobe = find_tool("ffmpeg"), find_tool("ffprobe")
        progress("joining", f"{len(files)} videos")
        meta = [probe(ffprobe, p) for p in files]
        W, H = meta[0][0], meta[0][1]
        W -= W % 2
        H -= H % 2

        cmd = [ffmpeg, "-y"]
        for p in files:
            cmd += ["-i", p]
        fc = []
        for k, (w, h, dur, has_audio) in enumerate(meta):
            fc.append(
                f"[{k}:v]scale={W}:{H}:force_original_aspect_ratio="
                f"decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2,fps=30,"
                f"setsar=1[v{k}]")
            if has_audio:
                fc.append(f"[{k}:a]aresample=48000,"
                          f"aformat=channel_layouts=stereo[a{k}]")
            else:
                fc.append(f"aevalsrc=0:d={max(dur, 0.1):.3f}:s=48000,"
                          f"aformat=channel_layouts=stereo[a{k}]")
        fc.append("".join(f"[v{k}][a{k}]" for k in range(len(files)))
                  + f"concat=n={len(files)}:v=1:a=1[vout][aout]")
        out = os.path.join(args.job, "joined.mp4")
        cmd += ["-filter_complex", ";".join(fc), "-map", "[vout]",
                "-map", "[aout]", "-c:v", "libx264", "-preset",
                "medium", "-crf", "20", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "160k", "-movflags",
                "+faststart", out]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            raise RuntimeError("ffmpeg failed: " + r.stderr[-800:])
        progress("done")
    except Exception as e:
        import traceback
        traceback.print_exc()
        progress("error", str(e)[:300])
        sys.exit(1)


if __name__ == "__main__":
    main()
