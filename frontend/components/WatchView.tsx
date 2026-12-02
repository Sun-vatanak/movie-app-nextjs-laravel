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

/** Watch screen at /watch/[id]: big player, movie info, Up next list. */
export default function WatchView({ movieId }: { movieId: number }) {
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
    return <main className="watch-page"><p className="meta">Loading…</p></main>;
  }

  if (!movie) {
    return (
      <main className="watch-page">
        <a className="list-btn" href="/"><ArrowLeftIcon size={16} className="inline-icon" /> Back to browse</a>
        <section className="box section">
          <h1>Movie not found</h1>
          <p className="meta">This movie does not exist or was removed.</p>
        </section>
      </main>
    );
  }

  const upNext = [
    ...movies.filter((m) => m.id !== movie.id && m.genre === movie.genre),
    ...movies.filter((m) => m.id !== movie.id && m.genre !== movie.genre),
  ].slice(0, 6);

  return (
    <main className="watch-page">
      <div className="watch-topbar">
        <a className="list-btn" href="/"><ArrowLeftIcon size={16} className="inline-icon" /> Back to browse</a>
        <span className="tag tag-soft">{movie.genre}</span>
      </div>

      <div className="watch-layout">
        <div className="watch-main">
          {/* Player */}
          <section className="box player-box">
            <div className="player-frame">
              {movie.video_url ? (
                <video controls autoPlay poster={movie.poster_url} className="player-video">
                  <source src={movie.video_url} />
                  Your browser does not support the video tag.
                </video>
              ) : (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="player-poster" src={movie.poster_url} alt={`${movie.title} poster`} />
                  <div className="player-note">
                    <PlayIcon size={18} />
                    <span>No video for this movie yet — an admin can upload one from the Admin page.</span>
                  </div>
                </>
              )}
            </div>
          </section>

          {/* Info */}
          <section className="box section">
            <h1 className="watch-title">{movie.title}</h1>
            <p className="meta">
              <StarIcon size={14} className="inline-icon" /> {Number(movie.rating).toFixed(1)}
              {" · "}{movie.year}{" · "}{movie.runtime} min{" · "}Directed by {movie.director}
            </p>
            <p className="watch-desc">{movie.description}</p>
            <div className="row">
              <button className="list-btn" onClick={() => setInList((v) => !v)}>
                {inList
                  ? <><TickIcon size={15} className="inline-icon" /> In My List</>
                  : <><FavouriteIcon size={15} className="inline-icon" /> My List</>}
              </button>
              <button className="list-btn" onClick={() => setDownloaded((v) => !v)}>
                {downloaded
                  ? <><TickIcon size={15} className="inline-icon" /> Downloaded</>
                  : <><DownloadIcon size={15} className="inline-icon" /> Download</>}
              </button>
            </div>
          </section>
        </div>

        {/* Up next */}
        <aside className="box section watch-side">
          <div className="box-head"><h2>Up next</h2></div>
          <div className="upnext-list">
            {upNext.map((m) => (
              <a key={m.id} className="upnext-item" href={`/watch/${m.id}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="upnext-thumb" src={m.poster_url} alt="" loading="lazy" />
                <span className="upnext-info">
                  <strong>{m.title}</strong>
                  <small>
                    <StarIcon size={11} className="inline-icon" /> {Number(m.rating).toFixed(1)}
                    {" · "}{m.year}{" · "}{m.genre}
                  </small>
                </span>
                <span className="continue-play"><PlayIcon size={12} /></span>
              </a>
            ))}
          </div>
        </aside>
      </div>

      <MobileTabBarLinks />
    </main>
  );
}
