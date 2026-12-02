<?php

use App\Http\Middleware\AdminMiddleware;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__ . '/../routes/web.php',
        api: __DIR__ . '/../routes/api.php',
        commands: __DIR__ . '/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware) {
        // Makes the "admin" route middleware available (Laravel 11 style).
        $middleware->alias(['admin' => AdminMiddleware::class]);
        // API is used by the separate Next.js frontend, so it is stateless
        // (Sanctum personal access tokens, no session/CSRF for /api).
        $middleware->api(prepend: []);
    })
    ->withExceptions(function (Exceptions $exceptions) {
        //
    })->create();
