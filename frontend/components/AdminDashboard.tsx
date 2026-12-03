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
  startDubJob,
  startLocalDubJob,
  saveAdminMovie,
  translateAdminSrt,
  updateAdminUserRole,
  type AdminCategory,
  type AdminMovie,
  type AdminUser,
  type DubJob,
  type KhmerVideo,
  fetchKhmerVideos,
  attachKhmerVideo,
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
  const [cutError, setCutError] = useState("");
  const [cutJob, setCutJob] = useState<DubJob | null>(null);
  const [cutJobId, setCutJobId] = useState<string | null>(null);
  const [dlUrl, setDlUrl] = useState("");
  const [dlQuality, setDlQuality] = useState("1080");
  const [dlFolder, setDlFolder] = useState("");
  const [dlError, setDlError] = useState("");
  const [dlJob, setDlJob] = useState<DubJob | null>(null);
  const [dlJobId, setDlJobId] = useState<string | null>(null);
  const [khmerVideos, setKhmerVideos] = useState<KhmerVideo[]>([]);
  const [khmerLoaded, setKhmerLoaded] = useState(false);
  const [attachMovieId, setAttachMovieId] = useState("");
  const [attachNotice, setAttachNotice] = useState("");
  const [attachingId, setAttachingId] = useState<string | null>(null);
  const [libFile, setLibFile] = useState<File | null>(null);
  const [libSrtFile, setLibSrtFile] = useState<File | null>(null);
  const [libLang, setLibLang] = useState("zh");
  const [libSeconds, setLibSeconds] = useState("0");
  const [libError, setLibError] = useState("");
  const [libJob, setLibJob] = useState<DubJob | null>(null);
  const [libJobId, setLibJobId] = useState<string | null>(null);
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

  async function refreshKhmer() {
    try {
      setKhmerVideos(await fetchKhmerVideos());
    } catch {
      // The library is best-effort; the rest of the tab still works.
    } finally {
      setKhmerLoaded(true);
    }
  }

  // Load the Khmer library when the AI Tools tab opens.
  useEffect(() => {
    if (tab === "tools") refreshKhmer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  async function onUploadTranslate() {
    if (!libFile || !attachMovieId) return;
    setLibError("");
    setLibJob(null);
    try {
      const j = await startLocalDubJob(Number(attachMovieId), Number(libSeconds), libLang, {
        videoFile: libFile,
        srtFile: libSrtFile,
      });
      setLibJob(j);
      setLibJobId(j.id);
    } catch (e) {
      setLibError(e instanceof Error ? e.message : "Could not start the translation.");
    }
  }

  // Poll the library upload's dub job; refresh the list when it lands.
  useEffect(() => {
    if (!libJobId) return;
    let stop = false;
    let timer = 0;
    const tick = async () => {
      try {
        const j = await fetchDubJob(libJobId);
        if (stop) return;
        setLibJob(j);
        if (j.status === "running") {
          timer = window.setTimeout(tick, 4000);
        } else if (j.status === "done") {
          refreshKhmer();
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
  }, [libJobId]);

  async function onAttachKhmer(jobId: string) {
    if (!attachMovieId) return;
    setAttachingId(jobId);
    setAttachNotice("");
    try {
      const msg = await attachKhmerVideo(jobId, Number(attachMovieId));
      setAttachNotice(msg + " ✓");
      refreshKhmer();
    } catch (e) {
      setAttachNotice(e instanceof Error ? e.message : "Could not attach the video.");
    } finally {
      setAttachingId(null);
    }
  }

  // Auto-pick the first movie so Start is ready to press.
  useEffect(() => {
    if (!pipeMovieId && movies.length > 0) {
      setPipeMovieId(String(movies[0].id));
    }
  }, [movies, pipeMovieId]);

  useEffect(() => {
    if (!attachMovieId && movies.length > 0) {
      setAttachMovieId(String(movies[0].id));
    }
  }, [movies, attachMovieId]);

  // Tick the elapsed-time clock while a job runs.
  useEffect(() => {
    if (!jobStartedAt || job?.status !== "running") return;
    const t = window.setInterval(
      () => setElapsed(Math.floor((Date.now() - jobStartedAt) / 1000)),
      1000
    );
    return () => window.clearInterval(t);
  }, [jobStartedAt, job?.status]);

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
                {job.log && <pre className="job-log">{job.log}</pre>}
              </div>
            )}
            <p className="meta">First time only, the Mac needs the tools installed in Terminal: <code>pip3 install yt-dlp deep-translator voxcpm soundfile numpy curl-cffi</code> and <code>brew install ffmpeg</code>. The voice step is slow on a Mac without a graphics card, and Khmer is not in VoxCPM2's official language list, so the voice may not sound perfect - the translated subtitles are exact.</p>
          </div>

          <div className="tool-card">
            <h3>My Khmer Videos 🎞️</h3>
            <p className="meta">Every finished Khmer dub you have made, newest first. Preview a video here, then attach it to any movie - useful when a dub finished but was attached to the wrong movie, or you want to reuse it. You can also upload a video here and translate it straight into this list.</p>
            <div className="tool-row">
              <input type="file" accept="video/*,.mkv,.mp4,.mov,.webm,.avi" onChange={(e) => setLibFile(e.target.files?.[0] ?? null)} aria-label="Video to upload and translate" />
              <label className="meta">Subtitle (.srt, optional)
                <input type="file" accept=".srt" onChange={(e) => setLibSrtFile(e.target.files?.[0] ?? null)} aria-label="Subtitle file (optional)" />
              </label>
              <select value={libLang} onChange={(e) => setLibLang(e.target.value)} aria-label="Video language">
                <option value="zh">Subtitles: Chinese</option>
                <option value="en">Subtitles: English</option>
              </select>
              <select value={libSeconds} onChange={(e) => setLibSeconds(e.target.value)} aria-label="Length">
                <option value="0">Full video</option>
                <option value="60">Trailer: 60 seconds</option>
                <option value="90">Trailer: 90 seconds</option>
                <option value="120">Trailer: 120 seconds</option>
              </select>
              <button className="primary-btn" disabled={!libFile || !attachMovieId || libJob?.status === "running"} onClick={onUploadTranslate}>{libJob?.status === "running" ? (<><span className="spinner" /> Translating…</>) : "Upload & Translate"}</button>
            </div>
            <p className="meta">The upload is translated for the movie chosen below. For very big files, use the file path in the Khmer Dub card instead - uploads can be slow.</p>
            {libError && <p className="form-error">{libError}</p>}
            {libJob && (
              <div className="job-status">
                <p className="job-step">{libJob.status === "done" ? "Done ✓ - the Khmer video is in the list below" : libJob.status === "error" ? `Stopped with an error${libJob.detail ? ` - ${libJob.detail}` : ""}` : `${STEP_LABELS[libJob.step] ?? libJob.step}${libJob.detail ? ` (${libJob.detail})` : ""}`}</p>
                {libJob.log && <pre className="job-log">{libJob.log}</pre>}
              </div>
            )}
            <div className="tool-row">
              <select value={attachMovieId} onChange={(e) => setAttachMovieId(e.target.value)} aria-label="Attach to movie">
                <option value="">Choose a movie…</option>
                {movies.map((m) => (<option key={m.id} value={m.id}>{m.title}</option>))}
              </select>
              <button className="primary-btn" onClick={refreshKhmer}>Refresh list</button>
            </div>
            {attachNotice && <p className="meta"><strong>{attachNotice}</strong></p>}
            {khmerLoaded && khmerVideos.length === 0 && <p className="meta">No finished Khmer videos yet - when a dub completes, it will appear here.</p>}
            {khmerVideos.map((v) => (
              <div key={v.job_id} className="job-status">
                <p className="job-step">{v.movie_title} · {new Date(v.created_at).toLocaleString()} · {v.seconds === 0 ? "Full video" : `Trailer ${v.seconds}s`} · {(v.size / (1024 * 1024)).toFixed(1)} MB{v.attached_to ? ` · Now on: ${v.attached_to}` : ""}</p>
                <video className="job-video" src={v.video_url} controls preload="metadata" />
                <div className="tool-row">
                  <button className="primary-btn" disabled={!attachMovieId || attachingId === v.job_id} onClick={() => onAttachKhmer(v.job_id)}>{attachingId === v.job_id ? "Attaching…" : "Attach to the chosen movie"}</button>
                </div>
              </div>
            ))}
          </div>

          <div className="tool-card">
            <h3>Video Cutter - for Facebook / YouTube ✂️</h3>
            <p className="meta">Cut a clip out of a video you already have: pick the file (or paste its path on this Mac), set the start and end time, and get an MP4 ready to post. Vertical (9:16) is for Facebook Reels and YouTube Shorts. Cutting does not change who owns a video - only post videos you have the right to use.</p>
            <div className="tool-row">
              <input type="file" accept="video/*,.mkv,.mp4,.mov,.webm,.avi" onChange={(e) => setCutFile(e.target.files?.[0] ?? null)} aria-label="Video file to cut" />
              <input type="text" placeholder="...or the file path on this Mac" value={cutPath} onChange={(e) => setCutPath(e.target.value)} aria-label="Video file path on this Mac" />
              <input type="text" placeholder="Start (0, 1:30, 1:02:03)" value={cutStart} onChange={(e) => setCutStart(e.target.value)} aria-label="Start time" />
              <input type="text" placeholder="End (optional)" value={cutEnd} onChange={(e) => setCutEnd(e.target.value)} aria-label="End time" />
              <select value={cutAspect} onChange={(e) => setCutAspect(e.target.value)} aria-label="Shape">
                <option value="original">Shape: Original</option>
                <option value="vertical">Shape: Vertical 9:16 (Reels / Shorts)</option>
              </select>
              <button className="primary-btn" disabled={(!cutFile && !cutPath.trim()) || cutJob?.status === "running"} onClick={onStartCut}>{cutJob?.status === "running" ? (<><span className="spinner" /> Cutting…</>) : "Cut video"}</button>
            </div>
            {cutError && <p className="form-error">{cutError}</p>}
            {cutJob && (
              <div className="job-status">
                <p className="job-step">{cutJob.status === "done" ? "Done ✓" : cutJob.status === "error" ? `Stopped with an error${cutJob.detail ? ` - ${cutJob.detail}` : ""}` : "Cutting…"}</p>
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
