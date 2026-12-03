# Khmer Dub Tool (VoxCPM2)

Makes a Khmer-voiced trailer from a video on another website:

1. Downloads the video and catches its original (Chinese) subtitles — `yt-dlp`
2. Translates the subtitles Chinese → Khmer — Google Translate (`deep-translator`)
3. Speaks the Khmer lines with **VoxCPM2** (`openbmb/VoxCPM2`), timed to the subtitles
4. Mixes the voice into a trailer cut — `ffmpeg`

## Install (one time, in Terminal)

```bash
pip3 install yt-dlp deep-translator voxcpm soundfile numpy
brew install ffmpeg   # if ffmpeg is missing
```

## Run

```bash
python3 tools/khmer-dub/dub.py --url "https://www.youtube.com/watch?v=..."
```

Options:

- `--srt chinese.srt` — use your own Chinese subtitle file (needed for direct file links)
- `--seconds 60` — trailer length (default 90)
- `--out my_trailer.mp4` — output name (default `trailer_khmer.mp4`)
- `--replace-audio` — remove the original audio instead of keeping it quietly underneath

Outputs: the dubbed trailer MP4 and a `<name>_khmer.srt` Khmer subtitle file.
Upload the MP4 in **Admin → AI Tools → tool 3** to attach it to a movie.

## Honest limits

- VoxCPM2 is a 2B-parameter model: a CUDA graphics card is strongly
  recommended. On a plain Mac it runs on CPU/MPS but slowly.
- VoxCPM2 officially supports 30 languages; Khmer is not in the official
  list, so pronunciation may vary. The translated subtitle text is exact.
- Only download videos you have the right to use.
