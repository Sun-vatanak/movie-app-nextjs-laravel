<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Movie;
use App\Models\Payment;
use App\Models\Subscription;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdminController extends Controller
{
    /** GET /api/admin/stats */
    public function stats(): JsonResponse
    {
        return response()->json([
            'users' => User::count(),
            'movies' => Movie::count(),
            'active_subscriptions' => Subscription::where('status', 'active')->count(),
            'revenue' => (float) Payment::where('status', 'paid')->sum('amount'),
        ]);
    }

    /** GET /api/admin/users */
    public function users(): JsonResponse
    {
        return response()->json(
            User::with('activeSubscription.plan')->latest()->get()
        );
    }

    /**
     * Shared movie rules. Poster can be an uploaded image file ("poster")
     * OR an image URL ("poster_url") - one of the two is required on create.
     */
    private function movieData(Request $request, bool $creating): array
    {
        $data = $request->validate([
            'title' => [$creating ? 'required' : 'sometimes', 'string', 'max:255'],
            'genre' => [$creating ? 'required' : 'sometimes', 'string', 'max:100'],
            'year' => [$creating ? 'required' : 'sometimes', 'integer', 'min:1900', 'max:2100'],
            'rating' => [$creating ? 'required' : 'sometimes', 'numeric', 'min:0', 'max:10'],
            'runtime' => [$creating ? 'required' : 'sometimes', 'integer', 'min:1'],
            'description' => [$creating ? 'required' : 'sometimes', 'string'],
            'director' => [$creating ? 'required' : 'sometimes', 'string', 'max:255'],
            'poster_url' => ['nullable', 'url'],
            'poster' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120'], // 5 MB
            'video_url' => ['nullable', 'url'],
            // 200 MB. Also raise upload_max_filesize / post_max_size in php.ini for big files.
            'video' => ['nullable', 'file', 'mimes:mp4,webm,mov', 'max:204800'],
        ]);

        // Uploaded poster wins: store it on the public disk and use its URL.
        // Run `php artisan storage:link` once so /storage/... is reachable.
        if ($request->hasFile('poster')) {
            $path = $request->file('poster')->store('posters', 'public');
            $data['poster_url'] = url('/storage/' . $path);
        }
        unset($data['poster']);

        // Same for an uploaded video file (mp4/webm/mov).
        if ($request->hasFile('video')) {
            $path = $request->file('video')->store('videos', 'public');
            $data['video_url'] = url('/storage/' . $path);
        }
        unset($data['video']);

        if ($creating && empty($data['poster_url'])) {
            abort(422, 'Add a poster: upload an image file or paste a poster URL.');
        }

        return $data;
    }

    /** POST /api/admin/movies (multipart form: fields + optional poster file) */
    public function storeMovie(Request $request): JsonResponse
    {
        return response()->json(Movie::create($this->movieData($request, true)), 201);
    }

    /** POST /api/admin/movies/{movie} with _method=PUT (multipart update) */
    public function updateMovie(Request $request, Movie $movie): JsonResponse
    {
        $movie->update($this->movieData($request, false));
        return response()->json($movie);
    }

    /** DELETE /api/admin/movies/{movie} */
    public function destroyMovie(Movie $movie): JsonResponse
    {
        $movie->delete();
        return response()->json(['message' => 'Movie deleted']);
    }
}
