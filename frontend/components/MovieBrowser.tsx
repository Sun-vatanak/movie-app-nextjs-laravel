"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Movie } from "@/lib/movies";
import { getSavedUser, type AuthUser } from "@/lib/auth";
import {
  AdminIcon, BellIcon, CancelIcon, ContinueIcon, DownloadIcon, ExploreIcon,
  FavouriteIcon, FilmIcon, GenresIcon, HomeIcon, PlayIcon, PricingIcon,
  RecentIcon, SearchIcon, SettingsIcon, StarIcon, TickIcon,
} from "@/components/icons";
import { MobileTabBar, type TabKey } from "@/components/MobileTabBar";
import ThemeToggle from "@/components/ThemeToggle";

type View = "home" | "explore" | "favourites" | "recent" | "downloads";

const NAV: { id: View | "continue" | "genres"; label: string; Icon: typeof HomeIcon }[] = [
  { id: "home", label: "Home", Icon: HomeIcon },
  { id: "explore", label: "Explore", Icon: ExploreIcon },
  { id: "favourites", label: "Favourites", Icon: FavouriteIcon },
  { id: "genres", label: "Genres", Icon: GenresIcon },
  { id: "recent", label: "Recently Added", Icon: RecentIcon },
  { id: "continue", label: "Continue Watching", Icon: ContinueIcon },
  { id: "downloads", label: "Downloads", Icon: DownloadIcon },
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
  const router = useRouter();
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
          <span className="brand-mark"><FilmIcon size={18} /></span>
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
                <span className="side-icon"><item.Icon size={19} /></span>
                {item.label}
                {item.id === "favourites" && myList.length > 0 && (
                  <span className="side-badge">{myList.length}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="side-bottom">
          <a className="side-link" href="/pricing"><span className="side-icon"><PricingIcon size={19} /></span>Pricing</a>
          <a className="side-link" href="/account"><span className="side-icon"><SettingsIcon size={19} /></span>Settings</a>
          {user?.role === "admin" && (
            <a className="side-link" href="/admin"><span className="side-icon"><AdminIcon size={19} /></span>Admin</a>
          )}
        </div>
      </aside>

      {/* ---------- Main column ---------- */}
      <main className="main-col">
        {/* Top bar (white box) */}
        <header className="topbar box">
          <label className="search-wrap">
            <SearchIcon size={18} />
            <input
              className="search"
              type="search"
              placeholder="Search for films, directors, or genres…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search movies"
            />
          </label>
          <span className="bell" aria-hidden="true"><BellIcon size={21} /></span>
          <ThemeToggle />
          {user ? (
            <a className="profile-chip" href="/account">
              {user.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="avatar avatar-img" src={user.avatar_url} alt="" />
              ) : (
                <span className="avatar">{user.name.charAt(0).toUpperCase()}</span>
              )}
              <span className="profile-text">
                <strong>{user.name}</strong>
                <small>{user.email}</small>
                <small className="greet-sub">Explore your favorite movies</small>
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
                      <span className="tag tag-soft"><StarIcon size={12} className="inline-icon" /> {featured.rating.toFixed(1)}</span>
                      <span className="tag tag-soft">Trending Movie</span>
                    </div>
                    <h1>{featured.title}</h1>
                    <p>{featured.description}</p>
                    <div className="hero-actions">
                      <button className="play-btn" onClick={() => router.push(`/watch/${featured.id}`)}><PlayIcon size={16} /> Play Now</button>
                      <button className="ghost-btn" onClick={() => toggleDownload(featured.id)}>
                        {downloaded.includes(featured.id)
                          ? <><TickIcon size={16} className="inline-icon" /> Downloaded</>
                          : <><DownloadIcon size={16} className="inline-icon" /> Download</>}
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
                      <button className="continue-poster" onClick={() => router.push(`/watch/${movie.id}`)} aria-label={`Continue ${movie.title}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={movie.poster_url} alt={`${movie.title} poster`} loading="lazy" />
                        <span className="continue-play"><PlayIcon size={12} /></span>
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
              <button className="view-all" onClick={() => setGenre("All")}>Clear genre <CancelIcon size={12} className="inline-icon" /></button>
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
                ? "No favourites yet — tap “My List” on any movie."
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
                      <StarIcon size={13} className="inline-icon" /> {movie.rating.toFixed(1)} · {movie.year} · {movie.runtime} min
                    </p>
                    <button className="list-btn" onClick={() => toggleList(movie.id)}>
                      {myList.includes(movie.id)
                        ? <><TickIcon size={14} className="inline-icon" /> In My List</>
                        : <><FavouriteIcon size={14} className="inline-icon" /> My List</>}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>

      <MobileTabBar
        active={(["home", "explore", "favourites", "downloads"].includes(view) ? view : "home") as TabKey}
        favouritesCount={myList.length}
        onSelect={(tab) => {
          if (tab === "profile") router.push("/account");
          else setView(tab as View);
        }}
      />

      {/* ---------- Detail dialog ---------- */}
      {selected && (
        <div className="dialog-backdrop" onClick={() => setSelected(null)} role="presentation">
          <div className="dialog" role="dialog" aria-modal="true" aria-label={selected.title} onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={selected.poster_url} alt="" className="dialog-poster" />
            <div>
              <h2>{selected.title}</h2>
              <p>
                <a className="play-btn" href={`/watch/${selected.id}`}><PlayIcon size={16} /> Watch now</a>
              </p>
              <p className="meta">
                <StarIcon size={13} className="inline-icon" /> {selected.rating.toFixed(1)} · {selected.year} · {selected.runtime} min · {selected.genre}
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
                {myList.includes(selected.id)
                  ? <><TickIcon size={14} className="inline-icon" /> In My List</>
                  : <><FavouriteIcon size={14} className="inline-icon" /> Add to My List</>}
              </button>
              <button className="list-btn" onClick={() => toggleDownload(selected.id)}>
                {downloaded.includes(selected.id)
                  ? <><TickIcon size={14} className="inline-icon" /> Downloaded</>
                  : <><DownloadIcon size={14} className="inline-icon" /> Download</>}
              </button>
              <button className="close-btn" onClick={() => setSelected(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
