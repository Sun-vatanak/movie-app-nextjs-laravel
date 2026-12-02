"use client";

import { useEffect, useState } from "react";
import { getMovies } from "@/lib/api";
import type { Movie } from "@/lib/movies";
import {
  ArrowLeftIcon,
  DownloadIcon,
  FavouriteIcon,
  PlayIcon,
  StarIcon,
  TickIcon,
} from "@/components/icons";
import { MobileTabBarLinks } from "@/components/MobileTabBar";

/** Movie detail page at /movie/[id] — replaces the old popup dialog with a
 *  clean full page: banner with the title, Watch Now, actions, about, and
 *  more-like-this. */
export default function MovieDetail({ movieId }: { movieId: number }) {
  const [movies, setMovies] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(true);
  const [inList, setInList] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  useEffect(() => {
    getMovies()
      .then(setMovies)
      .finally(() => setLoading(false));
  }, []);

  const movie = movies.find((m) => m.id === movieId);

  if (loading) {
    return (
      <main className="detail-page">
        <p className="meta">Loading…</p>
      </main>
    );
  }

  if (!movie) {
    return (
      <main className="detail-page">
        <a className="list-btn" href="/">
          <ArrowLeftIcon size={16} className="inline-icon" /> Back to browse
        </a>
        <section className="box section">
          <h1>Movie not found</h1>
          <p className="meta">This movie does not exist or was removed.</p>
        </section>
      </main>
    );
  }

  const more = [
    ...movies.filter((m) => m.id !== movie.id && m.genre === movie.genre),
    ...movies.filter((m) => m.id !== movie.id && m.genre !== movie.genre),
  ].slice(0, 6);

  return (
    <main className="detail-page">
      {/* Banner */}
      <div className="detail-banner">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={movie.poster_url} alt={`${movie.title} poster`} />
        <div className="detail-shade" />
        <a className="circle-btn detail-back" href="/" aria-label="Back to browse">
          <ArrowLeftIcon size={20} />
        </a>
        <button
          className={inList ? "circle-btn detail-fav circle-btn-active" : "circle-btn detail-fav"}
          onClick={() => setInList((v) => !v)}
          aria-label="Toggle My List"
        >
          <FavouriteIcon size={20} />
        </button>
        <div className="detail-banner-text">
          <h1>{movie.title}</h1>
          <p className="detail-meta">
            <StarIcon size={14} className="inline-icon" /> {Number(movie.rating).toFixed(1)}
            {" · "}{movie.year}{" · "}{movie.runtime} min{" · "}{movie.genre}
          </p>
        </div>
      </div>

      <div className="detail-body">
        <a className="play-btn detail-watch" href={`/watch/${movie.id}`}>
          <PlayIcon size={18} /> Watch Now
        </a>

        <div className="detail-actions">
          <button className="list-btn" onClick={() => setInList((v) => !v)}>
            {inList ? (
              <><TickIcon size={15} className="inline-icon" /> In My List</>
            ) : (
              <><FavouriteIcon size={15} className="inline-icon" /> My List</>
            )}
          </button>
          <button className="list-btn" onClick={() => setDownloaded((v) => !v)}>
            {downloaded ? (
              <><TickIcon size={15} className="inline-icon" /> Downloaded</>
            ) : (
              <><DownloadIcon size={15} className="inline-icon" /> Download</>
            )}
          </button>
        </div>

        <section className="box section detail-about">
          <h2>About this movie</h2>
          <p className="watch-desc">{movie.description}</p>
          <p className="meta">Director: {movie.director}</p>
          <p className="meta">
            Genre: {movie.genre} · Released: {movie.year} · Runtime: {movie.runtime} min
          </p>
        </section>

        {more.length > 0 && (
          <section className="detail-more">
            <h2>More like this</h2>
            <div className="grid">
              {more.map((m) => (
                <article className="card" key={m.id}>
                  <a className="poster" href={`/movie/${m.id}`} aria-label={`View details for ${m.title}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={m.poster_url} alt="" loading="lazy" />
                  </a>
                  <div className="card-body">
                    <h3>{m.title}</h3>
                    <p className="meta">
                      <StarIcon size={12} className="inline-icon" /> {Number(m.rating).toFixed(1)} · {m.year} · {m.genre}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>

      <MobileTabBarLinks />
    </main>
  );
}
