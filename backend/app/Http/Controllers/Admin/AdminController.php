<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Category;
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

    /** PATCH /api/admin/users/{user}/role  { role: "user" | "admin" } */
    public function updateUserRole(Request $request, User $user): JsonResponse
    {
        $data = $request->validate([
            'role' => ['required', 'in:user,admin'],
        ]);

        if ($user->id === $request->user()->id && $data['role'] !== 'admin') {
            abort(422, 'You cannot remove your own admin role.');
        }

        $user->update(['role' => $data['role']]);

        return response()->json($user->load('activeSubscription.plan'));
    }

    /** DELETE /api/admin/users/{user} */
    public function destroyUser(Request $request, User $user): JsonResponse
    {
        if ($user->id === $request->user()->id) {
            abort(422, 'You cannot delete your own account.');
        }

        $user->tokens()->delete();
        $user->payments()->delete();
        $user->subscriptions()->delete();
        $user->delete();

        return response()->json(['message' => 'User deleted']);
    }

    /** POST /api/admin/genres/rename  { from, to } — renames a category on every movie in it */
    public function renameGenre(Request $request): JsonResponse
    {
        $data = $request->validate([
            'from' => ['required', 'string', 'max:100'],
            'to' => ['required', 'string', 'max:100'],
        ]);

        $count = Movie::where('genre', $data['from'])->update(['genre' => $data['to']]);
        Category::where('name', $data['from'])->update(['name' => $data['to']]);

        return response()->json(['updated' => $count, 'genre' => $data['to']]);
    }

    /** GET /api/admin/categories — stored categories merged with genres in use, each with its movie count */
    public function categories(): JsonResponse
    {
        $counts = Movie::selectRaw('genre, count(*) as total')
            ->groupBy('genre')
            ->pluck('total', 'genre');

        $names = collect($counts->keys())
            ->merge(Category::pluck('name'))
            ->unique()
            ->sort()
            ->values();

        return response()->json($names->map(function ($name) use ($counts) {
            $category = Category::where('name', $name)->first();

            return [
                'id' => $category?->id,
                'name' => $name,
                'movies_count' => (int) ($counts[$name] ?? 0),
            ];
        }));
    }

    /** POST /api/admin/categories  { name } */
    public function storeCategory(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:100', 'unique:categories,name'],
        ]);

        $category = Category::create($data);

        return response()->json([
            'id' => $category->id,
            'name' => $category->name,
            'movies_count' => 0,
        ], 201);
    }

    /** DELETE /api/admin/categories/{category} — only when no movie uses it */
    public function destroyCategory(Category $category): JsonResponse
    {
        if (Movie::where('genre', $category->name)->exists()) {
            abort(422, 'This category still has movies. Rename it, or move its movies first.');
        }

        $category->delete();

        return response()->json(['message' => 'Category deleted']);
    }
}
