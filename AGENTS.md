# AGENTS.md — Movieflix project guide for AI assistants

This project has a standing AI collaborator: **Muse** (the owner's personal
agent). Any AI assistant opening this repo should read this file first and
work the way it describes. The owner is Sun Vatanak (call him **sun**), a
hands-on builder at Shinhan Bank HQ (ICT Dept.), Cambodia. He communicates
in short, direct messages — answer plainly, confirm ambiguous wording
instead of guessing, and say honestly what is tested and what is not.

## The project

- Netflix-style movie web app: Next.js 14 frontend + Laravel backend,
  SQLite, Sanctum auth, user/admin roles, subscription plans (payments
  are TEST/MOCK mode — never present them as real charges).
- GitHub: https://github.com/Sun-vatanak/movie-app-nextjs-laravel (public, main)
- On the owner's Mac:
  - Repo clone: `/Users/shinhan/movie-app-nextjs-laravel`
  - Herd backend: `/Users/shinhan/Herd/movieflix-api` (served at
    http://movieflix-api.test)
  - Frontend dev: `cd /Users/shinhan/movie-app-nextjs-laravel/frontend && npm run dev`
    → http://localhost:3000
  - Whole app in Docker: `docker compose up --build` (frontend :3000,
    backend :8000; data survives `down`, is deleted by `down -v`)
  - YouTube downloads need Docker container `bgutil-provider` running
    (`docker start bgutil-provider`, Docker Desktop open).
- Demo accounts (local only): admin@movieflix.test / password (admin),
  user@movieflix.test / password.
- Registration uses a 6-digit email code; in local dev the code is shown
  on screen (real email delivery needs SMTP in backend/.env).

## Standing rules (do not break)

- **Scope discipline:** change ONLY what the owner asks for or shows in a
  screenshot. Never re-theme, recolor, or restyle other sections. The
  design is settled: light theme, page background #F2F2F2, white cards,
  green accent (#16a34a), one unified sidebar on dashboard pages, dark
  mode via the toggle. The dark-home redesign was rejected twice — do
  not re-propose it, and do not remove the sidebar.
- The owner prefers the AI to fix files on his Mac directly rather than
  send him scripts. The Mac offers file access only — no shell — so
  installs and service restarts (e.g. `herd restart`) are the owner's
  Terminal steps; give exact copy-paste commands with real paths.
- Verify the Mac's actual files/logs before giving the next step. When
  something fails, name the side at fault first (his machine, the code,
  or the external service).
- Never promise a literal 100% on anything rate-limited or
  model-dependent. Backtests for his separate trading bots ran on sample
  data only — never present them as real performance.

## Admin AI Tools (Admin → AI Tools)

Six cards plus a subtitle translator, backed by Python tools in `tools/`:

1. **Khmer Dub** (`tools/khmer-dub/dub.py`) — one process: get a video
   (link, upload, or Mac file path) → subtitles (download, provided
   .srt, sibling .srt, or faster-whisper speech-to-text with word-level
   timing) → translate to Khmer (4 independent routes + pre-flight
   check) → VoxCPM2 voices → mix and auto-attach to the chosen movie.
   - Voices are per character: each line is tagged male/female by pitch
     analysis of the original audio; one cloned Khmer voice per gender.
   - Saved voice profiles in `~/.khmer-dub-voices/male.wav` and
     `female.wav` on the Mac override the per-video clone (male: a Khmer
     narrator from a Facebook video the owner chose; female: Khmer
     voice-over artist Thone Chanetha).
   - Voice quality: inference_timesteps=20, per-line loudness leveling,
     40 ms edge fades.
   - Mix: music stays, original voices are cut (center-channel vocal
     removal, RMS-checked, skipped for near-mono sources) plus deep
     padded ducking under each line; falls back to voice-only.
   - Long videos resume from `~/.khmer-dub-resume/` — pressing Start
     again with the same video continues instead of restarting.
   - Download safety: yt-dlp is told where ffmpeg lives
     (`--ffmpeg-location`, because PHP starts this script with a bare
     PATH) so it can merge YouTube's separate picture/sound files; if
     they still come back separate, dub.py joins them itself, and it
     checks the file has a picture right after download instead of
     failing at the final mix (2026-12-07: job vvE486kne9gn died at
     the mix with ffmpeg exit 234 because the "video" was sound-only).
   - A finished job shows a **Clear this video** button: removes the
     video from its movie and deletes all the job's files.
2. **Khmer Audio Translator** — audio file → speech-to-text → Khmer
   voice MP3, saved in a list with play/download.
3. **Video Cutter v2** (`tools/video-cut/cut.py`) — manual start/end
   cutting (original or vertical 9:16), plus **AI highlights mode**:
   loudness + scene-change analysis ranks the best moments and cuts
   the top 1/3/5 clips.
4. **Video Downloader** (`tools/video-download/download.py`) — saves a
   linked video into a chosen folder on the Mac (yt-dlp).
5. **AI Animation** (`tools/animation/animate.py`) — the admin writes a
   story as lines (each line picks the saved male/female Khmer voice
   and a scene number) and gives one picture per scene; the tool speaks
   the lines with the voice profiles and assembles a vertical
   1080x1920 video (camera moves cycle per scene — zoom in, zoom out,
   pan right, pan left — with 0.5s crossfades; burned-in Khmer
   subtitles via libass + Noto Sans Khmer), optionally attached to a
   movie. A scene can take up to 3 pictures (Pose 1/2/3): several
   poses play one after another like cartoon frames — the full-motion
   style of the Rnuth episode — while a single picture keeps the
   camera move. The card also takes a pasted story (one line per row,
   optional "voice | scene | text" prefixes) and an auto-translate
   option: English lines are translated to Khmer by the same
   four-route translator as the dub tool before speaking. Saved voice
   profiles can be previewed in the card (`GET /api/admin/voice-profiles`).
   Scene pictures are drawn by Muse in chat (the app has no image
   generator). First episodes (Dara & Yeay, "The Heavy Basket";
   "Rnuth the Pro Player") were produced with Muse as director in
   chat; the project lives at `~/workspace/khmer-avatar-videos` on
   Muse's machine (character bible + scripts + scene images).
6. **Video Joiner** (`tools/video-join/join.py`) — puts up to 10 clips
   (uploads and/or Mac file paths) together into ONE full video;
   every clip is normalized to the first clip's size, silent clips
   get a silent track, output is a single mp4.

Uploads are capped at 6 GB end-to-end (Herd nginx + PHP + app
validation). If the 2 MB limit ever returns after a Herd update, the
Mac file-path option bypasses uploads entirely.

## AI animation workstream (new, 2026-12-04)

Goal: AI animation / avatar videos for a Khmer audience, following the
"Claude + Higgsfield" tutorial pattern but with **Muse as the director**
(the owner has no Claude): script and character design, shot prompts,
generation, Khmer voiceover with the saved male/female voices above,
editing and final cut. The channel's master prompt and style lock live
in `docs/master-prompt.md` (adapted 2026-12-04 from the Higgsfield
documentary workflow, youtu.be/dEqRy-QURUI): plan before script,
character descriptions pasted word-for-word, every scene drawn in
2–3 action poses (pose animation replaces the paid Seedance video
step), thumbnail per episode, and original stories + the owner's own
voices as monetization protection.

- **OpenMontage** (agentic video production system, AGPL-3.0) is cloned
  at `~/workspace/OpenMontage` on Muse's machine, installed and
  verified (zero-key demo rendered end to end). Use it as a standalone
  tool — never copy its code into this repo (AGPL).
- Higgsfield connection (MCP) is being researched; the owner would need
  his own Higgsfield account if that path is chosen.

## Delivery checklist for code changes

1. Edit in the workspace copy, verify (frontend `npm run build`;
   Python tools `py_compile` + a real run test where possible).
2. Push the changed paths to GitHub main.
3. Copy backend files to the Herd path and frontend/tools files to the
   Mac clone path. Database changes go through a Desktop backup +
   round-trip, never blind writes.
