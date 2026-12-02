"use client";

import { useEffect, useRef, useState } from "react";
import { fetchAdminStats, getSavedUser, type AuthUser } from "@/lib/auth";
import DashShell from "@/components/DashShell";
import { StarIcon } from "@/components/icons";
import {
  deleteAdminMovie,
  fetchAdminMovies,
  saveAdminMovie,
  type AdminMovie,
} from "@/lib/admin";

interface Stats {
  users: number;
  movies: number;
  active_subscriptions: number;
  revenue: number;
}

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
  const [stats, setStats] = useState<Stats | null>(null);
  const [movies, setMovies] = useState<AdminMovie[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [posterFile, setPosterFile] = useState<File | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function loadAll() {
    const [s, m] = await Promise.all([fetchAdminStats(), fetchAdminMovies()]);
    setStats(s);
    setMovies(m);
  }

  useEffect(() => {
    const user = getSavedUser();
    if (!user || user.role !== "admin") {
      setError("Admins only. Log in with the admin demo account.");
      return;
    }
    setIsAdmin(true);
    setAdminUser(user);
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

  if (!isAdmin) {
    return (
      <main className="page">
        <h1>Admin Dashboard</h1>
        <p className="error" role="alert">{error || "Checking access…"} <a href="/login">Go to login</a></p>
      </main>
    );
  }

  return (
    <DashShell active="admin" user={adminUser}>
      <section className="box section">
        <div className="box-head"><h2>Admin Dashboard</h2></div>
        <p className="meta">Manage movies, uploads and see how Movieflix is doing.</p>
      </section>

      {stats && (
        <section className="stats">
          <div className="stat"><strong>{stats.users}</strong><span>Users</span></div>
          <div className="stat"><strong>{stats.movies}</strong><span>Movies</span></div>
          <div className="stat"><strong>{stats.active_subscriptions}</strong><span>Active subscriptions</span></div>
          <div className="stat"><strong>${stats.revenue.toFixed(2)}</strong><span>Revenue (paid)</span></div>
        </section>
      )}

      <section className="box section">
      <div className="box-head"><h2>{editingId ? "Edit movie" : "Upload a movie"}</h2></div>
      <form className="form movie-form form-in-box" onSubmit={onSubmit}>
        <label>Title<input value={form.title} onChange={(e) => set("title", e.target.value)} required /></label>
        <label>Director<input value={form.director} onChange={(e) => set("director", e.target.value)} required /></label>
        <label>Genre<input value={form.genre} onChange={(e) => set("genre", e.target.value)} required placeholder="Action, Drama…" /></label>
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

      {notice && <p className="success" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}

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
    </DashShell>
  );
}
