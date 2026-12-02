"use client";

import { useMemo, useState } from "react";
import type { Movie } from "@/lib/movies";

export default function MovieBrowser({ movies }: { movies: Movie[] }) {
  const [query, setQuery] = useState("");
  const [genre, setGenre] = useState("All");
  const [selected, setSelected] = useState<Movie | null>(null);
  const [myList, setMyList] = useState<number[]>([]);

  const genres = useMemo(
    () => ["All", ...Array.from(new Set(movies.map((m) => m.genre)))],
    [movies]
  );

  const filtered = movies.filter((m) => {
    const matchesGenre = genre === "All" || m.genre === genre;
    const q = query.toLowerCase();
    const matchesQuery =
      !q ||
      m.title.toLowerCase().includes(q) ||
      m.director.toLowerCase().includes(q) ||
      m.genre.toLowerCase().includes(q);
    return matchesGenre && matchesQuery;
  });

  const toggleList = (id: number) =>
    setMyList((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  return (
    <main className="page">
      <header className="topbar">
        <span className="logo">MOVIEFLIX</span>
        <input
          className="search"
          type="search"
          placeholder="Search movies, directors, genres…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search movies"
        />
        <span className="mylist-count">My List ({myList.length})</span>
        <nav className="topnav">
          <a href="/pricing">Pricing</a>
          <a href="/account">Account</a>
          <a href="/login">Log in</a>
        </nav>
      </header>

      <nav className="chips" aria-label="Filter by genre">
        {genres.map((g) => (
          <button
            key={g}
            className={g === genre ? "chip chip-active" : "chip"}
            onClick={() => setGenre(g)}
          >
            {g}
          </button>
        ))}
      </nav>

      {filtered.length === 0 ? (
        <p className="empty">No movies found. Try a different search.</p>
      ) : (
        <section className="grid">
          {filtered.map((movie) => (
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
                  {myList.includes(movie.id) ? "✓ In My List" : "+ My List"}
                </button>
              </div>
            </article>
          ))}
        </section>
      )}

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
                {myList.includes(selected.id) ? "✓ In My List" : "+ Add to My List"}
              </button>
              <button className="close-btn" onClick={() => setSelected(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
