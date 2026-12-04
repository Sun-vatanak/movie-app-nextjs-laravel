"use client";

import { useEffect, useRef, useState } from "react";
import { fetchAdminStats, getSavedUser, type AuthUser } from "@/lib/auth";
import DashShell from "@/components/DashShell";
import { StarIcon } from "@/components/icons";
import {
  createAdminCategory,
  deleteAdminCategory,
  deleteAdminMovie,
  deleteAdminUser,
  fetchAdminCategories,
  fetchAdminMovies,
  fetchAdminUsers,
  renameAdminGenre,
  fetchDubJob,
  startCutJob,
  fetchCutJob,
  startDownloadJob,
  fetchDownloadJob,
  startAnimationJob,
  fetchAnimationJob,
  type AnimationLine,
  startJoinJob,
  fetchJoinJob,
  fetchVoiceProfiles,
  type VoiceProfile,
  startDubJob,
  deleteDubJob,
  startLocalDubJob,
  saveAdminMovie,
  translateAdminSrt,
  updateAdminUserRole,
  type AdminCategory,
  type AdminMovie,
  type AdminUser,
  type DubJob,
  type KhmerAudio,
  startAudioJob,
  fetchAudioJob,
  fetchKhmerAudios,
  type SrtCue,
} from "@/lib/admin";

interface Stats {
  users: number;
  movies: number;
  active_subscriptions: number;
  revenue: number;
}

const STEP_LABELS: Record<string, string> = {
  starting: "Starting…",
  downloading: "Downloading the video and catching the subtitles…",
  cutting: "Cutting the trailer…",
  translating: "Translating the subtitles to Khmer…",
  speaking: "VoxCPM2 is speaking the Khmer lines (the slow part)…",
  mixing: "Mixing the voice into the trailer…",
  done: "Done! The trailer is attached to the movie.",
  error: "Stopped with an error - see the log below.",
};

const STAGES = [
  { id: "downloading", label: "Download" },
  { id: "cutting", label: "Prepare video" },
  { id: "translating", label: "Translate" },
  { id: "speaking", label: "AI voice" },
  { id: "mixing", label: "Mix & attach" },
];

type Tab = "dashboard" | "movies" | "upload" | "categories" | "users" | "tools";

const emptyForm = {
  title: "",
  genre: "",
  year: "",
  rating: "",
  runtime: "",
  director: "",
  description: "",
  poster_url: "",
  video_url: "",
};

export default function AdminDashboard() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminUser, setAdminUser] = useState<AuthUser | null>(null);
  // The current section lives here and is passed down to the sidebar in
  // DashShell (adminTab / onAdminTabChange), so sidebar clicks switch it.
  const [tab, setTab] = useState<Tab>("dashboard");
  const [stats, setStats] = useState<Stats | null>(null);
  const [movies, setMovies] = useState<AdminMovie[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [newCategory, setNewCategory] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [posterFile, setPosterFile] = useState<File | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [renames, setRenames] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // ----- AI Tools tab: one-process Khmer dub -----
  const [pipeUrl, setPipeUrl] = useState("");
  const [pipeMovieId, setPipeMovieId] = useState("");
  const [pipeSeconds, setPipeSeconds] = useState("0");
  const [pipeLang, setPipeLang] = useState("zh");
  const [pipeQuality, setPipeQuality] = useState("1080");
  const [pipeSource, setPipeSource] = useState("link");
  const [ownVideoFile, setOwnVideoFile] = useState<File | null>(null);
  const [ownVideoPath, setOwnVideoPath] = useState("");
  const [ownSrtFile, setOwnSrtFile] = useState<File | null>(null);
  const [cutFile, setCutFile] = useState<File | null>(null);
  const [cutPath, setCutPath] = useState("");
  const [cutStart, setCutStart] = useState("0");
  const [cutEnd, setCutEnd] = useState("");
  const [cutAspect, setCutAspect] = useState("original");
  const [cutMode, setCutMode] = useState("manual");
  const [cutCount, setCutCount] = useState("3");
  const [cutLength, setCutLength] = useState("60");
  const [cutError, setCutError] = useState("");
  const [cutJob, setCutJob] = useState<DubJob | null>(null);
  const [cutJobId, setCutJobId] = useState<string | null>(null);
  const [dlUrl, setDlUrl] = useState("");
  const [dlQuality, setDlQuality] = useState("1080");
  const [dlFolder, setDlFolder] = useState("");
  const [dlError, setDlError] = useState("");
  const [dlJob, setDlJob] = useState<DubJob | null>(null);
  const [dlJobId, setDlJobId] = useState<string | null>(null);
  const [animTitle, setAnimTitle] = useState("");
  const [animMovieId, setAnimMovieId] = useState("");
  const [animLines, setAnimLines] = useState<AnimationLine[]>([
    { voice: "male", text: "", scene: 1 },
    { voice: "female", text: "", scene: 1 },
  ]);
  const [animSceneFiles, setAnimSceneFiles] = useState<Record<number, File | null>>({});
  const [animScenePaths, setAnimScenePaths] = useState<Record<number, string>>({});
  const [animPoseFiles, setAnimPoseFiles] = useState<Record<string, File | null>>({});
  const [animError, setAnimError] = useState("");
  const [animJob, setAnimJob] = useState<DubJob | null>(null);
  const [animJobId, setAnimJobId] = useState<string | null>(null);
  const [joinFiles, setJoinFiles] = useState<File[]>([]);
  const [joinPaths, setJoinPaths] = useState("");
  const [joinError, setJoinError] = useState("");
  const [joinJob, setJoinJob] = useState<DubJob | null>(null);
  const [joinJobId, setJoinJobId] = useState<string | null>(null);
  const [voiceProfiles, setVoiceProfiles] = useState<VoiceProfile[]>([]);
  const [animStory, setAnimStory] = useState("");
  const [animTranslate, setAnimTranslate] = useState(false);
  const [audFile, setAudFile] = useState<File | null>(null);
  const [audPath, setAudPath] = useState("");
  const [audLang, setAudLang] = useState("zh");
  const [audError, setAudError] = useState("");
  const [audJob, setAudJob] = useState<DubJob | null>(null);
  const [audJobId, setAudJobId] = useState<string | null>(null);
  const [audios, setAudios] = useState<KhmerAudio[]>([]);
  const [audiosLoaded, setAudiosLoaded] = useState(false);
  const [pipeError, setPipeError] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStartedAt, setJobStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [job, setJob] = useState<DubJob | null>(null);
  const [srtFile, setSrtFile] = useState<File | null>(null);
  const [srtLang, setSrtLang] = useState("zh");
  const [srtBusy, setSrtBusy] = useState(false);
  const [srtError, setSrtError] = useState("");
  const [srtResult, setSrtResult] = useState<{ cues: SrtCue[]; srt: string } | null>(null);

  async function loadAll() {
    const [s, m, u, c] = await Promise.all([
      fetchAdminStats(),
      fetchAdminMovies(),
      fetchAdminUsers().catch(() => [] as AdminUser[]),
      fetchAdminCategories().catch(() => [] as AdminCategory[]),
    ]);
    setStats(s);
    setMovies(m);
    setUsers(u);
    setCategories(c);
  }

  async function onTranslateSrt() {
    if (!srtFile) return;
    setSrtBusy(true);
    setSrtError("");
    setSrtResult(null);
    try {
      setSrtResult(await translateAdminSrt(srtFile, srtLang));
    } catch (e) {
      setSrtError(e instanceof Error ? e.message : "Translation failed.");
    } finally {
      setSrtBusy(false);
    }
  }

  function downloadKhmerSrt() {
    if (!srtResult) return;
    const blob = new Blob([srtResult.srt], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "subtitle_khmer.srt";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function onStartDub() {
    setPipeError("");
    setJob(null);
    setJobStartedAt(Date.now());
    setElapsed(0);
    try {
      const j = pipeSource === "file"
        ? await startLocalDubJob(Number(pipeMovieId), Number(pipeSeconds), pipeLang, {
            videoFile: ownVideoFile,
            videoPath: ownVideoPath.trim(),
            srtFile: ownSrtFile,
          })
        : await startDubJob(pipeUrl.trim(), Number(pipeMovieId), Number(pipeSeconds), pipeLang, Number(pipeQuality));
      setJob(j);
      setJobId(j.id);
    } catch (e) {
      setPipeError(e instanceof Error ? e.message : "Could not start the dub job.");
    }
  }

  async function onStartCut() {
    setCutError("");
    setCutJob(null);
    try {
      const j = await startCutJob({
        videoFile: cutFile,
        videoPath: cutPath.trim(),
        start: cutStart.trim(),
        end: cutEnd.trim(),
        aspect: cutAspect,
        mode: cutMode,
        count: Number(cutCount),
        length: Number(cutLength),
      });
      setCutJob(j);
      setCutJobId(j.id);
    } catch (e) {
      setCutError(e instanceof Error ? e.message : "Could not start the cut job.");
    }
  }

  // Poll the running cut job until it finishes.
  useEffect(() => {
    if (!cutJobId) return;
    let stop = false;
    let timer = 0;
    const tick = async () => {
      try {
        const j = await fetchCutJob(cutJobId);
        if (stop) return;
        setCutJob(j);
        if (j.status === "running") {
          timer = window.setTimeout(tick, 2500);
        }
      } catch {
        if (!stop) timer = window.setTimeout(tick, 2500);
      }
    };
    tick();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [cutJobId]);

  async function onStartDownload() {
    setDlError("");
    setDlJob(null);
    try {
      const j = await startDownloadJob(dlUrl.trim(), Number(dlQuality), dlFolder.trim());
      setDlJob(j);
      setDlJobId(j.id);
    } catch (e) {
      setDlError(e instanceof Error ? e.message : "Could not start the download.");
    }
  }

  // Poll the running download until it finishes.
  useEffect(() => {
    if (!dlJobId) return;
    let stop = false;
    let timer = 0;
    const tick = async () => {
      try {
        const j = await fetchDownloadJob(dlJobId);
        if (stop) return;
        setDlJob(j);
        if (j.status === "running") {
          timer = window.setTimeout(tick, 3000);
        }
      } catch {
        if (!stop) timer = window.setTimeout(tick, 3000);
      }
    };
    tick();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [dlJobId]);

  /** Fill the line rows from the pasted story. One line per row of
   *  text; optional prefixes: "male | 2 | text", "female | text" or
   *  just the text (male voice, scenes in order). */
  function onUseStory() {
    setAnimError("");
    const parsed: AnimationLine[] = [];
    for (const raw of animStory.split("\n")) {
      const row = raw.trim();
      if (!row) continue;
      const parts = row.split("|").map((p) => p.trim());
      let voice: AnimationLine["voice"] = "male";
      let scene = Math.min(parsed.length + 1, 6);
      let text = row;
      const isVoice = (v: string) => ["male", "m", "female", "f"].includes(v.toLowerCase());
      if (parts.length >= 3 && isVoice(parts[0])) {
        voice = parts[0].toLowerCase().startsWith("f") ? "female" : "male";
        const sc = Number(parts[1]);
        if (sc >= 1 && sc <= 6) scene = sc;
        text = parts.slice(2).join(" | ");
      } else if (parts.length === 2 && isVoice(parts[0])) {
        voice = parts[0].toLowerCase().startsWith("f") ? "female" : "male";
        text = parts[1];
      } else if (parts.length === 2 && Number(parts[0]) >= 1 && Number(parts[0]) <= 6) {
        scene = Number(parts[0]);
        text = parts[1];
      }
      if (text) parsed.push({ voice, text, scene });
      if (parsed.length >= 12) break;
    }
    if (!parsed.length) {
      setAnimError("The story box is empty - paste one line per row first.");
      return;
    }
    setAnimLines(parsed);
  }

  async function onStartAnimation() {
    setAnimError("");
    const lines = animLines.filter((l) => l.text.trim());
    if (!lines.length) {
      setAnimError("Write at least one story line first.");
      return;
    }
    const usedScenes = Array.from(new Set(lines.map((l) => l.scene))).sort((a, b) => a - b);
    for (const s of usedScenes) {
      if (!animSceneFiles[s] && !(animScenePaths[s] || "").trim()) {
        setAnimError(`Scene ${s} has no picture yet - upload one or give its path on this Mac.`);
        return;
      }
    }
    const form = new FormData();
    form.set("title", animTitle);
    if (animMovieId) form.set("movie_id", animMovieId);
    form.set("lines", JSON.stringify(lines));
    if (animTranslate) form.set("translate", "1");
    for (const s of usedScenes) {
      const f = animSceneFiles[s];
      if (f) form.set(`scene${s}`, f);
      else form.set(`scene_path${s}`, (animScenePaths[s] || "").trim());
      for (const p of [2, 3]) {
        const pf = animPoseFiles[`${s}-${p}`];
        if (pf) form.set(`scene${s}pose${p}`, pf);
      }
    }
    try {
      const job = await startAnimationJob(form);
      setAnimJob(job);
      setAnimJobId(job.id);
    } catch (e) {
      setAnimError(e instanceof Error ? e.message : "Could not start the animation.");
    }
  }

  // Poll the running animation until it finishes.
  useEffect(() => {
    if (!animJobId) return;
    let stop = false;
    let timer = 0;
    const tick = async () => {
      try {
        const j = await fetchAnimationJob(animJobId);
        if (stop) return;
        setAnimJob(j);
        if (j.status === "running") {
          timer = window.setTimeout(tick, 3000);
        }
      } catch {
        if (!stop) timer = window.setTimeout(tick, 3000);
      }
    };
    tick();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [animJobId]);

  async function onStartJoin() {
    setJoinError("");
    const pathCount = joinPaths.split("\n").map((p) => p.trim()).filter(Boolean).length;
    if (joinFiles.length + pathCount < 2) {
      setJoinError("Pick at least two videos to join into one.");
      return;
    }
    const form = new FormData();
    for (const f of joinFiles) form.append("videos[]", f);
    if (joinPaths.trim()) form.set("paths", joinPaths);
    try {
      const job = await startJoinJob(form);
      setJoinJob(job);
      setJoinJobId(job.id);
    } catch (e) {
      setJoinError(e instanceof Error ? e.message : "Could not start the join.");
    }
  }

  // Poll the running join until it finishes.
  useEffect(() => {
    if (!joinJobId) return;
    let stop = false;
    let timer = 0;
    const tick = async () => {
      try {
        const j = await fetchJoinJob(joinJobId);
        if (stop) return;
        setJoinJob(j);
        if (j.status === "running") {
          timer = window.setTimeout(tick, 3000);
        }
      } catch {
        if (!stop) timer = window.setTimeout(tick, 3000);
      }
    };
    tick();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [joinJobId]);

  async function refreshAudios() {
    try {
      setAudios(await fetchKhmerAudios());
    } catch {
      // The list is best-effort; the rest of the tab still works.
    } finally {
      setAudiosLoaded(true);
    }
  }

  // Load the Khmer audio list when the AI Tools tab opens.
  useEffect(() => {
    if (tab === "tools") {
      refreshAudios();
      fetchVoiceProfiles().then(setVoiceProfiles).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  async function onStartAudio() {
    setAudError("");
    setAudJob(null);
    try {
      const j = await startAudioJob({
        audioFile: audFile,
        audioPath: audPath.trim(),
        lang: audLang,
      });
      setAudJob(j);
      setAudJobId(j.id);
    } catch (e) {
      setAudError(e instanceof Error ? e.message : "Could not start the audio job.");
    }
  }

  // Poll the audio job; refresh the list when it lands.
  useEffect(() => {
    if (!audJobId) return;
    let stop = false;
    let timer = 0;
    const tick = async () => {
      try {
        const j = await fetchAudioJob(audJobId);
        if (stop) return;
        setAudJob(j);
        if (j.status === "running") {
          timer = window.setTimeout(tick, 4000);
        } else if (j.status === "done") {
          refreshAudios();
        }
      } catch {
        if (!stop) timer = window.setTimeout(tick, 4000);
      }
    };
    tick();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audJobId]);

  // Auto-pick the first movie so Start is ready to press.
  useEffect(() => {
    if (!pipeMovieId && movies.length > 0) {
      setPipeMovieId(String(movies[0].id));
    }
  }, [movies, pipeMovieId]);


  // Tick the elapsed-time clock while a job runs.
  useEffect(() => {
    if (!jobStartedAt || job?.status !== "running") return;
    const t = window.setInterval(
      () => setElapsed(Math.floor((Date.now() - jobStartedAt) / 1000)),
      1000
    );
    return () => window.clearInterval(t);
  }, [jobStartedAt, job?.status]);

  async function onClearJob() {
    if (!job) return;
    if (!window.confirm("Clear this video? It will be removed from the movie and all of its files deleted. This cannot be undone.")) return;
    try {
      await deleteDubJob(job.id);
      setJob(null);
      setJobId(null);
      setPipeError("");
      loadAll().catch(() => {});
    } catch (e) {
      setPipeError(e instanceof Error ? e.message : "Could not clear the video.");
    }
  }

  // Poll the running dub job until it finishes.
  useEffect(() => {
    if (!jobId) return;
    let stop = false;
    let timer = 0;
    const tick = async () => {
      try {
        const j = await fetchDubJob(jobId);
        if (stop) return;
        setJob(j);
        if (j.status === "running") {
          timer = window.setTimeout(tick, 4000);
        } else if (j.status === "done") {
          loadAll().catch(() => {});
        }
      } catch {
        if (!stop) timer = window.setTimeout(tick, 6000);
      }
    };
    timer = window.setTimeout(tick, 1500);
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [jobId]);

  useEffect(() => {
    const user = getSavedUser();
    if (!user || user.role !== "admin") {
      setError("Admins only. Log in with the admin demo account.");
      return;
    }
    setIsAdmin(true);
    setAdminUser(user);
    // Sidebar links from other pages open the admin at a section: /admin?tab=movies
    const param = new URLSearchParams(window.location.search).get("tab");
    if (param && ["dashboard", "movies", "upload", "categories", "users", "tools"].includes(param)) {
      setTab(param as Tab);
    }
    loadAll().catch((e) => setError(e.message));
  }, []);

  function set(field: string, value: string) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function pickPoster(file: File | null) {
    setPosterFile(file);
    setPreview(file ? URL.createObjectURL(file) : form.poster_url);
  }

  function startEdit(movie: AdminMovie) {
    setEditingId(movie.id);
    setForm({
      title: movie.title,
      genre: movie.genre,
      year: String(movie.year),
      rating: String(movie.rating),
      runtime: String(movie.runtime),
      director: movie.director,
      description: movie.description,
      poster_url: movie.poster_url,
      video_url: movie.video_url ?? "",
    });
    setPosterFile(null);
    setVideoFile(null);
    setPreview(movie.poster_url);
    setNotice("");
    setTab("upload");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetForm() {
    setEditingId(null);
    setForm(emptyForm);
    setPosterFile(null);
    setVideoFile(null);
    setPreview("");
    if (fileRef.current) fileRef.current.value = "";
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v));
      if (posterFile) fd.append("poster", posterFile);
      if (videoFile) fd.append("video", videoFile);
      const saved = await saveAdminMovie(fd, editingId ?? undefined);
      setNotice(editingId ? `Updated "${saved.title}".` : `Added "${saved.title}".`);
      resetForm();
      await loadAll();
      setTab("movies");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Saving failed.");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(movie: AdminMovie) {
    if (!window.confirm(`Delete "${movie.title}"?`)) return;
    setError("");
    try {
      await deleteAdminMovie(movie.id);
      setNotice(`Deleted "${movie.title}".`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    }
  }

  async function onRoleChange(user: AdminUser, role: string) {
    setError("");
    setNotice("");
    try {
      await updateAdminUserRole(user.id, role);
      setNotice(`${user.name} is now ${role === "admin" ? "an admin" : "a user"}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Changing the role failed.");
    }
  }

  async function onDeleteUser(user: AdminUser) {
    if (!window.confirm(`Delete user "${user.name}" (${user.email})? This cannot be undone.`)) return;
    setError("");
    setNotice("");
    try {
      await deleteAdminUser(user.id);
      setNotice(`Deleted user "${user.name}".`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Deleting the user failed.");
    }
  }

  async function onRenameGenre(from: string) {
    const to = (renames[from] ?? from).trim();
    if (!to || to === from) return;
    setError("");
    setNotice("");
    try {
      const result = await renameAdminGenre(from, to);
      setNotice(`Category "${from}" renamed to "${result.genre}" (${result.updated} movies updated).`);
      setRenames((r) => {
        const next = { ...r };
        delete next[from];
        return next;
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Renaming the category failed.");
    }
  }

  async function onAddCategory(e: React.FormEvent) {
    e.preventDefault();
    const name = newCategory.trim();
    if (!name) return;
    setError("");
    setNotice("");
    try {
      await createAdminCategory(name);
      setNotice(`Category "${name}" added. You can now pick it when uploading a movie.`);
      setNewCategory("");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Adding the category failed.");
    }
  }

  async function onDeleteCategory(cat: AdminCategory) {
    if (cat.id === null) return;
    if (!window.confirm(`Delete the empty category "${cat.name}"?`)) return;
    setError("");
    setNotice("");
    try {
      await deleteAdminCategory(cat.id);
      setNotice(`Category "${cat.name}" deleted.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Deleting the category failed.");
    }
  }

  if (!isAdmin) {
    return (
      <main className="page">
        <h1>Admin Dashboard</h1>
        <p className="error" role="alert">{error || "Checking access…"} <a href="/login">Go to login</a></p>
      </main>
    );
  }

  // Derived report data
  const genreMap = new Map<string, { count: number; ratingSum: number }>();
  movies.forEach((m) => {
    const g = genreMap.get(m.genre) ?? { count: 0, ratingSum: 0 };
    g.count += 1;
    g.ratingSum += Number(m.rating);
    genreMap.set(m.genre, g);
  });
  const genreStats = Array.from(genreMap.entries())
    .map(([name, g]) => ({ name, count: g.count, avg: g.ratingSum / g.count }))
    .sort((a, b) => b.count - a.count);
  const maxGenreCount = genreStats[0]?.count ?? 1;
  const topRated = [...movies].sort((a, b) => Number(b.rating) - Number(a.rating)).slice(0, 5);
  const newestUsers = users.slice(0, 5);
  // Categories come from the API (stored categories, including empty ones);
  // if that endpoint is unavailable, fall back to the genres on movies.
  const catAvg = new Map(genreStats.map((g) => [g.name, g.avg]));
  const displayCats: AdminCategory[] =
    categories.length > 0
      ? categories
      : genreStats.map((g) => ({ id: null, name: g.name, movies_count: g.count }));

  return (
    <DashShell active="admin" user={adminUser} adminTab={tab} onAdminTabChange={(t) => setTab(t as Tab)}>
      <section className="box section">
        <div className="box-head"><h2>Admin Dashboard</h2></div>
        <p className="meta">Use the sidebar to switch sections: Dashboard, Movies, Upload Movie, Categories and User.</p>
      </section>

      {notice && <p className="success" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {/* ---------- Dashboard / report ---------- */}
      {tab === "dashboard" && (
        <>
          {stats && (
            <section className="stats">
              <div className="stat"><strong>{stats.users}</strong><span>Registered users</span></div>
              <div className="stat"><strong>{stats.movies}</strong><span>Movies</span></div>
              <div className="stat"><strong>{stats.active_subscriptions}</strong><span>Active subscriptions</span></div>
              <div className="stat"><strong>${stats.revenue.toFixed(2)}</strong><span>Revenue (paid)</span></div>
            </section>
          )}

          <div className="report-grid">
            <section className="box section">
              <div className="box-head"><h2>Catalog by category</h2></div>
              {genreStats.length === 0 && <p className="meta">No movies yet.</p>}
              {genreStats.map((g) => (
                <div className="genre-row" key={g.name}>
                  <span>{g.name}</span>
                  <span className="genre-bar"><i style={{ width: `${(g.count / maxGenreCount) * 100}%` }} /></span>
                  <strong>{g.count}</strong>
                </div>
              ))}
            </section>

            <section className="box section">
              <div className="box-head"><h2>Top rated movies</h2></div>
              {topRated.map((m) => (
                <div className="mini-row" key={m.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="thumb" src={m.poster_url} alt="" />
                  <span className="mini-title">{m.title}</span>
                  <span className="meta"><StarIcon size={13} className="inline-icon" /> {Number(m.rating).toFixed(1)}</span>
                </div>
              ))}
            </section>
          </div>

          <section className="box section">
            <div className="box-head"><h2>Newest members</h2></div>
            {newestUsers.length === 0 && <p className="meta">No registered users yet.</p>}
            {newestUsers.map((u) => (
              <div className="mini-row" key={u.id}>
                {u.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="user-avatar" src={u.avatar_url} alt="" />
                ) : (
                  <span className="user-initial">{u.name.charAt(0).toUpperCase()}</span>
                )}
                <span className="mini-title">{u.name}<br /><span className="meta">{u.email}</span></span>
                <span className="role-badge">{u.role}</span>
              </div>
            ))}
          </section>
        </>
      )}

      {/* ---------- Upload / edit movie ---------- */}
      {tab === "upload" && (
        <section className="box section">
          <div className="box-head"><h2>{editingId ? "Edit movie" : "Upload a movie"}</h2></div>
          <form className="form movie-form form-in-box" onSubmit={onSubmit}>
            <label>Title<input value={form.title} onChange={(e) => set("title", e.target.value)} required /></label>
            <label>Director<input value={form.director} onChange={(e) => set("director", e.target.value)} required /></label>
            <label>Genre<input value={form.genre} onChange={(e) => set("genre", e.target.value)} required placeholder="Action, Drama…" list="genre-options" /></label>
            <datalist id="genre-options">
              {displayCats.map((c) => (
                <option key={c.name} value={c.name} />
              ))}
            </datalist>
            <label>Year<input type="number" min={1900} max={2100} value={form.year} onChange={(e) => set("year", e.target.value)} required /></label>
            <label>Rating (0–10)<input type="number" step="0.1" min={0} max={10} value={form.rating} onChange={(e) => set("rating", e.target.value)} required /></label>
            <label>Runtime (minutes)<input type="number" min={1} value={form.runtime} onChange={(e) => set("runtime", e.target.value)} required /></label>
            <label className="wide">Description
              <textarea value={form.description} onChange={(e) => set("description", e.target.value)} required rows={3} />
            </label>
            <label className="wide">Upload poster image (jpg, png, webp, max 5 MB)
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => pickPoster(e.target.files?.[0] ?? null)} />
            </label>
            <label className="wide">…or poster image URL
              <input type="url" value={form.poster_url} onChange={(e) => { set("poster_url", e.target.value); if (!posterFile) setPreview(e.target.value); }} placeholder="https://…" />
            </label>
            {preview && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="poster-preview" src={preview} alt="Poster preview" />
            )}
            <label className="wide">Upload video file (mp4, webm, mov, max 200 MB)
              <input type="file" accept="video/mp4,video/webm,video/quicktime" onChange={(e) => setVideoFile(e.target.files?.[0] ?? null)} />
            </label>
            {videoFile && <p className="meta wide">Selected video: {videoFile.name} ({(videoFile.size / 1024 / 1024).toFixed(1)} MB)</p>}
            <label className="wide">…or video URL
              <input type="url" value={form.video_url} onChange={(e) => set("video_url", e.target.value)} placeholder="https://…/movie.mp4" />
            </label>
            <div className="row wide">
              <button className="primary-btn" type="submit" disabled={busy}>
                {busy ? "Saving…" : editingId ? "Save changes" : "Add movie"}
              </button>
              {editingId && <button type="button" className="close-btn" onClick={resetForm}>Cancel edit</button>}
            </div>
          </form>
        </section>
      )}

      {/* ---------- Movies ---------- */}
      {tab === "movies" && (
        <section className="box section">
          <div className="box-head"><h2>All movies ({movies.length})</h2></div>
          <div className="table-wrap">
            <table className="admin-table">
              <thead>
                <tr><th>Poster</th><th>Title</th><th>Genre</th><th>Year</th><th>Rating</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {movies.map((m) => (
                  <tr key={m.id}>
                    <td>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img className="thumb" src={m.poster_url} alt="" />
                    </td>
                    <td>{m.title}<br /><span className="meta">{m.director}</span></td>
                    <td>{m.genre}</td>
                    <td>{m.year}</td>
                    <td><StarIcon size={13} className="inline-icon" /> {Number(m.rating).toFixed(1)}</td>
                    <td>
                      <div className="row">
                        <button className="list-btn" onClick={() => startEdit(m)}>Edit</button>
                        <button className="close-btn" onClick={() => onDelete(m)}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ---------- Categories ---------- */}
      {tab === "categories" && (
        <section className="box section">
          <div className="box-head"><h2>Categories</h2></div>
          <p className="meta">Add a new category here — it shows in this list right away, and you can pick it when uploading a movie. Rename updates every movie in the category.</p>
          <form className="cat-add" onSubmit={onAddCategory}>
            <input
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder="New category name, e.g. Horror"
              aria-label="New category name"
            />
            <button className="primary-btn" type="submit">Add category</button>
          </form>
          <div className="admin-cat-grid">
            {displayCats.map((g) => (
              <div className="cat-card" key={g.name}>
                <strong>{g.name}</strong>
                <p className="meta">
                  {g.movies_count} movie{g.movies_count === 1 ? "" : "s"}
                  {g.movies_count > 0 && catAvg.has(g.name) ? ` · avg rating ${catAvg.get(g.name)!.toFixed(1)}` : ""}
                </p>
                <div className="cat-rename">
                  <input
                    value={renames[g.name] ?? g.name}
                    onChange={(e) => setRenames((r) => ({ ...r, [g.name]: e.target.value }))}
                    aria-label={`New name for ${g.name}`}
                  />
                  <button className="list-btn" onClick={() => onRenameGenre(g.name)}>Rename</button>
                </div>
                {g.movies_count === 0 && g.id !== null && (
                  <button className="close-btn cat-delete" onClick={() => onDeleteCategory(g)}>Delete category</button>
                )}
              </div>
            ))}
          </div>
          {displayCats.length === 0 && <p className="meta">No categories yet — add your first one above.</p>}
        </section>
      )}

      {/* ---------- Users ---------- */}
      {tab === "users" && (
        <section className="box section">
          <div className="box-head"><h2>All registered users ({users.length})</h2></div>
          <div className="table-wrap">
            <table className="admin-table">
              <thead>
                <tr><th>User</th><th>Role</th><th>Plan</th><th>Joined</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div className="user-cell">
                        {u.avatar_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img className="user-avatar" src={u.avatar_url} alt="" />
                        ) : (
                          <span className="user-initial">{u.name.charAt(0).toUpperCase()}</span>
                        )}
                        <span>{u.name}<br /><span className="meta">{u.email}</span></span>
                      </div>
                    </td>
                    <td>
                      <select
                        className="role-select"
                        value={u.role}
                        disabled={u.id === adminUser?.id}
                        onChange={(e) => onRoleChange(u, e.target.value)}
                        aria-label={`Role for ${u.name}`}
                      >
                        <option value="user">user</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                    <td>{u.active_subscription?.plan?.name ?? "—"}</td>
                    <td>{new Date(u.created_at).toLocaleDateString()}</td>
                    <td>
                      <button
                        className="close-btn"
                        disabled={u.id === adminUser?.id}
                        onClick={() => onDeleteUser(u)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="meta">You cannot change your own role or delete your own account.</p>
        </section>
      )}

      {tab === "tools" && (
        <section className="box section">
          <div className="box-head"><h2>AI Tools</h2></div>

          <div className="tool-card">
            <h3>Khmer Dub - one process 🎙️</h3>
            <p className="meta">Paste a video link - or use your own video file - choose the movie, press Start. One process does everything: get the video, catch the original subtitles (Chinese or English; if a video has none, it listens to the sound and makes them), translate them to Khmer, let VoxCPM2 speak them, mix the voice in, and attach it to the movie. Only use videos you have the right to use.</p>
            <div className="tool-row">
              <select value={pipeSource} onChange={(e) => setPipeSource(e.target.value)} aria-label="Video source">
                <option value="link">Source: Video link</option>
                <option value="file">Source: My video file</option>
              </select>
              {pipeSource === "link" ? (
                <input type="text" placeholder="Video page or file link (YouTube, Bilibili, mp4...)" value={pipeUrl} onChange={(e) => setPipeUrl(e.target.value)} aria-label="Video link" />
              ) : (
                <>
                  <input type="file" accept="video/*,.mkv,.mp4,.mov,.webm,.avi" onChange={(e) => setOwnVideoFile(e.target.files?.[0] ?? null)} aria-label="Your video file" />
                  <input type="text" placeholder="...or the file path on this Mac (best for big files), e.g. /Users/you/Desktop/movie.mp4" value={ownVideoPath} onChange={(e) => setOwnVideoPath(e.target.value)} aria-label="Video file path on this Mac" />
                  <label className="meta">Subtitle (.srt, optional)
                    <input type="file" accept=".srt" onChange={(e) => setOwnSrtFile(e.target.files?.[0] ?? null)} aria-label="Subtitle file (optional)" />
                  </label>
                </>
              )}
              <select value={pipeMovieId} onChange={(e) => setPipeMovieId(e.target.value)} aria-label="Movie">
                <option value="">Choose a movie…</option>
                {movies.map((m) => (<option key={m.id} value={m.id}>{m.title}</option>))}
              </select>
              <select value={pipeSeconds} onChange={(e) => setPipeSeconds(e.target.value)} aria-label="Length">
                <option value="0">Full video - same length as your video</option>
                <option value="60">Trailer: 60 seconds</option>
                <option value="90">Trailer: 90 seconds</option>
                <option value="120">Trailer: 120 seconds</option>
              </select>
              <select value={pipeLang} onChange={(e) => setPipeLang(e.target.value)} aria-label="Video language">
                <option value="zh">Subtitles: Chinese</option>
                <option value="en">Subtitles: English</option>
              </select>
              {pipeSource === "link" && (<select value={pipeQuality} onChange={(e) => setPipeQuality(e.target.value)} aria-label="Video quality">
                <option value="2160">Quality: 4K (2160p)</option>
                <option value="1440">Quality: 1440p (2K)</option>
                <option value="1080">Quality: 1080p</option>
                <option value="720">Quality: 720p</option>
                <option value="480">Quality: 480p</option>
                <option value="0">Quality: Best available</option>
              </select>)}
              <button className="primary-btn" disabled={(pipeSource === "link" ? !pipeUrl.trim() : !ownVideoFile && !ownVideoPath.trim()) || !pipeMovieId || job?.status === "running"} onClick={onStartDub}>{job?.status === "running" ? (<><span className="spinner" /> Working…</>) : "Start - make Khmer version"}</button>
            </div>
            {!pipeMovieId && <p className="meta"><strong>Choose a movie first</strong> - the Start button unlocks when a movie is picked.</p>}
            <p className="meta">Full video works for 1-8 hour videos too. The voice step takes roughly 15 seconds per subtitle line, so a 1-hour video can take a few hours and an 8-hour one runs overnight - leave the Mac on, press Start once, and if it ever stops, press Start again with the same video: it resumes where it left off instead of starting over.</p>
            {pipeError && <p className="form-error">{pipeError}</p>}
            {job && (
              <div className="job-status">
                <div className="job-steps">
                  {STAGES.map((st, idx) => {
                    const stageIdx = job.step === "done" ? STAGES.length : Math.max(0, STAGES.findIndex((x) => x.id === job.step));
                    const state = job.status === "done" || idx < stageIdx ? "done" : idx === stageIdx ? (job.status === "error" ? "error" : "active") : "todo";
                    return (
                      <div key={st.id} className={`job-step-item ${state}`}>
                        <span className="job-step-dot">{state === "done" ? "✓" : state === "error" ? "✕" : state === "active" ? <span className="spinner" /> : idx + 1}</span>
                        <span>{st.label}</span>
                      </div>
                    );
                  })}
                </div>
                <p className="job-step">{STEP_LABELS[job.step] ?? job.step}{job.detail ? ` (${job.detail})` : ""}{job.status === "running" && elapsed > 0 ? ` · ${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}` : ""}</p>
                {job.status === "done" && job.video_url && (
                  <video className="job-video" src={job.video_url} controls preload="metadata" />
                )}
                {(job.status === "done" || job.status === "error") && (
                  <div className="tool-row">
                    <button className="close-btn" onClick={onClearJob}>Clear this video — remove it and delete its files</button>
                  </div>
                )}
                {job.log && <pre className="job-log">{job.log}</pre>}
              </div>
            )}
            <p className="meta">First time only, the Mac needs the tools installed in Terminal: <code>pip3 install yt-dlp deep-translator voxcpm soundfile numpy curl-cffi</code> and <code>brew install ffmpeg</code>. The voice step is slow on a Mac without a graphics card, and Khmer is not in VoxCPM2's official language list, so the voice may not sound perfect - the translated subtitles are exact.</p>
          </div>

          <div className="tool-card">
            <h3>Khmer Audio Translator 🎧</h3>
            <p className="meta">Upload an audio file (MP3, WAV, M4A...) with Chinese or English speech - the tool listens to it, translates it, and speaks it back in one Khmer voice. Finished audios are saved in the list below: play them or download the MP3.</p>
            <div className="tool-row">
              <input type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac" onChange={(e) => setAudFile(e.target.files?.[0] ?? null)} aria-label="Audio file" />
              <input type="text" placeholder="...or the audio path on this Mac" value={audPath} onChange={(e) => setAudPath(e.target.value)} aria-label="Audio file path on this Mac" />
              <select value={audLang} onChange={(e) => setAudLang(e.target.value)} aria-label="Speech language">
                <option value="zh">Speech: Chinese</option>
                <option value="en">Speech: English</option>
              </select>
              <button className="primary-btn" disabled={(!audFile && !audPath.trim()) || audJob?.status === "running"} onClick={onStartAudio}>{audJob?.status === "running" ? (<><span className="spinner" /> Working…</>) : "Translate audio"}</button>
            </div>
            {audError && <p className="form-error">{audError}</p>}
            {audJob && (
              <div className="job-status">
                <p className="job-step">{audJob.status === "done" ? "Done ✓ - the Khmer audio is in the list below" : audJob.status === "error" ? `Stopped with an error${audJob.detail ? ` - ${audJob.detail}` : ""}` : `${STEP_LABELS[audJob.step] ?? audJob.step}${audJob.detail ? ` (${audJob.detail})` : ""}`}</p>
                {audJob.log && <pre className="job-log">{audJob.log}</pre>}
              </div>
            )}
            <div className="tool-row">
              <strong>Khmer audio list</strong>
              <button className="primary-btn" onClick={refreshAudios}>Refresh list</button>
            </div>
            {audiosLoaded && audios.length === 0 && <p className="meta">No Khmer audios yet - translate one above and it will appear here.</p>}
            {audios.map((a) => (
              <div key={a.job_id} className="job-status">
                <p className="job-step">{a.title} · {new Date(a.created_at).toLocaleString()} · {(a.size / (1024 * 1024)).toFixed(1)} MB</p>
                <audio controls src={a.audio_url} style={{ width: "100%" }} />
                <p className="meta"><a href={a.audio_url} download>Download MP3</a></p>
              </div>
            ))}
          </div>

          <div className="tool-card">
            <h3>Video Cutter - for Facebook / YouTube ✂️</h3>
            <p className="meta">Cut clips out of a video you already have, ready to post. Pick the times yourself, or let the AI find the best moments - it listens for the loudest, most exciting parts and watches for scene changes, then cuts the top moments for you. Vertical (9:16) is for Facebook Reels and YouTube Shorts. Cutting does not change who owns a video - only post videos you have the right to use.</p>
            <div className="tool-row">
              <input type="file" accept="video/*,.mkv,.mp4,.mov,.webm,.avi" onChange={(e) => setCutFile(e.target.files?.[0] ?? null)} aria-label="Video file to cut" />
              <input type="text" placeholder="...or the file path on this Mac" value={cutPath} onChange={(e) => setCutPath(e.target.value)} aria-label="Video file path on this Mac" />
              <select value={cutMode} onChange={(e) => setCutMode(e.target.value)} aria-label="Cut mode">
                <option value="manual">I pick the times</option>
                <option value="auto">AI picks the best moments</option>
              </select>
              {cutMode === "manual" ? (
                <>
                  <input type="text" placeholder="Start (0, 1:30, 1:02:03)" value={cutStart} onChange={(e) => setCutStart(e.target.value)} aria-label="Start time" />
                  <input type="text" placeholder="End (optional)" value={cutEnd} onChange={(e) => setCutEnd(e.target.value)} aria-label="End time" />
                </>
              ) : (
                <>
                  <select value={cutCount} onChange={(e) => setCutCount(e.target.value)} aria-label="How many clips">
                    <option value="1">1 clip</option>
                    <option value="3">3 clips</option>
                    <option value="5">5 clips</option>
                  </select>
                  <select value={cutLength} onChange={(e) => setCutLength(e.target.value)} aria-label="Seconds per clip">
                    <option value="15">15 sec each</option>
                    <option value="30">30 sec each</option>
                    <option value="60">60 sec each</option>
                    <option value="90">90 sec each</option>
                    <option value="120">2 min each</option>
                  </select>
                </>
              )}
              <select value={cutAspect} onChange={(e) => setCutAspect(e.target.value)} aria-label="Shape">
                <option value="original">Shape: Original</option>
                <option value="vertical">Shape: Vertical 9:16 (Reels / Shorts)</option>
              </select>
              <button className="primary-btn" disabled={(!cutFile && !cutPath.trim()) || cutJob?.status === "running"} onClick={onStartCut}>{cutJob?.status === "running" ? (<><span className="spinner" /> Working…</>) : cutMode === "auto" ? "Find best moments" : "Cut video"}</button>
            </div>
            {cutError && <p className="form-error">{cutError}</p>}
            {cutJob && (
              <div className="job-status">
                <p className="job-step">{cutJob.status === "done" ? "Done ✓" : cutJob.status === "error" ? `Stopped with an error${cutJob.detail ? ` - ${cutJob.detail}` : ""}` : cutJob.detail ? `Working… ${cutJob.detail}` : "Working…"}</p>
                {cutJob.status === "done" && cutJob.clips && cutJob.clips.length > 0 && (
                  <div>
                    {cutJob.clips.map((clip, i) => (
                      <div key={clip.url}>
                        <p className="meta"><strong>Clip {i + 1}</strong> · {Math.floor(clip.start / 60)}:{String(Math.floor(clip.start % 60)).padStart(2, "0")} – {Math.floor(clip.end / 60)}:{String(Math.floor(clip.end % 60)).padStart(2, "0")} · excitement score {clip.score} · <a href={clip.url} download>Download</a></p>
                        <video className="job-video" src={clip.url} controls preload="metadata" />
                      </div>
                    ))}
                    <p className="meta">Best moment first. Download the ones you like and post them to Facebook or YouTube.</p>
                  </div>
                )}
                {cutJob.status === "done" && cutJob.video_url && (
                  <>
                    <video className="job-video" src={cutJob.video_url} controls preload="metadata" />
                    <p className="meta"><a href={cutJob.video_url} download>Download the clip</a> - then post it to Facebook or YouTube.</p>
                  </>
                )}
                {cutJob.log && <pre className="job-log">{cutJob.log}</pre>}
              </div>
            )}
          </div>

          <div className="tool-card">
            <h3>Video Downloader ⬇️</h3>
            <p className="meta">Paste a link from a website or app (YouTube, Bilibili, Facebook, TikTok and many more) and the video is saved straight into a folder on this Mac - Downloads if you leave the folder empty. Re-running the same link resumes an unfinished download. Only download videos you have the right to keep and use.</p>
            <div className="tool-row">
              <input type="text" placeholder="Video link (YouTube, Bilibili, Facebook, TikTok...)" value={dlUrl} onChange={(e) => setDlUrl(e.target.value)} aria-label="Video link to download" />
              <select value={dlQuality} onChange={(e) => setDlQuality(e.target.value)} aria-label="Download quality">
                <option value="2160">Quality: 4K (2160p)</option>
                <option value="1440">Quality: 1440p (2K)</option>
                <option value="1080">Quality: 1080p</option>
                <option value="720">Quality: 720p</option>
                <option value="480">Quality: 480p</option>
                <option value="0">Quality: Best available</option>
              </select>
              <input type="text" placeholder="Save to folder, e.g. ~/Downloads" value={dlFolder} onChange={(e) => setDlFolder(e.target.value)} aria-label="Folder on this Mac" />
              <button className="primary-btn" disabled={!dlUrl.trim() || dlJob?.status === "running"} onClick={onStartDownload}>{dlJob?.status === "running" ? (<><span className="spinner" /> Downloading…</>) : "Download"}</button>
            </div>
            {dlError && <p className="form-error">{dlError}</p>}
            {dlJob && (
              <div className="job-status">
                <p className="job-step">{dlJob.status === "done" ? "Done ✓" : dlJob.status === "error" ? `Stopped with an error${dlJob.detail ? ` - ${dlJob.detail}` : ""}` : "Downloading…"}</p>
                {dlJob.status === "done" && dlJob.file_path && (
                  <p className="meta">Saved: <strong>{dlJob.file_name}</strong>{dlJob.file_size ? ` (${(dlJob.file_size / (1024 * 1024)).toFixed(1)} MB)` : ""}<br />{dlJob.file_path}</p>
                )}
                {dlJob.log && <pre className="job-log">{dlJob.log}</pre>}
              </div>
            )}
          </div>

          <div className="tool-card">
            <h3>AI Animation 🎬</h3>
            <p className="meta">Make a short vertical animation video (1080x1920, for Facebook / TikTok): write your story as lines, pick who speaks each line - your saved male or female Khmer voice - and give one picture per scene. The tool speaks the lines, puts the scenes together with a slow zoom, and burns in Khmer subtitles. Tip: ask Muse in chat to design your characters and scene pictures, like Dara and Yeay.</p>
            {voiceProfiles.some((p) => p.url) && (
              <div className="tool-row">
                <span className="meta">Your voices - press play to listen, then pick per line:</span>
                {voiceProfiles.filter((p) => p.url).map((p) => (
                  <span key={p.gender} className="meta" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    {p.gender === "male" ? "🎙️ Male (Narrator)" : "🎙️ Female (Thone Chanetha)"}
                    <audio controls src={p.url ?? undefined} style={{ height: 32 }} />
                  </span>
                ))}
              </div>
            )}
            <div className="tool-row">
              <input type="text" placeholder="Video title (optional)" value={animTitle} onChange={(e) => setAnimTitle(e.target.value)} aria-label="Animation title" />
              <select value={animMovieId} onChange={(e) => setAnimMovieId(e.target.value)} aria-label="Attach the finished video to a movie">
                <option value="">Attach to a movie: No</option>
                {movies.map((m) => (
                  <option key={m.id} value={m.id}>Attach to: {m.title}</option>
                ))}
              </select>
            </div>
            <div className="tool-row">
              <textarea placeholder={"Paste your story here - one line per row.\nYou can start a row with a voice and scene, like:\nmale | 1 | He thinks he is a pro player!\nfemale | 2 | Thank you, grandson."} value={animStory} onChange={(e) => setAnimStory(e.target.value)} rows={4} style={{ flex: 1 }} aria-label="Paste your story" />
            </div>
            <div className="tool-row">
              <button className="list-btn" onClick={onUseStory}>Use this story</button>
              <label className="meta" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={animTranslate} onChange={(e) => setAnimTranslate(e.target.checked)} />
                My text is English - translate it to Khmer automatically
              </label>
            </div>
            {animLines.map((line, i) => (
              <div className="tool-row" key={i}>
                <select value={line.voice} onChange={(e) => setAnimLines(animLines.map((l, j) => (j === i ? { ...l, voice: e.target.value as AnimationLine["voice"] } : l)))} aria-label={`Voice for line ${i + 1}`}>
                  <option value="male">Male voice (Narrator)</option>
                  <option value="female">Female voice (Thone Chanetha)</option>
                </select>
                <input type="text" placeholder={`Line ${i + 1} - the words to speak (Khmer, or English with the translate box on)`} value={line.text} onChange={(e) => setAnimLines(animLines.map((l, j) => (j === i ? { ...l, text: e.target.value } : l)))} aria-label={`Text of line ${i + 1}`} />
                <select value={line.scene} onChange={(e) => setAnimLines(animLines.map((l, j) => (j === i ? { ...l, scene: Number(e.target.value) } : l)))} aria-label={`Scene for line ${i + 1}`}>
                  {[1, 2, 3, 4, 5, 6].map((s) => (
                    <option key={s} value={s}>Scene {s}</option>
                  ))}
                </select>
                {animLines.length > 1 && (
                  <button className="list-btn" onClick={() => setAnimLines(animLines.filter((_, j) => j !== i))} aria-label={`Remove line ${i + 1}`}>✕</button>
                )}
              </div>
            ))}
            {animLines.length < 12 && (
              <div className="tool-row">
                <button className="list-btn" onClick={() => setAnimLines([...animLines, { voice: "male", text: "", scene: animLines[animLines.length - 1]?.scene ?? 1 }])}>+ Add a line</button>
              </div>
            )}
            {Array.from(new Set(animLines.filter((l) => l.text.trim()).map((l) => l.scene))).sort((a, b) => a - b).map((s) => (
              <div className="tool-row" key={s}>
                <span className="meta">Scene {s} picture:</span>
                <input type="file" accept="image/*" onChange={(e) => setAnimSceneFiles({ ...animSceneFiles, [s]: e.target.files?.[0] ?? null })} aria-label={`Picture for scene ${s}`} />
                <input type="text" placeholder="...or its path on this Mac" value={animScenePaths[s] || ""} onChange={(e) => setAnimScenePaths({ ...animScenePaths, [s]: e.target.value })} aria-label={`Picture path for scene ${s}`} />
              </div>
            ))}
            {Array.from(new Set(animLines.filter((l) => l.text.trim()).map((l) => l.scene))).sort((a, b) => a - b).map((s) => (
              <div className="tool-row" key={`poses-${s}`}>
                <span className="meta">Scene {s} motion poses (optional - add Pose 2 and 3 and the scene MOVES like a cartoon):</span>
                {[2, 3].map((p) => (
                  <span key={p} className="meta" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    Pose {p}:
                    <input type="file" accept="image/*" onChange={(e) => setAnimPoseFiles({ ...animPoseFiles, [`${s}-${p}`]: e.target.files?.[0] ?? null })} aria-label={`Pose ${p} picture for scene ${s}`} />
                  </span>
                ))}
              </div>
            ))}
            <div className="tool-row">
              <button className="primary-btn" disabled={animJob?.status === "running"} onClick={onStartAnimation}>{animJob?.status === "running" ? (<><span className="spinner" /> Making your animation…</>) : "Make the animation"}</button>
            </div>
            {animError && <p className="form-error">{animError}</p>}
            {animJob && (
              <div className="job-status">
                <p className="job-step">{animJob.status === "done" ? "Done ✓" : animJob.status === "error" ? `Stopped with an error${animJob.detail ? ` - ${animJob.detail}` : ""}` : animJob.step === "translating" ? "Translating the story to Khmer…" : animJob.step === "speaking" ? `Speaking the lines…${animJob.detail ? ` (${animJob.detail})` : ""}` : animJob.step === "building" ? "Putting the video together…" : "Starting…"}</p>
                {animJob.status === "done" && animJob.video_url && (
                  <>
                    <video className="job-video" src={animJob.video_url} controls preload="metadata" />
                    <p className="meta"><a href={animJob.video_url} download>Download the video</a> - then post it to Facebook or TikTok.</p>
                  </>
                )}
                {animJob.log && <pre className="job-log">{animJob.log}</pre>}
              </div>
            )}
          </div>

          <div className="tool-card">
            <h3>Video Joiner 🧩</h3>
            <p className="meta">Put several clips together into ONE full video - for example, join your animation episodes or parts into a single video you can watch and post in full. Clips are resized to match the first one, and a clip without sound gets a silent track. Order = the order you pick them.</p>
            <div className="tool-row">
              <input type="file" accept="video/*" multiple onChange={(e) => setJoinFiles(Array.from(e.target.files ?? []))} aria-label="Videos to join" />
            </div>
            <div className="tool-row">
              <textarea placeholder={"...or paths on this Mac, one per line:\n/Users/shinhan/Downloads/part1.mp4\n/Users/shinhan/Downloads/part2.mp4"} value={joinPaths} onChange={(e) => setJoinPaths(e.target.value)} aria-label="Video paths on this Mac" rows={3} style={{ flex: 1 }} />
            </div>
            <div className="tool-row">
              <button className="primary-btn" disabled={joinJob?.status === "running"} onClick={onStartJoin}>{joinJob?.status === "running" ? (<><span className="spinner" /> Joining…</>) : "Join into one full video"}</button>
            </div>
            {joinError && <p className="form-error">{joinError}</p>}
            {joinJob && (
              <div className="job-status">
                <p className="job-step">{joinJob.status === "done" ? "Done ✓" : joinJob.status === "error" ? `Stopped with an error${joinJob.detail ? ` - ${joinJob.detail}` : ""}` : "Joining your videos…"}</p>
                {joinJob.status === "done" && joinJob.video_url && (
                  <>
                    <video className="job-video" src={joinJob.video_url} controls preload="metadata" />
                    <p className="meta"><a href={joinJob.video_url} download>Download the full video</a></p>
                  </>
                )}
                {joinJob.log && <pre className="job-log">{joinJob.log}</pre>}
              </div>
            )}
          </div>

          <div className="tool-card">
            <h3>Subtitle only - Chinese / English to Khmer</h3>
            <p className="meta">If you only need the text: upload a Chinese or English subtitle (.srt) and download the Khmer version with the same timings.</p>
            <div className="tool-row">
              <input type="file" accept=".srt" onChange={(e) => setSrtFile(e.target.files?.[0] ?? null)} aria-label="Subtitle file" />
              <select value={srtLang} onChange={(e) => setSrtLang(e.target.value)} aria-label="Subtitle language">
                <option value="zh">From Chinese</option>
                <option value="en">From English</option>
              </select>
              <button className="primary-btn" disabled={srtBusy || !srtFile} onClick={onTranslateSrt}>{srtBusy ? (<><span className="spinner" /> Translating…</>) : "Translate to Khmer"}</button>
              {srtResult && <button className="list-btn" onClick={downloadKhmerSrt}>Download Khmer .srt</button>}
            </div>
            {srtError && <p className="form-error">{srtError}</p>}
            {srtResult && (
              <div className="srt-preview">
                {srtResult.cues.slice(0, 12).map((c, i) => (
                  <p key={i}><span>{c.start}</span>{c.zh} → {c.km}</p>
                ))}
                {srtResult.cues.length > 12 && <p className="meta">…and {srtResult.cues.length - 12} more lines - all of them are in the downloaded file.</p>}
              </div>
            )}
          </div>
        </section>
      )}
    </DashShell>
  );
}
