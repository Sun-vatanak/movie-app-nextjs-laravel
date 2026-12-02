import { Movie, sampleMovies } from "./movies";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

/** Load movies from the Laravel backend. Falls back to sample data offline. */
export async function getMovies(): Promise<Movie[]> {
  try {
    const res = await fetch(`${API_URL}/movies`, { cache: "no-store" });
    if (!res.ok) throw new Error("API error");
    const data = await res.json();
    return Array.isArray(data) && data.length ? data : sampleMovies;
  } catch {
    return sampleMovies;
  }
}
