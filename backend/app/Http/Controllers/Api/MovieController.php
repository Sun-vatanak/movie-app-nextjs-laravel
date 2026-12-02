<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Movie;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MovieController extends Controller
{
    /** GET /api/movies?search=&genre= */
    public function index(Request $request): JsonResponse
    {
        $movies = Movie::query()
            ->when($request->filled('genre') && $request->genre !== 'All',
                fn ($q) => $q->where('genre', $request->genre))
            ->when($request->filled('search'),
                fn ($q) => $q->where(function ($sub) use ($request) {
                    $term = '%' . $request->search . '%';
                    $sub->where('title', 'like', $term)
                        ->orWhere('director', 'like', $term)
                        ->orWhere('genre', 'like', $term);
                }))
            ->orderByDesc('rating')
            ->get();

        return response()->json($movies);
    }

    /** GET /api/movies/{movie} */
    public function show(Movie $movie): JsonResponse
    {
        return response()->json($movie);
    }
}
