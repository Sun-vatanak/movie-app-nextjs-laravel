<?php

use App\Http\Controllers\Admin\AdminController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\MovieController;
use App\Http\Controllers\Api\PlanController;
use App\Http\Controllers\Api\SubscriptionController;
use Illuminate\Support\Facades\Route;

// Public
Route::get('/movies', [MovieController::class, 'index']);
Route::get('/movies/{movie}', [MovieController::class, 'show']);
Route::get('/plans', [PlanController::class, 'index']);
Route::post('/register/send-code', [AuthController::class, 'sendRegisterCode']);
Route::post('/register', [AuthController::class, 'register']);
Route::post('/login', [AuthController::class, 'login']);

// Logged-in users
Route::middleware('auth:sanctum')->group(function () {
    Route::get('/me', [AuthController::class, 'me']);
    Route::put('/me', [AuthController::class, 'updateProfile']);
    Route::post('/me/avatar', [AuthController::class, 'uploadAvatar']);
    Route::post('/me/password', [AuthController::class, 'changePassword']);
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::post('/subscribe', [SubscriptionController::class, 'store']);
    Route::post('/subscription/cancel', [SubscriptionController::class, 'cancel']);

    // Admins only
    Route::middleware('admin')->prefix('admin')->group(function () {
        Route::get('/stats', [AdminController::class, 'stats']);
        Route::get('/users', [AdminController::class, 'users']);
        Route::patch('/users/{user}/role', [AdminController::class, 'updateUserRole']);
        Route::delete('/users/{user}', [AdminController::class, 'destroyUser']);
        Route::post('/genres/rename', [AdminController::class, 'renameGenre']);
        Route::get('/categories', [AdminController::class, 'categories']);
        Route::post('/categories', [AdminController::class, 'storeCategory']);
        Route::delete('/categories/{category}', [AdminController::class, 'destroyCategory']);
        Route::post('/import-video', [AdminController::class, 'importVideo']);
        Route::post('/dub-jobs', [AdminController::class, 'startDubJob']);
        Route::post('/dub-jobs/local', [AdminController::class, 'localDubJob']);
        Route::post('/cut-jobs', [AdminController::class, 'startCutJob']);
        Route::post('/download-jobs', [AdminController::class, 'startDownloadJob']);
        Route::get('/khmer-videos', [AdminController::class, 'khmerVideos']);
        Route::post('/audio-jobs', [AdminController::class, 'startAudioJob']);
        Route::post('/animation-jobs', [AdminController::class, 'startAnimationJob']);
        Route::get('/animation-jobs/{id}', [AdminController::class, 'animationJob']);
        Route::get('/voice-profiles', [AdminController::class, 'voiceProfiles']);
        Route::post('/join-jobs', [AdminController::class, 'startJoinJob']);
        Route::get('/join-jobs/{id}', [AdminController::class, 'joinJob']);
        Route::get('/audio-jobs/{id}', [AdminController::class, 'audioJob']);
        Route::delete('/dub-jobs/{id}', [AdminController::class, 'deleteDubJob']);
        Route::get('/khmer-audios', [AdminController::class, 'khmerAudios']);
        Route::post('/khmer-videos/attach', [AdminController::class, 'attachKhmerVideo']);
        Route::get('/download-jobs/{id}', [AdminController::class, 'downloadJob']);
        Route::get('/cut-jobs/{id}', [AdminController::class, 'cutJob']);
        Route::get('/dub-jobs/{id}', [AdminController::class, 'dubJob']);
        Route::post('/translate-srt', [AdminController::class, 'translateSrt']);
        Route::post('/movies', [AdminController::class, 'storeMovie']);
        // POST with _method=PUT is used for edits because browsers cannot
        // send files with a real PUT request; plain PUT also works.
        Route::match(['put', 'post'], '/movies/{movie}', [AdminController::class, 'updateMovie']);
        Route::delete('/movies/{movie}', [AdminController::class, 'destroyMovie']);
    });
});
