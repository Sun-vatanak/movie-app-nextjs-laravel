export interface Movie {
  id: number;
  title: string;
  genre: string;
  year: number;
  rating: number;
  runtime: number; // minutes
  description: string;
  poster_url: string;
  video_url?: string | null;
  director: string;
}

// Fallback data, used when the Laravel API is not running yet.
// The same movies are seeded by the backend (MovieSeeder.php).
export const sampleMovies: Movie[] = [
  { id: 1, title: "Dune: Part Two", genre: "Sci-Fi", year: 2024, rating: 8.6, runtime: 166, director: "Denis Villeneuve", poster_url: "https://image.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg", video_url: "https://test-videos.co.uk/vids/sintel/mp4/h264/720/Sintel_720_10s_1MB.mp4", description: "Paul Atreides unites with Chani and the Fremen while seeking revenge against the conspirators who destroyed his family." },
  { id: 2, title: "The Dark Knight", genre: "Action", year: 2008, rating: 9.0, runtime: 152, director: "Christopher Nolan", poster_url: "https://image.tmdb.org/t/p/w500/qJ2tW6WMUDux911r6m7haRef0WH.jpg", video_url: "https://download.samplelib.com/mp4/sample-20s.mp4", description: "Batman raises the stakes in his war on crime, but the Joker plunges Gotham into anarchy." },
  { id: 3, title: "Oppenheimer", genre: "Drama", year: 2023, rating: 8.4, runtime: 180, director: "Christopher Nolan", poster_url: "https://image.tmdb.org/t/p/w500/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg", video_url: "https://download.samplelib.com/mp4/sample-15s.mp4", description: "The story of J. Robert Oppenheimer and the creation of the atomic bomb." },
  { id: 4, title: "Spider-Man: Across the Spider-Verse", genre: "Animation", year: 2023, rating: 8.7, runtime: 140, director: "Joaquim Dos Santos", poster_url: "https://image.tmdb.org/t/p/w500/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg", video_url: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_1MB.mp4", description: "Miles Morales catapults across the Multiverse and clashes with a team of Spider-People." },
  { id: 5, title: "Interstellar", genre: "Sci-Fi", year: 2014, rating: 8.7, runtime: 169, director: "Christopher Nolan", poster_url: "https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg", video_url: "https://download.samplelib.com/mp4/sample-10s.mp4", description: "Explorers travel through a wormhole in space in an attempt to ensure humanity's survival." },
  { id: 6, title: "Parasite", genre: "Thriller", year: 2019, rating: 8.5, runtime: 132, director: "Bong Joon Ho", poster_url: "https://image.tmdb.org/t/p/w500/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg", video_url: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4", description: "A poor family schemes to become employed by a wealthy family, infiltrating their household one by one." },
  { id: 7, title: "The Batman", genre: "Action", year: 2022, rating: 7.7, runtime: 176, director: "Matt Reeves", poster_url: "https://image.tmdb.org/t/p/w500/74xTEgt7R36Fpooo50r9T25onhq.jpg", video_url: "https://download.samplelib.com/mp4/sample-5s.mp4", description: "Batman ventures into Gotham's underworld when a sadistic killer leaves a trail of cryptic clues." },
  { id: 8, title: "Coco", genre: "Family", year: 2017, rating: 8.4, runtime: 105, director: "Lee Unkrich", poster_url: "https://image.tmdb.org/t/p/w500/gGEsBPAijhVUFoiNpgZXqRVWJt2.jpg", video_url: "https://download.samplelib.com/mp4/sample-30s.mp4", description: "Aspiring musician Miguel journeys to the Land of the Dead to find his idol and unlock his family history." },
];
