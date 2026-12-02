"use client";

import { useEffect, useMemo, useState } from "react";
import type { Movie } from "@/lib/movies";
import { getSavedUser, type AuthUser } from "@/lib/auth";

type View = "home" | "explore" | "favourites" | "recent" | "downloads";

const NAV: { id: View | "continue" | "genres"; label: string; icon: string }[] = [
  { id: "home", label: "Home", icon: "⌂" },
  { id: "explore", label: "Explore", icon: "◎" },
  { id: "favourites", label: "Favourites", icon: "♥" },
  { id: "genres", label: "Genres", icon: "▦" },
  { id: "recent", label: "Recently Added", icon: "◷" },
  { id: "continue", label: "Continue Watching", icon: "▶" },
  { id: "downloads", label: "Downloads", icon: "⬇" },
];

/** Deterministic fake "watch progress" so the UI looks alive in the demo. */
function progressFor(id: number): number {
  return ((id * 37) % 65) + 12; // 12% – 76%
}

function fmtTime(totalMinutes: number): string {
  const totalSeconds = Math.round(totalMinutes * 60);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export default function MovieBrowser({ movies }: { movies: Movie[] }) {
  const [query, setQuery] = useState("");
  const [genre, setGenre] = useState("All");
  const [view, setView] = useState<View>("home");
  const [selected, setSelected] = useState<Movie | null>(null);
  const [myList, setMyList] = useState<number[]>([]);
  const [downloaded, setDownloaded] = useState<number[]>([]);
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    setUser(getSavedUser());
  }, []);

  const genres = useMemo(
    () => Array.from(new Set(movies.map((m) => m.genre))),
    [movies]
  );

  const featured = useMemo(
    () => movies.reduce((best, m) => (m.rating > (best?.rating ?? 0) ? m : best), movies[0]),
    [movies]
  );

  const toggleList = (id: number) =>
    setMyList((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const toggleDownload = (id: number) =>
    setDownloaded((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const visible = useMemo(() => {
    let list = [...movies];
    if (view === "explore") list.sort((a, b) => b.rating - a.rating);
    if (view === "recent") list.sort((a, b) => b.year - a.year || b.rating - a.rating);
    if (view === "favourites") list = list.filter((m) => myList.includes(m.id));
    if (view === "downloads") list = list.filter((m) => downloaded.includes(m.id));
    if (genre !== "All") list = list.filter((m) => m.genre === genre);
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (m) =>
          m.title.toLowerCase().includes(q) ||
          m.director.toLowerCase().includes(q) ||
          m.genre.toLowerCase().includes(q)
      );
    }
    return list;
  }, [movies, view, genre, query, myList, downloaded]);

  const continueWatching = useMemo(() => movies.slice(0, 5), [movies]);

  const browseTitle = query
    ? `Results for “${query}”`
    : view === "explore"
      ? "Explore — Top Rated"
      : view === "recent"
        ? "Recently Added"
        : view === "favourites"
          ? "Favourites"
          : view === "downloads"
            ? "Downloads"
            : genre !== "All"
              ? `${genre} Movies`
              : "You Might Like";

  const goGenres = () => {
    setView("home");
    requestAnimationFrame(() =>
      document.getElementById("categories-box")?.scrollIntoView({ behavior: "smooth", block: "center" })
    );
  };

  const goContinue = () => {
    setView("home");
    requestAnimationFrame(() =>
      document.getElementById("continue-box")?.scrollIntoView({ behavior: "smooth", block: "center" })
    );
  };

  return (
    <div className="shell">
      {/* ---------- Sidebar (white box) ---------- */}
      <aside className="sidebar box">
        <div className="brand">
          <span className="brand-mark">▶</span>
          <span className="brand-name">Movieflix</span>
        </div>

        <nav className="side-nav" aria-label="Main">
          {NAV.map((item) => {
            const active =
              (item.id === view) ||
              (item.id === "genres" && genre !== "All");
            return (
              <button
                key={item.id}
                className={active ? "side-link side-link-active" : "side-link"}
                onClick={() => {
                  if (item.id === "genres") goGenres();
                  else if (item.id === "continue") goContinue();
                  else setView(item.id as View);
                }}
              >
                <span className="side-icon">{item.icon}</span>
                {item.label}
                {item.id === "favourites" && myList.length > 0 && (
                  <span className="side-badge">{myList.length}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="side-bottom">
          <a className="side-link" href="/pricing"><span className="side-icon">◆</span>Pricing</a>
          <a className="side-link" href="/account"><span className="side-icon">⚙</span>Settings</a>
          {user?.role === "admin" && (
            <a className="side-link" href="/admin"><span className="side-icon">▤</span>Admin</a>
          )}
        </div>
      </aside>

      {/* ---------- Main column ---------- */}
      <main className="main-col">
        {/* Top bar (white box) */}
        <header className="topbar box">
          <input
            className="search"
            type="search"
            placeholder="Search for films, directors, or genres…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search movies"
          />
          <span className="bell" aria-hidden="true">🔔</span>
          {user ? (
            <a className="profile-chip" href="/account">
              <span className="avatar">{user.name.charAt(0).toUpperCase()}</span>
              <span className="profile-text">
                <strong>{user.name}</strong>
                <small>{user.email}</small>
              </span>
            </a>
          ) : (
            <a className="profile-chip" href="/login">
              <span className="avatar">?</span>
              <span className="profile-text">
                <strong>Guest</strong>
                <small>Log in</small>
              </span>
            </a>
          )}
        </header>

        {view === "home" && !query && (
          <>
            {/* Hero + categories */}
            <section className="hero-row">
              {featured && (
                <div className="hero box">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="hero-img" src={featured.poster_url} alt="" />
                  <div className="hero-shade" />
                  <div className="hero-content">
                    <div className="hero-tags">
                      <span className="tag">{featured.genre}</span>
                      <span className="tag tag-soft">★ {featured.rating.toFixed(1)}</span>
                      <span className="tag tag-soft">Trending Movie</span>
                    </div>
                    <h1>{featured.title}</h1>
                    <p>{featured.description}</p>
                    <div className="hero-actions">
                      <button className="play-btn" onClick={() => setSelected(featured)}>▶ Play Now</button>
                      <button className="ghost-btn" onClick={() => toggleDownload(featured.id)}>
                        {downloaded.includes(featured.id) ? "✓ Downloaded" : "⬇ Download"}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="categories box" id="categories-box">
                <div className="box-head">
                  <h2>Categories</h2>
                  <button
                    className="view-all"
                    onClick={() => { setGenre("All"); setView("explore"); }}
                  >
                    View all
                  </button>
                </div>
                <div className="cat-grid">
                  {genres.slice(0, 8).map((g) => {
                    const rep = movies.find((m) => m.genre === g);
                    return (
                      <button
                        key={g}
                        className={genre === g ? "cat-tile cat-tile-active" : "cat-tile"}
                        onClick={() => setGenre(genre === g ? "All" : g)}
                      >
                        {rep && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={rep.poster_url} alt="" loading="lazy" />
                        )}
                        <span>{g}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Continue watching */}
            <section className="box section" id="continue-box">
              <div className="box-head">
                <h2>Continue Watching</h2>
                <span className="view-all-static">View all</span>
              </div>
              <div className="continue-row">
                {continueWatching.map((movie) => {
                  const pct = progressFor(movie.id);
                  const elapsed = (movie.runtime * pct) / 100;
                  return (
                    <article key={movie.id} className="continue-card">
                      <button className="continue-poster" onClick={() => setSelected(movie)} aria-label={`Continue ${movie.title}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={movie.poster_url} alt={`${movie.title} poster`} loading="lazy" />
                        <span className="continue-play">▶</span>
                      </button>
                      <h3>{movie.title}</h3>
                      <div className="progress">
                        <span style={{ width: `${pct}%` }} />
                      </div>
                      <p className="time-row">
                        <span>{fmtTime(elapsed)}</span>
                        <span>{fmtTime(movie.runtime)}</span>
                      </p>
                    </article>
                  );
                })}
              </div>
            </section>
          </>
        )}

        {/* Browse / results */}
        <section className="box section">
          <div className="box-head">
            <h2>{browseTitle}</h2>
            {genre !== "All" && (
              <button className="view-all" onClick={() => setGenre("All")}>Clear genre ✕</button>
            )}
          </div>

          <nav className="chips" aria-label="Filter by genre">
            {["All", ...genres].map((g) => (
              <button
                key={g}
                className={g === genre ? "chip chip-active" : "chip"}
                onClick={() => setGenre(g)}
              >
                {g}
              </button>
            ))}
          </nav>

          {visible.length === 0 ? (
            <p className="empty">
              {view === "favourites"
                ? "No favourites yet — tap ♥ My List on any movie."
                : view === "downloads"
                  ? "No downloads yet — use the Download button on a movie."
                  : "No movies found. Try a different search."}
            </p>
          ) : (
            <div className="grid">
              {visible.map((movie) => (
                <article key={movie.id} className="card">
                  <button className="poster" onClick={() => setSelected(movie)} aria-label={`View details for ${movie.title}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={movie.poster_url} alt={`${movie.title} poster`} loading="lazy" />
                  </button>
                  <div className="card-body">
                    <h3>{movie.title}</h3>
                    <p className="meta">
                      ★ {movie.rating.toFixed(1)} · {movie.year} · {movie.runtime} min
                    </p>
                    <button className="list-btn" onClick={() => toggleList(movie.id)}>
                      {myList.includes(movie.id) ? "✓ In My List" : "♥ My List"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* ---------- Detail dialog ---------- */}
      {selected && (
        <div className="dialog-backdrop" onClick={() => setSelected(null)} role="presentation">
          <div className="dialog" role="dialog" aria-modal="true" aria-label={selected.title} onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={selected.poster_url} alt="" className="dialog-poster" />
            <div>
              <h2>{selected.title}</h2>
              <p className="meta">
                ★ {selected.rating.toFixed(1)} · {selected.year} · {selected.runtime} min · {selected.genre}
              </p>
              <p>{selected.description}</p>
              <p className="meta">Director: {selected.director}</p>
              {selected.video_url && (
                <video className="dialog-video" controls preload="metadata" poster={selected.poster_url}>
                  <source src={selected.video_url} />
                  Your browser cannot play this video.
                </video>
              )}
              <button className="list-btn" onClick={() => toggleList(selected.id)}>
                {myList.includes(selected.id) ? "✓ In My List" : "♥ Add to My List"}
              </button>
              <button className="list-btn" onClick={() => toggleDownload(selected.id)}>
                {downloaded.includes(selected.id) ? "✓ Downloaded" : "⬇ Download"}
              </button>
              <button className="close-btn" onClick={() => setSelected(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
