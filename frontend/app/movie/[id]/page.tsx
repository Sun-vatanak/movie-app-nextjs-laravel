import MovieDetail from "@/components/MovieDetail";

export default function MoviePage({ params }: { params: { id: string } }) {
  return <MovieDetail movieId={Number(params.id)} />;
}
