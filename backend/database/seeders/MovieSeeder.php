<?php

namespace Database\Seeders;

use App\Models\Movie;
use Illuminate\Database\Seeder;

class MovieSeeder extends Seeder
{
    public function run(): void
    {
        $movies = [
            ['title' => 'Dune: Part Two', 'genre' => 'Sci-Fi', 'year' => 2024, 'rating' => 8.6, 'runtime' => 166, 'director' => 'Denis Villeneuve', 'poster_url' => 'https://image.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg', 'video_url' => 'https://test-videos.co.uk/vids/sintel/mp4/h264/720/Sintel_720_10s_1MB.mp4', 'description' => 'Paul Atreides unites with Chani and the Fremen while seeking revenge against the conspirators who destroyed his family.'],
            ['title' => 'The Dark Knight', 'genre' => 'Action', 'year' => 2008, 'rating' => 9.0, 'runtime' => 152, 'director' => 'Christopher Nolan', 'poster_url' => 'https://image.tmdb.org/t/p/w500/qJ2tW6WMUDux911r6m7haRef0WH.jpg', 'video_url' => 'https://download.samplelib.com/mp4/sample-20s.mp4', 'description' => 'Batman raises the stakes in his war on crime, but the Joker plunges Gotham into anarchy.'],
            ['title' => 'Oppenheimer', 'genre' => 'Drama', 'year' => 2023, 'rating' => 8.4, 'runtime' => 180, 'director' => 'Christopher Nolan', 'poster_url' => 'https://image.tmdb.org/t/p/w500/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg', 'video_url' => 'https://download.samplelib.com/mp4/sample-15s.mp4', 'description' => 'The story of J. Robert Oppenheimer and the creation of the atomic bomb.'],
            ['title' => 'Spider-Man: Across the Spider-Verse', 'genre' => 'Animation', 'year' => 2023, 'rating' => 8.7, 'runtime' => 140, 'director' => 'Joaquim Dos Santos', 'poster_url' => 'https://image.tmdb.org/t/p/w500/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg', 'video_url' => 'https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_1MB.mp4', 'description' => 'Miles Morales catapults across the Multiverse and clashes with a team of Spider-People.'],
            ['title' => 'Interstellar', 'genre' => 'Sci-Fi', 'year' => 2014, 'rating' => 8.7, 'runtime' => 169, 'director' => 'Christopher Nolan', 'poster_url' => 'https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg', 'video_url' => 'https://download.samplelib.com/mp4/sample-10s.mp4', 'description' => 'Explorers travel through a wormhole in space in an attempt to ensure humanity\'s survival.'],
            ['title' => 'Parasite', 'genre' => 'Thriller', 'year' => 2019, 'rating' => 8.5, 'runtime' => 132, 'director' => 'Bong Joon Ho', 'poster_url' => 'https://image.tmdb.org/t/p/w500/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg', 'video_url' => 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4', 'description' => 'A poor family schemes to become employed by a wealthy family, infiltrating their household one by one.'],
            ['title' => 'The Batman', 'genre' => 'Action', 'year' => 2022, 'rating' => 7.7, 'runtime' => 176, 'director' => 'Matt Reeves', 'poster_url' => 'https://image.tmdb.org/t/p/w500/74xTEgt7R36Fpooo50r9T25onhq.jpg', 'video_url' => 'https://download.samplelib.com/mp4/sample-5s.mp4', 'description' => 'Batman ventures into Gotham\'s underworld when a sadistic killer leaves a trail of cryptic clues.'],
            ['title' => 'Coco', 'genre' => 'Family', 'year' => 2017, 'rating' => 8.4, 'runtime' => 105, 'director' => 'Lee Unkrich', 'poster_url' => 'https://image.tmdb.org/t/p/w500/gGEsBPAijhVUFoiNpgZXqRVWJt2.jpg', 'video_url' => 'https://download.samplelib.com/mp4/sample-30s.mp4', 'description' => 'Aspiring musician Miguel journeys to the Land of the Dead to find his idol and unlock his family history.'],
        ];

        foreach ($movies as $movie) {
            Movie::create($movie);
        }
    }
}
