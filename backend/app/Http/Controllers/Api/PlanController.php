<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Plan;
use Illuminate\Http\JsonResponse;

class PlanController extends Controller
{
    /** GET /api/plans */
    public function index(): JsonResponse
    {
        return response()->json(Plan::orderBy('price')->get());
    }
}
