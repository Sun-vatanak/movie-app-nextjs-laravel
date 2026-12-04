#!/usr/bin/env python3
"""AI Animation maker: story lines -> Khmer voices -> vertical video.

Reads a job folder:
  lines.json   {"lines": [{"voice": "male"|"female", "text": "...",
                           "scene": 1}, ...],
                "translate": false}
               With "translate": true the line texts are treated as
               English and translated to Khmer first (the same
               four-route translator as the dub tool); the Khmer is
               spoken and used for the subtitles.
  scene-<k>.<ext>   one picture per scene number used by the lines
  line-<i>.wav      (optional) a pre-made voice line; when a line's wav
                    is missing it is spoken here with VoxCPM2, cloned
                    from the saved profiles in ~/.khmer-dub-voices/
Writes:
  animation.mp4     1080x1920; each scene gets a camera move (zoom
                    in, zoom out, pan right, pan left - cycling) and
                    scenes are joined with 0.5s crossfades; voices
                    timed to their lines, Khmer subtitles burned in
                    (libass)
  <out>_khmer.srt   not produced; subtitles live in the .ass step only

Speaking uses the same recipe as the dub tool: cfg 2.0, 20 inference
steps, each line leveled to RMS 0.18 with a 0.95 peak cap and 40 ms
edge fades.
"""
import argparse
import json
import os
import subprocess
import sys
import urllib.request

SAMPLE_RATE = 48000
FPS = 30
HEAD, GAP, TAIL = 0.5, 0.35, 0.7
FONT_URL = ("https://github.com/google/fonts/raw/main/ofl/"
            "notosanskhmer/NotoSansKhmer%5Bwdth%2Cwght%5D.ttf")

_progress_path = None


def progress(step, detail=""):
    print(f"[{step}] {detail}", flush=True)
    if _progress_path:
        try:
            with open(_progress_path, "w") as f:
                json.dump({"step": step, "detail": detail}, f)
        except OSError:
            pass


def find_ffmpeg():
    import shutil
    for cand in (shutil.which("ffmpeg"), "/opt/homebrew/bin/ffmpeg",
                 "/usr/local/bin/ffmpeg"):
        if cand and os.path.isfile(cand) and os.access(cand, os.X_OK):
            return cand
    return "ffmpeg"


def level(wav):
    import numpy as np
    wav = np.asarray(wav, dtype=np.float32).reshape(-1)
    rms = float(np.sqrt(np.mean(wav.astype(np.float64) ** 2))) or 1.0
    wav = wav * (0.18 / rms)
    peak = float(np.max(np.abs(wav))) or 1.0
    if peak > 0.95:
        wav = wav * (0.95 / peak)
    fade = min(int(0.04 * SAMPLE_RATE), len(wav) // 2)
    if fade > 0:
        wav[:fade] *= np.linspace(0.0, 1.0, fade, dtype=np.float32)
        wav[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)
    return wav


def translate_to_khmer(text, src_code="en"):
    """Same four independent routes as the dub tool; returns
    (khmer_text, error) - khmer_text is None when every route fails.
    A route counts only when its answer differs from the source."""
    import urllib.parse
    errors = []

    def try_google():
        q = urllib.parse.urlencode({
            "client": "gtx", "sl": src_code, "tl": "km", "dt": "t",
            "q": text})
        req = urllib.request.Request(
            "https://translate.googleapis.com/translate_a/single?" + q,
            headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=20) as r:
            data = json.loads(r.read().decode("utf-8"))
        out = "".join(p[0] for p in data[0] if p and p[0]).strip()
        if not out or out == text:
            raise ValueError("google returned the source text")
        return out

    def try_deep():
        from deep_translator import GoogleTranslator
        out = GoogleTranslator(source=src_code, target="km") \
            .translate(text).strip()
        if not out or out == text:
            raise ValueError("deep-translator returned the source text")
        return out

    def try_microsoft():
        auth = urllib.request.urlopen(urllib.request.Request(
            "https://edge.microsoft.com/translate/auth",
            headers={"User-Agent": "Mozilla/5.0"}), timeout=20) \
            .read().decode()
        body = json.dumps([{"Text": text}]).encode()
        req = urllib.request.Request(
            "https://api.cognitive.microsofttranslator.com/translate"
            f"?from={src_code}&to=km&api-version=3.0",
            data=body, headers={
                "Authorization": "Bearer " + auth,
                "Content-Type": "application/json",
                "User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=20) as r:
            data = json.loads(r.read().decode("utf-8"))
        out = data[0]["translations"][0]["text"].strip()
        if not out or out == text:
            raise ValueError("microsoft returned the source text")
        return out

    def try_mymemory():
        q = urllib.parse.urlencode({"q": text,
                                    "langpair": f"{src_code}|km"})
        req = urllib.request.Request(
            "https://api.mymemory.translated.net/get?" + q,
            headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=20) as r:
            data = json.loads(r.read().decode("utf-8"))
        out = data["responseData"]["translatedText"].strip()
        if not out or out.lower() == text.lower():
            raise ValueError("mymemory echoed the source text")
        return out

    for name, fn in (("google", try_google), ("deep", try_deep),
                     ("microsoft", try_microsoft),
                     ("mymemory", try_mymemory)):
        try:
            return fn(), None
        except Exception as e:
            errors.append(f"{name}: {e}")
    return None, "; ".join(errors)


def maybe_translate(job, lines):
    """With lines.json "translate": true, turn English line texts
    into Khmer before speaking. Aborts when EVERY line fails (the
    same honesty rule as the dub tool: never fake it)."""
    with open(os.path.join(job, "lines.json"), encoding="utf-8") as f:
        data = json.load(f)
    if not data.get("translate"):
        return lines
    progress("translating", "translating the story to Khmer")
    out, failed = [], 0
    for line in lines:
        kh, err = translate_to_khmer(line["text"])
        if kh:
            print(f"Translated: {line['text'][:40]} -> {kh[:40]}",
                  flush=True)
            out.append({**line, "text": kh})
        else:
            print(f"Translation failed for one line ({err}); "
                  "keeping the original text for it.", flush=True)
            failed += 1
            out.append(line)
    if failed == len(lines):
        raise RuntimeError("Translation failed for every line - "
                           "check the internet connection.")
    return out


def speak(job, lines):
    missing = [i for i in range(1, len(lines) + 1)
               if not os.path.isfile(os.path.join(job, f"line-{i}.wav"))]
    if not missing:
        print("All voice lines already exist, skipping speaking.")
        return
    import soundfile as sf
    from voxcpm import VoxCPM
    progress("speaking", "loading the voice model")
    model = VoxCPM.from_pretrained("openbmb/VoxCPM2", load_denoiser=False)
    for i in missing:
        line = lines[i - 1]
        gender = line.get("voice") or "male"
        ref = os.path.expanduser(f"~/.khmer-dub-voices/{gender}.wav")
        if not os.path.isfile(ref):
            raise RuntimeError(
                f"No saved {gender} voice found at {ref}. "
                "Add a voice profile first, then run again.")
        progress("speaking", f"line {i} of {len(lines)}")
        wav = model.generate(text=line["text"], cfg_value=2.0,
                             inference_timesteps=20,
                             reference_wav_path=ref)
        sf.write(os.path.join(job, f"line-{i}.wav"), level(wav),
                 SAMPLE_RATE)


def ass_ts(x):
    h = int(x // 3600)
    m = int(x % 3600 // 60)
    return f"{h}:{m:02d}:{x % 60:05.2f}"


def ensure_font(tool_dir):
    fonts = os.path.join(tool_dir, "fonts")
    path = os.path.join(fonts, "NotoSansKhmer.ttf")
    if os.path.isfile(path):
        return fonts
    try:
        os.makedirs(fonts, exist_ok=True)
        tmp = path + ".part"
        urllib.request.urlretrieve(FONT_URL, tmp)
        os.replace(tmp, path)
        return fonts
    except Exception as e:
        print(f"Khmer font unavailable ({e}); continuing without "
              "burned-in subtitles.")
        return None


def build(job, lines, ffmpeg):
    import soundfile as sf
    scenes = []
    for line in lines:
        s = int(line.get("scene") or 1)
        if s not in scenes:
            scenes.append(s)
    img = {}
    for s in scenes:
        for name in os.listdir(job):
            if name.startswith(f"scene-{s}."):
                img[s] = os.path.join(job, name)
                break
        if s not in img:
            raise RuntimeError(f"No picture found for scene {s}.")

    dur = {}
    for i in range(1, len(lines) + 1):
        data, sr = sf.read(os.path.join(job, f"line-{i}.wav"))
        dur[i] = len(data) / sr

    # Timeline: scenes overlap by FADE seconds (crossfade), so each
    # scene after the first starts FADE earlier in the output than
    # its own segment length suggests. Line starts are output times.
    FADE = 0.5
    starts, scene_dur, t = {}, {}, 0.0
    for s in scenes:
        cur = t + HEAD
        for i, line in enumerate(lines, 1):
            if int(line.get("scene") or 1) == s:
                starts[i] = cur
                cur += dur[i] + GAP
        end = cur - GAP + TAIL + (0.3 if s == scenes[-1] else 0.0)
        scene_dur[s] = end - t
        t = end - (FADE if s != scenes[-1] else 0.0)
    total = t

    tool_dir = os.path.dirname(os.path.abspath(__file__))
    fonts = ensure_font(tool_dir)
    ass_path = None
    if fonts:
        ass = ("[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\n"
               "PlayResY: 1920\n\n[V4+ Styles]\n"
               "Format: Name, Fontname, Fontsize, PrimaryColour, "
               "SecondaryColour, OutlineColour, BackColour, Bold, "
               "Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, "
               "Angle, BorderStyle, Outline, Shadow, Alignment, "
               "MarginL, MarginR, MarginV, Encoding\n"
               "Style: Khmer,Noto Sans Khmer,56,&H00FFFFFF,&H000000FF,"
               "&H00000000,&H78000000,1,0,0,0,100,100,0,0,3,2,0,2,"
               "60,60,300,1\n\n[Events]\n"
               "Format: Layer, Start, End, Style, Name, MarginL, "
               "MarginR, MarginV, Effect, Text\n")
        for i, line in enumerate(lines, 1):
            text = (line["text"].replace("\n", " ").replace("{", "(")
                    .replace("}", ")"))
            ass += (f"Dialogue: 0,{ass_ts(starts[i])},"
                    f"{ass_ts(starts[i] + dur[i] + 0.15)},Khmer,,0,0,0,,"
                    f"{text}\n")
        ass_path = os.path.join(job, "subtitles.ass")
        with open(ass_path, "w") as f:
            f.write(ass)

    cmd = [ffmpeg, "-y"]
    for s in scenes:
        cmd += ["-loop", "1", "-i", img[s]]
    for i in range(1, len(lines) + 1):
        cmd += ["-i", os.path.join(job, f"line-{i}.wav")]
    fc = []
    for k, s in enumerate(scenes):
        frames = max(1, int(scene_dur[s] * FPS))
        # Camera move cycles per scene: zoom in, zoom out, pan right,
        # pan left - so consecutive scenes never move the same way.
        mode = k % 4
        if mode == 0:
            zp = (f"z='1+0.08*on/{frames}':x='iw/2-(iw/zoom/2)':"
                  f"y='ih/2-(ih/zoom/2)'")
        elif mode == 1:
            zp = (f"z='1.08-0.08*on/{frames}':x='iw/2-(iw/zoom/2)':"
                  f"y='ih/2-(ih/zoom/2)'")
        elif mode == 2:
            zp = (f"z='1.12':x='(iw-iw/zoom)*on/{frames}':"
                  f"y='ih/2-(ih/zoom/2)'")
        else:
            zp = (f"z='1.12':x='(iw-iw/zoom)*(1-on/{frames})':"
                  f"y='ih/2-(ih/zoom/2)'")
        fc.append(
            f"[{k}:v]scale=1440:2560:force_original_aspect_ratio="
            f"increase,crop=1440:2560,zoompan={zp}:d={frames}:"
            f"s=1080x1920:fps={FPS},setsar=1[v{k}]")
    if len(scenes) == 1:
        fc.append("[v0]null[vcat]")
    else:
        prev, offset = "[v0]", 0.0
        for k in range(1, len(scenes)):
            offset += scene_dur[scenes[k - 1]] - FADE
            label = "[vcat]" if k == len(scenes) - 1 else f"[x{k}]"
            fc.append(f"{prev}[v{k}]xfade=transition=fade:"
                      f"duration={FADE}:offset={offset:.3f}{label}")
            prev = label
    if ass_path:
        fc.append(f"[vcat]subtitles={ass_path}:fontsdir={fonts}[vout]")
    else:
        fc.append("[vcat]null[vout]")
    n_img = len(scenes)
    for i in range(1, len(lines) + 1):
        ms = int(starts[i] * 1000)
        fc.append(f"[{n_img + i - 1}:a]aresample=48000,"
                  f"adelay={ms}:all=1[a{i}]")
    fc.append("".join(f"[a{i}]" for i in range(1, len(lines) + 1))
              + f"amix=inputs={len(lines)}:normalize=0,apad,"
              f"atrim=0:{total:.2f}[aout]")
    out = os.path.join(job, "animation.mp4")
    cmd += ["-filter_complex", ";".join(fc), "-map", "[vout]",
            "-map", "[aout]", "-c:v", "libx264", "-preset", "medium",
            "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac",
            "-b:a", "160k", "-movflags", "+faststart",
            "-t", f"{total:.2f}", out]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError("ffmpeg failed: " + r.stderr[-800:])
    return out


def main():
    global _progress_path
    ap = argparse.ArgumentParser()
    ap.add_argument("--job", required=True)
    ap.add_argument("--progress")
    args = ap.parse_args()
    _progress_path = args.progress
    try:
        with open(os.path.join(args.job, "lines.json")) as f:
            lines = json.load(f)["lines"]
        if not lines:
            raise RuntimeError("The story has no lines.")
        lines = maybe_translate(args.job, lines)
        speak(args.job, lines)
        progress("building", "putting the video together")
        build(args.job, lines, find_ffmpeg())
        progress("done")
    except Exception as e:
        import traceback
        traceback.print_exc()
        progress("error", str(e)[:300])
        sys.exit(1)


if __name__ == "__main__":
    main()
