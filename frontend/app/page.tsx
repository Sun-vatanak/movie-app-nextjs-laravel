import MovieBrowser from "@/components/MovieBrowser";
import { getMovies } from "@/lib/api";

export default async function HomePage() {
  const movies = await getMovies();
  return <MovieBrowser movies={movies} />;
}
