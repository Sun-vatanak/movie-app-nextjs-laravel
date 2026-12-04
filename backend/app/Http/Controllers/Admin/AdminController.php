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
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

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

    /** POST /api/admin/import-video  { url, movie_id }
     *  Downloads a video file from a direct link on another website and
     *  attaches it to an existing movie as its video. */
    public function importVideo(Request $request): JsonResponse
    {
        $data = $request->validate([
            'url' => ['required', 'url'],
            'movie_id' => ['required', 'exists:movies,id'],
        ]);

        $movie = Movie::findOrFail($data['movie_id']);

        $ext = strtolower(pathinfo(parse_url($data['url'], PHP_URL_PATH) ?? '', PATHINFO_EXTENSION));
        if (!in_array($ext, ['mp4', 'webm', 'mov', 'm4v'], true)) {
            return response()->json([
                'message' => 'The link must point directly to a video file (mp4, webm, mov). For YouTube and other video pages, use the Khmer Dub tool instead.',
            ], 422);
        }

        $relative = 'videos/imported-' . Str::random(16) . '.' . $ext;
        $absolute = Storage::disk('public')->path($relative);

        try {
            $response = Http::withOptions(['sink' => $absolute])->timeout(900)->get($data['url']);
            if (!$response->successful()) {
                @unlink($absolute);
                return response()->json(['message' => 'The other website refused the download (HTTP ' . $response->status() . ').'], 422);
            }
        } catch (\Throwable $e) {
            @unlink($absolute);
            return response()->json(['message' => 'The download failed. Check the link and try again.'], 422);
        }

        $size = @filesize($absolute) ?: 0;
        if ($size < 10000) {
            @unlink($absolute);
            return response()->json(['message' => 'The downloaded file is too small to be a video - the link probably points to a web page, not a file.'], 422);
        }
        if ($size > 500 * 1024 * 1024) {
            @unlink($absolute);
            return response()->json(['message' => 'That video is larger than 500 MB.'], 422);
        }

        $movie->video_url = url('/storage/' . $relative);
        $movie->save();

        return response()->json([
            'message' => "Downloaded (" . round($size / 1048576, 1) . " MB) and attached to {$movie->title}.",
            'movie' => $movie,
        ]);
    }

    /** POST /api/admin/translate-srt  (multipart: subtitle=.srt file)
     *  Translates a Chinese subtitle file to Khmer, line by line, keeping
     *  the timings. Returns the cues (for preview) and the finished .srt. */
    public function translateSrt(Request $request): JsonResponse
    {
        $request->validate([
            'subtitle' => ['required', 'file', 'max:2048'],
        ]);

        $sourceLang = $request->input('lang') === 'en' ? 'en' : 'zh-CN';

        $raw = (string) file_get_contents($request->file('subtitle')->getRealPath());
        $raw = preg_replace('/^\xEF\xBB\xBF/', '', $raw) ?? $raw;

        $cues = [];
        foreach (preg_split('/\r?\n\s*\r?\n/', trim($raw)) ?: [] as $block) {
            $lines = array_values(array_filter(
                array_map('trim', preg_split('/\r?\n/', (string) $block) ?: []),
                fn ($l) => $l !== ''
            ));
            $timeIdx = null;
            foreach ($lines as $i => $line) {
                if (str_contains($line, '-->')) {
                    $timeIdx = $i;
                    break;
                }
            }
            if ($timeIdx === null) {
                continue;
            }
            [$start, $end] = array_map('trim', explode('-->', $lines[$timeIdx]));
            $text = implode(' ', array_slice($lines, $timeIdx + 1));
            if ($text !== '') {
                $cues[] = ['start' => $start, 'end' => $end, 'zh' => $text, 'km' => ''];
            }
        }

        if (!$cues) {
            return response()->json(['message' => 'No subtitle lines were found in that file.'], 422);
        }
        if (count($cues) > 300) {
            return response()->json(['message' => 'That file has more than 300 lines. Please use a trailer subtitle.'], 422);
        }

        foreach ($cues as &$cue) {
            try {
                $res = Http::timeout(15)->get('https://translate.googleapis.com/translate_a/single', [
                    'client' => 'gtx',
                    'sl' => $sourceLang,
                    'tl' => 'km',
                    'dt' => 't',
                    'q' => $cue['zh'],
                ]);
                $out = '';
                foreach (($res->json()[0] ?? []) as $segment) {
                    $out .= $segment[0] ?? '';
                }
                $cue['km'] = trim($out) !== '' ? trim($out) : $cue['zh'];
            } catch (\Throwable $e) {
                $cue['km'] = $cue['zh'];
            }
        }
        unset($cue);

        $srt = '';
        foreach ($cues as $i => $cue) {
            $srt .= ($i + 1) . "\n{$cue['start']} --> {$cue['end']}\n{$cue['km']}\n\n";
        }

        return response()->json(['cues' => $cues, 'srt' => $srt]);
    }

    /** POST /api/admin/dub-jobs  { url, movie_id, seconds }
     *  ONE PROCESS: starts the Khmer dub pipeline in the background
     *  (download video + catch Chinese subtitles -> translate to Khmer
     *  -> VoxCPM2 voice -> mix trailer). Poll dubJob() for progress. */
    public function startDubJob(Request $request): JsonResponse
    {
        $data = $request->validate([
            'url' => ['required', 'url'],
            'movie_id' => ['required', 'exists:movies,id'],
            'seconds' => ['nullable', 'integer', 'in:0,60,90,120'],
            'lang' => ['nullable', 'string', 'in:zh,en'],
            'quality' => ['nullable', 'integer', 'in:0,480,720,1080,1440,2160'],
        ]);

        $script = null;
        foreach ([
            env('DUB_TOOL_PATH'),
            base_path('../../movie-app-nextjs-laravel/tools/khmer-dub/dub.py'),
            base_path('tools/khmer-dub/dub.py'),
        ] as $candidate) {
            if ($candidate && is_file($candidate)) {
                $script = $candidate;
                break;
            }
        }
        if (!$script) {
            return response()->json(['message' => 'The dub tool (tools/khmer-dub/dub.py) was not found on this computer.'], 422);
        }

        // Pick the Python that actually has the dub packages installed,
        // and check ffmpeg exists - fail here with a clear message
        // instead of dying inside the background job.
        $python = null;
        $check = 'import importlib.util,sys; sys.exit(0 if all(importlib.util.find_spec(m) for m in ["yt_dlp","deep_translator","voxcpm","soundfile","numpy"]) else 1)';
        foreach (['/opt/homebrew/bin/python3', '/opt/homebrew/bin/python3.13', '/opt/homebrew/bin/python3.12', '/usr/local/bin/python3', '/usr/bin/python3', 'python3'] as $candidate) {
            if ($candidate !== 'python3' && !is_executable($candidate)) {
                continue;
            }
            $code = 1;
            exec(escapeshellarg($candidate) . ' -c ' . escapeshellarg($check) . ' 2>/dev/null', $unused, $code);
            if ($code === 0) {
                $python = $candidate;
                break;
            }
        }
        if (!$python) {
            return response()->json(['message' => 'The dub tools are not installed yet. Open Terminal and run: pip3 install yt-dlp deep-translator voxcpm soundfile numpy curl-cffi - then press Start again.'], 422);
        }
        $hasFfmpeg = false;
        foreach (['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'] as $candidate) {
            if (is_executable($candidate)) {
                $hasFfmpeg = true;
                break;
            }
        }
        if (!$hasFfmpeg) {
            exec('command -v ffmpeg 2>/dev/null', $ffmpegOut, $ffmpegCode);
            $hasFfmpeg = $ffmpegCode === 0;
        }
        if (!$hasFfmpeg) {
            return response()->json(['message' => 'ffmpeg is not installed yet. Open Terminal and run: brew install ffmpeg - then press Start again.'], 422);
        }

        $id = Str::random(12);
        $dir = storage_path('app/dub-jobs/' . $id);
        @mkdir($dir, 0777, true);
        file_put_contents($dir . '/job.json', json_encode([
            'id' => $id,
            'movie_id' => (int) $data['movie_id'],
            'url' => $data['url'],
            'seconds' => (int) ($data['seconds'] ?? 90),
            'quality' => (int) ($data['quality'] ?? 1080),
            'attached' => false,
        ]));

        $cmd = sprintf(
            'cd %s && nohup %s %s --url %s --seconds %d --out %s --progress %s%s%s%s > %s 2>&1 < /dev/null &',
            escapeshellarg($dir),
            escapeshellarg($python),
            escapeshellarg($script),
            escapeshellarg($data['url']),
            (int) ($data['seconds'] ?? 90),
            escapeshellarg($dir . '/trailer_khmer.mp4'),
            escapeshellarg($dir . '/progress.json'),
            (int) ($data['seconds'] ?? 90) === 0 ? ' --full' : '',
            ($data['lang'] ?? 'zh') === 'en' ? ' --lang en' : '',
            ' --quality ' . (int) ($data['quality'] ?? 1080),
            escapeshellarg($dir . '/log.txt')
        );
        // Launch fully detached with every descriptor pointed at a file.
        // (exec() can hang the request here: the background process may
        // inherit the request's pipes and PHP waits for them to close -
        // the browser then reports a misleading "CORS / Failed to fetch"
        // even though the job started fine.)
        $proc = proc_open($cmd, [
            0 => ['file', '/dev/null', 'r'],
            1 => ['file', $dir . '/log.txt', 'a'],
            2 => ['file', $dir . '/log.txt', 'a'],
        ], $pipes);
        if (is_resource($proc)) {
            proc_close($proc);
        }

        return response()->json(['id' => $id, 'status' => 'running', 'step' => 'starting']);
    }

    /** POST /api/admin/dub-jobs/local  (multipart or fields)
     *  Same one-process Khmer dub, but for a video file the user already
     *  has: either an uploaded file, or a path on this Mac (best for
     *  very large files). An optional subtitle (.srt) can be uploaded;
     *  without one, the tool listens to the sound and makes subtitles
     *  itself (speech-to-text). Poll dubJob() for progress. */
    public function localDubJob(Request $request): JsonResponse
    {
        $data = $request->validate([
            'movie_id' => ['required', 'exists:movies,id'],
            'seconds' => ['nullable', 'integer', 'in:0,60,90,120'],
            'lang' => ['nullable', 'string', 'in:zh,en'],
            'video_path' => ['nullable', 'string'],
            'srt_path' => ['nullable', 'string'],
            'video' => ['nullable', 'file', 'max:6291456'],
            'subtitle' => ['nullable', 'file', 'max:10240'],
        ]);

        $script = null;
        foreach ([
            env('DUB_TOOL_PATH'),
            base_path('../../movie-app-nextjs-laravel/tools/khmer-dub/dub.py'),
            base_path('tools/khmer-dub/dub.py'),
        ] as $candidate) {
            if ($candidate && is_file($candidate)) {
                $script = $candidate;
                break;
            }
        }
        if (!$script) {
            return response()->json(['message' => 'The dub tool (tools/khmer-dub/dub.py) was not found on this computer.'], 422);
        }

        $python = null;
        $check = 'import importlib.util,sys; sys.exit(0 if all(importlib.util.find_spec(m) for m in ["yt_dlp","deep_translator","voxcpm","soundfile","numpy"]) else 1)';
        foreach (['/opt/homebrew/bin/python3', '/opt/homebrew/bin/python3.13', '/opt/homebrew/bin/python3.12', '/usr/local/bin/python3', '/usr/bin/python3', 'python3'] as $candidate) {
            if ($candidate !== 'python3' && !is_executable($candidate)) {
                continue;
            }
            $code = 1;
            exec(escapeshellarg($candidate) . ' -c ' . escapeshellarg($check) . ' 2>/dev/null', $unused, $code);
            if ($code === 0) {
                $python = $candidate;
                break;
            }
        }
        if (!$python) {
            return response()->json(['message' => 'The dub tools are not installed yet. Open Terminal and run: pip3 install yt-dlp deep-translator voxcpm soundfile numpy curl-cffi - then press Start again.'], 422);
        }
        $hasFfmpeg = false;
        foreach (['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'] as $candidate) {
            if (is_executable($candidate)) {
                $hasFfmpeg = true;
                break;
            }
        }
        if (!$hasFfmpeg) {
            return response()->json(['message' => 'ffmpeg is not installed yet. Open Terminal and run: brew install ffmpeg - then press Start again.'], 422);
        }

        $id = Str::random(12);
        $dir = storage_path('app/dub-jobs/' . $id);
        @mkdir($dir, 0777, true);

        // The video: an uploaded file, or a path on this Mac.
        $videoFile = null;
        if ($request->hasFile('video')) {
            $ext = strtolower($request->file('video')->getClientOriginalExtension() ?: 'mp4');
            $videoFile = $dir . '/input.' . preg_replace('/[^a-z0-9]/', '', $ext);
            $request->file('video')->move($dir, basename($videoFile));
        } elseif (!empty($data['video_path'])) {
            if (!is_file($data['video_path'])) {
                return response()->json(['message' => 'Video file not found on this Mac: ' . $data['video_path']], 422);
            }
            $videoFile = $data['video_path'];
        }
        if (!$videoFile) {
            return response()->json(['message' => 'Choose a video file, or paste its path on this Mac.'], 422);
        }

        // The subtitle (optional): uploaded, a path, or none (the tool
        // then makes subtitles from the sound itself).
        $srtFile = null;
        if ($request->hasFile('subtitle')) {
            $srtFile = $dir . '/input.srt';
            $request->file('subtitle')->move($dir, 'input.srt');
        } elseif (!empty($data['srt_path'])) {
            if (!is_file($data['srt_path'])) {
                return response()->json(['message' => 'Subtitle file not found on this Mac: ' . $data['srt_path']], 422);
            }
            $srtFile = $data['srt_path'];
        }

        file_put_contents($dir . '/job.json', json_encode([
            'id' => $id,
            'movie_id' => (int) $data['movie_id'],
            'url' => 'file:' . $videoFile,
            'seconds' => (int) ($data['seconds'] ?? 90),
            'quality' => 0,
            'attached' => false,
        ]));

        $cmd = sprintf(
            'cd %s && nohup %s %s --file %s --seconds %d --out %s --progress %s%s%s%s > %s 2>&1 < /dev/null &',
            escapeshellarg($dir),
            escapeshellarg($python),
            escapeshellarg($script),
            escapeshellarg($videoFile),
            (int) ($data['seconds'] ?? 90),
            escapeshellarg($dir . '/trailer_khmer.mp4'),
            escapeshellarg($dir . '/progress.json'),
            (int) ($data['seconds'] ?? 90) === 0 ? ' --full' : '',
            ($data['lang'] ?? 'zh') === 'en' ? ' --lang en' : '',
            $srtFile ? ' --srt ' . escapeshellarg($srtFile) : '',
            escapeshellarg($dir . '/log.txt')
        );
        $proc = proc_open($cmd, [
            0 => ['file', '/dev/null', 'r'],
            1 => ['file', $dir . '/log.txt', 'a'],
            2 => ['file', $dir . '/log.txt', 'a'],
        ], $pipes);
        if (is_resource($proc)) {
            proc_close($proc);
        }

        return response()->json(['id' => $id, 'status' => 'running', 'step' => 'starting']);
    }

    /** POST /api/admin/cut-jobs  (multipart or fields)
     *  Cut a clip out of a video the user already has (an uploaded
     *  file, or a path on this Mac), ready to post to Facebook /
     *  YouTube. Runs tools/video-cut/cut.py in the background;
     *  poll cutJob() for progress and the download URL. */
    public function startCutJob(Request $request): JsonResponse
    {
        $data = $request->validate([
            'start' => ['nullable', 'string'],
            'end' => ['nullable', 'string'],
            'aspect' => ['nullable', 'string', 'in:original,vertical'],
            'video_path' => ['nullable', 'string'],
            'video' => ['nullable', 'file', 'max:6291456'],
            'mode' => ['nullable', 'string', 'in:manual,auto'],
            'count' => ['nullable', 'integer', 'min:1', 'max:5'],
            'length' => ['nullable', 'integer', 'in:15,30,60,90,120'],
        ]);
        $auto = ($data['mode'] ?? 'manual') === 'auto';

        $script = null;
        foreach ([
            env('CUT_TOOL_PATH'),
            base_path('../../movie-app-nextjs-laravel/tools/video-cut/cut.py'),
            base_path('tools/video-cut/cut.py'),
        ] as $candidate) {
            if ($candidate && is_file($candidate)) {
                $script = $candidate;
                break;
            }
        }
        if (!$script) {
            return response()->json(['message' => 'The cutter tool (tools/video-cut/cut.py) was not found on this computer.'], 422);
        }
        $python = null;
        foreach (['/opt/homebrew/bin/python3', '/opt/homebrew/bin/python3.13', '/opt/homebrew/bin/python3.12', '/usr/local/bin/python3', '/usr/bin/python3', 'python3'] as $candidate) {
            if ($candidate === 'python3' || is_executable($candidate)) {
                $python = $candidate;
                break;
            }
        }
        $hasFfmpeg = false;
        foreach (['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'] as $candidate) {
            if (is_executable($candidate)) {
                $hasFfmpeg = true;
                break;
            }
        }
        if (!$hasFfmpeg) {
            return response()->json(['message' => 'ffmpeg is not installed yet. Open Terminal and run: brew install ffmpeg - then press Start again.'], 422);
        }

        $id = Str::random(12);
        $dir = storage_path('app/cut-jobs/' . $id);
        @mkdir($dir, 0777, true);

        $videoFile = null;
        if ($request->hasFile('video')) {
            $ext = strtolower($request->file('video')->getClientOriginalExtension() ?: 'mp4');
            $videoFile = $dir . '/input.' . preg_replace('/[^a-z0-9]/', '', $ext);
            $request->file('video')->move($dir, basename($videoFile));
        } elseif (!empty($data['video_path'])) {
            if (!is_file($data['video_path'])) {
                return response()->json(['message' => 'Video file not found on this Mac: ' . $data['video_path']], 422);
            }
            $videoFile = $data['video_path'];
        }
        if (!$videoFile) {
            return response()->json(['message' => 'Choose a video file, or paste its path on this Mac.'], 422);
        }

        file_put_contents($dir . '/job.json', json_encode([
            'id' => $id,
            'attached' => false,
            'mode' => $auto ? 'auto' : 'manual',
        ]));

        if ($auto) {
            $cmd = sprintf(
                'cd %s && nohup %s %s --file %s --auto --count %d --length %d --aspect %s --outdir %s --progress %s > %s 2>&1 < /dev/null &',
                escapeshellarg($dir),
                escapeshellarg($python),
                escapeshellarg($script),
                escapeshellarg($videoFile),
                (int) ($data['count'] ?? 3),
                (int) ($data['length'] ?? 60),
                escapeshellarg($data['aspect'] ?? 'original'),
                escapeshellarg($dir),
                escapeshellarg($dir . '/progress.json'),
                escapeshellarg($dir . '/log.txt')
            );
        } else {
            $cmd = sprintf(
                'cd %s && nohup %s %s --file %s --start %s --aspect %s --out %s --progress %s%s > %s 2>&1 < /dev/null &',
                escapeshellarg($dir),
                escapeshellarg($python),
                escapeshellarg($script),
                escapeshellarg($videoFile),
                escapeshellarg(($data['start'] ?? '') !== '' ? $data['start'] : '0'),
                escapeshellarg($data['aspect'] ?? 'original'),
                escapeshellarg($dir . '/clip.mp4'),
                escapeshellarg($dir . '/progress.json'),
                !empty($data['end']) ? ' --end ' . escapeshellarg($data['end']) : '',
                escapeshellarg($dir . '/log.txt')
            );
        }
        $proc = proc_open($cmd, [
            0 => ['file', '/dev/null', 'r'],
            1 => ['file', $dir . '/log.txt', 'a'],
            2 => ['file', $dir . '/log.txt', 'a'],
        ], $pipes);
        if (is_resource($proc)) {
            proc_close($proc);
        }

        return response()->json(['id' => $id, 'status' => 'running', 'step' => 'starting']);
    }

    /** GET /api/admin/cut-jobs/{id} - progress + the clip URL when done. */
    public function cutJob(string $id): JsonResponse
    {
        if (!preg_match('/^[A-Za-z0-9]+$/', $id)) {
            return response()->json(['message' => 'Bad job id.'], 404);
        }
        $dir = storage_path('app/cut-jobs/' . $id);
        $jobFile = $dir . '/job.json';
        if (!is_file($jobFile)) {
            return response()->json(['message' => 'Job not found.'], 404);
        }
        $job = json_decode((string) file_get_contents($jobFile), true) ?: [];
        $progress = is_file($dir . '/progress.json')
            ? (json_decode((string) file_get_contents($dir . '/progress.json'), true) ?: [])
            : [];
        $step = $progress['step'] ?? 'starting';
        $status = $step === 'done' ? 'done' : ($step === 'error' ? 'error' : 'running');

        $log = '';
        if (is_file($dir . '/log.txt')) {
            $lines = file($dir . '/log.txt', FILE_IGNORE_NEW_LINES) ?: [];
            $log = implode("\n", array_slice($lines, -20));
        }

        // Auto mode: publish every highlight clip from result.json.
        if ($status === 'done' && ($job['mode'] ?? 'manual') === 'auto'
            && empty($job['clips_published']) && is_file($dir . '/result.json')) {
            $result = json_decode((string) file_get_contents($dir . '/result.json'), true) ?: [];
            $clips = [];
            foreach (($result['clips'] ?? []) as $i => $clip) {
                $file = $dir . '/' . ($clip['file'] ?? '');
                if (!is_file($file)) {
                    continue;
                }
                $relative = 'videos/clip-' . $id . '-' . ($i + 1) . '.mp4';
                $dest = Storage::disk('public')->path($relative);
                @mkdir(dirname($dest), 0777, true);
                if (@copy($file, $dest)) {
                    $clips[] = [
                        'url' => url('/storage/' . $relative),
                        'start' => $clip['start'] ?? 0,
                        'end' => $clip['end'] ?? 0,
                        'score' => $clip['score'] ?? 0,
                    ];
                }
            }
            if ($clips) {
                $job['clips'] = $clips;
                $job['clips_published'] = true;
                file_put_contents($jobFile, json_encode($job));
            }
        }

        $videoUrl = null;
        if ($status === 'done' && empty($job['attached'])) {
            $file = $dir . '/clip.mp4';
            if (is_file($file)) {
                $relative = 'videos/clip-' . $id . '.mp4';
                $dest = Storage::disk('public')->path($relative);
                @mkdir(dirname($dest), 0777, true);
                if (@copy($file, $dest)) {
                    $videoUrl = url('/storage/' . $relative);
                    $job['attached'] = true;
                    $job['video_url'] = $videoUrl;
                    file_put_contents($jobFile, json_encode($job));
                }
            }
        } elseif ($status === 'done') {
            $videoUrl = $job['video_url'] ?? null;
        }

        return response()->json([
            'id' => $id,
            'status' => $status,
            'step' => $step,
            'detail' => $progress['detail'] ?? '',
            'log' => $log,
            'video_url' => $videoUrl,
            'clips' => $job['clips'] ?? [],
        ]);
    }

    /** POST /api/admin/download-jobs  { url, quality, folder }
     *  Download a video from a website/app link straight into a
     *  folder on this Mac (default ~/Downloads). Runs
     *  tools/video-download/download.py in the background;
     *  poll downloadJob() for the saved file's path. */
    public function startDownloadJob(Request $request): JsonResponse
    {
        $data = $request->validate([
            'url' => ['required', 'url'],
            'quality' => ['nullable', 'integer', 'in:0,480,720,1080,1440,2160'],
            'folder' => ['nullable', 'string'],
        ]);

        $script = null;
        foreach ([
            env('DOWNLOAD_TOOL_PATH'),
            base_path('../../movie-app-nextjs-laravel/tools/video-download/download.py'),
            base_path('tools/video-download/download.py'),
        ] as $candidate) {
            if ($candidate && is_file($candidate)) {
                $script = $candidate;
                break;
            }
        }
        if (!$script) {
            return response()->json(['message' => 'The download tool (tools/video-download/download.py) was not found on this computer.'], 422);
        }
        $python = null;
        $check = 'import importlib.util,sys; sys.exit(0 if importlib.util.find_spec("yt_dlp") else 1)';
        foreach (['/opt/homebrew/bin/python3', '/opt/homebrew/bin/python3.13', '/opt/homebrew/bin/python3.12', '/usr/local/bin/python3', '/usr/bin/python3', 'python3'] as $candidate) {
            if ($candidate !== 'python3' && !is_executable($candidate)) {
                continue;
            }
            $code = 1;
            exec(escapeshellarg($candidate) . ' -c ' . escapeshellarg($check) . ' 2>/dev/null', $unused, $code);
            if ($code === 0) {
                $python = $candidate;
                break;
            }
        }
        if (!$python) {
            return response()->json(['message' => 'yt-dlp is not installed yet. Open Terminal and run: /opt/homebrew/bin/python3.13 -m pip install --break-system-packages yt-dlp - then press Start again.'], 422);
        }

        $home = getenv('HOME') ?: '';
        $folder = trim((string) ($data['folder'] ?? ''));
        if ($folder === '') {
            $folder = '~/Downloads';
        }
        if (str_starts_with($folder, '~/')) {
            $folder = $home . substr($folder, 1);
        } elseif ($folder === '~') {
            $folder = $home;
        }
        if (!str_starts_with($folder, '/')) {
            return response()->json(['message' => 'The folder must be a full path on this Mac, e.g. ~/Downloads or /Users/you/Desktop.'], 422);
        }
        if (!is_dir($folder)) {
            @mkdir($folder, 0777, true);
        }
        if (!is_dir($folder)) {
            return response()->json(['message' => 'Could not create the folder: ' . $folder], 422);
        }

        $id = Str::random(12);
        $dir = storage_path('app/download-jobs/' . $id);
        @mkdir($dir, 0777, true);
        file_put_contents($dir . '/job.json', json_encode([
            'id' => $id,
            'url' => $data['url'],
            'folder' => $folder,
        ]));

        $cmd = sprintf(
            'cd %s && nohup %s %s --url %s --quality %d --folder %s --progress %s > %s 2>&1 < /dev/null &',
            escapeshellarg($dir),
            escapeshellarg($python),
            escapeshellarg($script),
            escapeshellarg($data['url']),
            (int) ($data['quality'] ?? 1080),
            escapeshellarg($folder),
            escapeshellarg($dir . '/progress.json'),
            escapeshellarg($dir . '/log.txt')
        );
        $proc = proc_open($cmd, [
            0 => ['file', '/dev/null', 'r'],
            1 => ['file', $dir . '/log.txt', 'a'],
            2 => ['file', $dir . '/log.txt', 'a'],
        ], $pipes);
        if (is_resource($proc)) {
            proc_close($proc);
        }

        return response()->json(['id' => $id, 'status' => 'running', 'step' => 'starting']);
    }

    /** GET /api/admin/download-jobs/{id} - progress + saved file info. */
    public function downloadJob(string $id): JsonResponse
    {
        if (!preg_match('/^[A-Za-z0-9]+$/', $id)) {
            return response()->json(['message' => 'Bad job id.'], 404);
        }
        $dir = storage_path('app/download-jobs/' . $id);
        if (!is_file($dir . '/job.json')) {
            return response()->json(['message' => 'Job not found.'], 404);
        }
        $progress = is_file($dir . '/progress.json')
            ? (json_decode((string) file_get_contents($dir . '/progress.json'), true) ?: [])
            : [];
        $step = $progress['step'] ?? 'starting';
        $status = $step === 'done' ? 'done' : ($step === 'error' ? 'error' : 'running');

        $log = '';
        if (is_file($dir . '/log.txt')) {
            $lines = file($dir . '/log.txt', FILE_IGNORE_NEW_LINES) ?: [];
            $log = implode("\n", array_slice($lines, -20));
        }

        $filePath = $status === 'done' ? ($progress['detail'] ?? '') : '';
        return response()->json([
            'id' => $id,
            'status' => $status,
            'step' => $step,
            'detail' => $progress['detail'] ?? '',
            'log' => $log,
            'video_url' => null,
            'file_path' => $filePath,
            'file_name' => $filePath !== '' ? basename($filePath) : '',
            'file_size' => $filePath !== '' && is_file($filePath) ? filesize($filePath) : 0,
        ]);
    }

    /** DELETE /api/admin/dub-jobs/{id}
     *  Clear a finished dub: delete the job's files, and if the
     *  movie still uses this job's video, take it off the movie and
     *  delete the published file too. */
    public function deleteDubJob(string $id): JsonResponse
    {
        if (!preg_match('/^[A-Za-z0-9]+$/', $id)) {
            return response()->json(['message' => 'Bad job id.'], 404);
        }
        $dir = storage_path('app/dub-jobs/' . $id);
        $jobFile = $dir . '/job.json';
        if (!is_file($jobFile)) {
            return response()->json(['message' => 'Job not found.'], 404);
        }
        $job = json_decode((string) file_get_contents($jobFile), true) ?: [];
        $relative = 'videos/dubbed-' . $id . '.mp4';
        $url = url('/storage/' . $relative);
        $detached = false;
        if (!empty($job['movie_id'])) {
            $movie = Movie::find($job['movie_id']);
            if ($movie && $movie->video_url === $url) {
                $movie->video_url = null;
                $movie->save();
                $detached = true;
            }
        }
        if ($detached) {
            $publicPath = Storage::disk('public')->path($relative);
            if (is_file($publicPath)) {
                @unlink($publicPath);
            }
        }
        \Illuminate\Support\Facades\File::deleteDirectory($dir);
        return response()->json([
            'message' => $detached
                ? 'Cleared: the video was removed from the movie and its files deleted.'
                : 'Cleared: the job files were deleted.',
        ]);
    }

    /** GET /api/admin/khmer-videos
     *  The library of finished Khmer dubs: every dub job whose video
     *  file exists, newest first, ready to preview and to attach to
     *  any movie. */
    public function khmerVideos(): JsonResponse
    {
        $items = [];
        foreach (glob(storage_path('app/dub-jobs/*'), GLOB_ONLYDIR) ?: [] as $dir) {
            $jobFile = $dir . '/job.json';
            if (!is_file($jobFile)) {
                continue;
            }
            $job = json_decode((string) file_get_contents($jobFile), true) ?: [];
            $id = $job['id'] ?? basename($dir);
            $relative = 'videos/dubbed-' . $id . '.mp4';
            $publicPath = Storage::disk('public')->path($relative);
            if (!is_file($publicPath) && is_file($dir . '/trailer_khmer.mp4')) {
                // Finished but never picked up by a poll: publish it now.
                @mkdir(dirname($publicPath), 0777, true);
                @copy($dir . '/trailer_khmer.mp4', $publicPath);
            }
            if (!is_file($publicPath)) {
                continue;
            }
            $movie = Movie::find($job['movie_id'] ?? 0);
            $items[] = [
                'job_id' => $id,
                'movie_id' => $job['movie_id'] ?? null,
                'movie_title' => $movie?->title ?? '(movie deleted)',
                'source' => $job['url'] ?? '',
                'seconds' => (int) ($job['seconds'] ?? 0),
                'video_url' => url('/storage/' . $relative),
                'size' => filesize($publicPath),
                'created_at' => date('c', filemtime($jobFile)),
                'attached_to' => ($movie && $movie->video_url === url('/storage/' . $relative))
                    ? $movie->title : null,
            ];
        }
        usort($items, fn ($a, $b) => strcmp($b['created_at'], $a['created_at']));
        return response()->json(['videos' => array_slice($items, 0, 60)]);
    }

    /** POST /api/admin/khmer-videos/attach  { job_id, movie_id }
     *  Put a finished Khmer dub from the library onto a movie. */
    public function attachKhmerVideo(Request $request): JsonResponse
    {
        $data = $request->validate([
            'job_id' => ['required', 'string'],
            'movie_id' => ['required', 'exists:movies,id'],
        ]);
        if (!preg_match('/^[A-Za-z0-9]+$/', $data['job_id'])) {
            return response()->json(['message' => 'Bad job id.'], 404);
        }
        $relative = 'videos/dubbed-' . $data['job_id'] . '.mp4';
        $publicPath = Storage::disk('public')->path($relative);
        if (!is_file($publicPath)) {
            $src = storage_path('app/dub-jobs/' . $data['job_id'] . '/trailer_khmer.mp4');
            if (is_file($src)) {
                @mkdir(dirname($publicPath), 0777, true);
                @copy($src, $publicPath);
            }
        }
        if (!is_file($publicPath)) {
            return response()->json(['message' => 'That Khmer video file was not found.'], 404);
        }
        $movie = Movie::findOrFail($data['movie_id']);
        $movie->video_url = url('/storage/' . $relative);
        $movie->save();
        return response()->json([
            'message' => 'Attached to ' . $movie->title,
            'video_url' => $movie->video_url,
        ]);
    }

    /** POST /api/admin/audio-jobs  (multipart or fields)
     *  Audio translator: an audio file (upload, or a path on this
     *  Mac) whose speech (Chinese or English) becomes a Khmer voice
     *  audio file. Runs dub.py --audio in the background;
     *  poll audioJob(), and find finished results in khmerAudios(). */
    public function startAudioJob(Request $request): JsonResponse
    {
        $data = $request->validate([
            'lang' => ['nullable', 'string', 'in:zh,en'],
            'audio_path' => ['nullable', 'string'],
            'audio' => ['nullable', 'file', 'max:6291456'],
        ]);

        $script = null;
        foreach ([
            env('DUB_TOOL_PATH'),
            base_path('../../movie-app-nextjs-laravel/tools/khmer-dub/dub.py'),
            base_path('tools/khmer-dub/dub.py'),
        ] as $candidate) {
            if ($candidate && is_file($candidate)) {
                $script = $candidate;
                break;
            }
        }
        if (!$script) {
            return response()->json(['message' => 'The dub tool (tools/khmer-dub/dub.py) was not found on this computer.'], 422);
        }
        $python = null;
        $check = 'import importlib.util,sys; sys.exit(0 if all(importlib.util.find_spec(m) for m in ["deep_translator","voxcpm","soundfile","numpy","faster_whisper"]) else 1)';
        foreach (['/opt/homebrew/bin/python3', '/opt/homebrew/bin/python3.13', '/opt/homebrew/bin/python3.12', '/usr/local/bin/python3', '/usr/bin/python3', 'python3'] as $candidate) {
            if ($candidate !== 'python3' && !is_executable($candidate)) {
                continue;
            }
            $code = 1;
            exec(escapeshellarg($candidate) . ' -c ' . escapeshellarg($check) . ' 2>/dev/null', $unused, $code);
            if ($code === 0) {
                $python = $candidate;
                break;
            }
        }
        if (!$python) {
            return response()->json(['message' => 'The audio tools are not installed yet. Open Terminal and run: /opt/homebrew/bin/python3.13 -m pip install --break-system-packages deep-translator voxcpm soundfile numpy faster-whisper - then press Start again.'], 422);
        }
        $hasFfmpeg = false;
        foreach (['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'] as $candidate) {
            if (is_executable($candidate)) {
                $hasFfmpeg = true;
                break;
            }
        }
        if (!$hasFfmpeg) {
            return response()->json(['message' => 'ffmpeg is not installed yet. Open Terminal and run: brew install ffmpeg - then press Start again.'], 422);
        }

        $id = Str::random(12);
        $dir = storage_path('app/audio-jobs/' . $id);
        @mkdir($dir, 0777, true);

        $audioFile = null;
        $title = null;
        if ($request->hasFile('audio')) {
            $ext = strtolower($request->file('audio')->getClientOriginalExtension() ?: 'mp3');
            $title = $request->file('audio')->getClientOriginalName();
            $audioFile = $dir . '/input.' . preg_replace('/[^a-z0-9]/', '', $ext);
            $request->file('audio')->move($dir, basename($audioFile));
        } elseif (!empty($data['audio_path'])) {
            if (!is_file($data['audio_path'])) {
                return response()->json(['message' => 'Audio file not found on this Mac: ' . $data['audio_path']], 422);
            }
            $audioFile = $data['audio_path'];
            $title = basename($audioFile);
        }
        if (!$audioFile) {
            return response()->json(['message' => 'Choose an audio file, or paste its path on this Mac.'], 422);
        }

        file_put_contents($dir . '/job.json', json_encode([
            'id' => $id,
            'title' => $title,
            'lang' => $data['lang'] ?? 'zh',
            'published' => false,
            'audio_url' => null,
        ]));

        $cmd = sprintf(
            'cd %s && nohup %s %s --audio %s --out %s --progress %s%s > %s 2>&1 < /dev/null &',
            escapeshellarg($dir),
            escapeshellarg($python),
            escapeshellarg($script),
            escapeshellarg($audioFile),
            escapeshellarg($dir . '/khmer.mp3'),
            escapeshellarg($dir . '/progress.json'),
            ($data['lang'] ?? 'zh') === 'en' ? ' --lang en' : '',
            escapeshellarg($dir . '/log.txt')
        );
        $proc = proc_open($cmd, [
            0 => ['file', '/dev/null', 'r'],
            1 => ['file', $dir . '/log.txt', 'a'],
            2 => ['file', $dir . '/log.txt', 'a'],
        ], $pipes);
        if (is_resource($proc)) {
            proc_close($proc);
        }

        return response()->json(['id' => $id, 'status' => 'running', 'step' => 'starting']);
    }

    /** GET /api/admin/audio-jobs/{id} - progress + audio URL when done. */
    public function audioJob(string $id): JsonResponse
    {
        if (!preg_match('/^[A-Za-z0-9]+$/', $id)) {
            return response()->json(['message' => 'Bad job id.'], 404);
        }
        $dir = storage_path('app/audio-jobs/' . $id);
        $jobFile = $dir . '/job.json';
        if (!is_file($jobFile)) {
            return response()->json(['message' => 'Job not found.'], 404);
        }
        $job = json_decode((string) file_get_contents($jobFile), true) ?: [];
        $progress = is_file($dir . '/progress.json')
            ? (json_decode((string) file_get_contents($dir . '/progress.json'), true) ?: [])
            : [];
        $step = $progress['step'] ?? 'starting';
        $status = $step === 'done' ? 'done' : ($step === 'error' ? 'error' : 'running');

        $log = '';
        if (is_file($dir . '/log.txt')) {
            $lines = file($dir . '/log.txt', FILE_IGNORE_NEW_LINES) ?: [];
            $log = implode("\n", array_slice($lines, -20));
        }

        $audioUrl = $job['audio_url'] ?? null;
        if ($status === 'done' && empty($job['published'])) {
            $file = $dir . '/khmer.mp3';
            if (is_file($file)) {
                $relative = 'audio/khmer-' . $id . '.mp3';
                $dest = Storage::disk('public')->path($relative);
                @mkdir(dirname($dest), 0777, true);
                if (@copy($file, $dest)) {
                    $audioUrl = url('/storage/' . $relative);
                    $job['published'] = true;
                    $job['audio_url'] = $audioUrl;
                    file_put_contents($jobFile, json_encode($job));
                }
            }
        }

        return response()->json([
            'id' => $id,
            'status' => $status,
            'step' => $step,
            'detail' => $progress['detail'] ?? '',
            'log' => $log,
            'video_url' => null,
            'audio_url' => $audioUrl,
        ]);
    }

    /** GET /api/admin/khmer-audios - the finished Khmer audio list. */
    public function khmerAudios(): JsonResponse
    {
        $items = [];
        foreach (glob(storage_path('app/audio-jobs/*'), GLOB_ONLYDIR) ?: [] as $dir) {
            $jobFile = $dir . '/job.json';
            if (!is_file($jobFile)) {
                continue;
            }
            $job = json_decode((string) file_get_contents($jobFile), true) ?: [];
            $id = $job['id'] ?? basename($dir);
            $relative = 'audio/khmer-' . $id . '.mp3';
            $publicPath = Storage::disk('public')->path($relative);
            if (!is_file($publicPath) && is_file($dir . '/khmer.mp3')) {
                @mkdir(dirname($publicPath), 0777, true);
                @copy($dir . '/khmer.mp3', $publicPath);
            }
            if (!is_file($publicPath)) {
                continue;
            }
            $items[] = [
                'job_id' => $id,
                'title' => $job['title'] ?? 'audio',
                'lang' => $job['lang'] ?? 'zh',
                'audio_url' => url('/storage/' . $relative),
                'size' => filesize($publicPath),
                'created_at' => date('c', filemtime($jobFile)),
            ];
        }
        usort($items, fn ($a, $b) => strcmp($b['created_at'], $a['created_at']));
        return response()->json(['audios' => array_slice($items, 0, 60)]);
    }

    /** GET /api/admin/dub-jobs/{id}
     *  Progress of a dub job. When it finishes, the trailer is attached
     *  to the movie automatically. */
    public function dubJob(string $id): JsonResponse
    {
        if (!preg_match('/^[A-Za-z0-9]+$/', $id)) {
            return response()->json(['message' => 'Bad job id.'], 404);
        }
        $dir = storage_path('app/dub-jobs/' . $id);
        $jobFile = $dir . '/job.json';
        if (!is_file($jobFile)) {
            return response()->json(['message' => 'Job not found.'], 404);
        }
        $job = json_decode((string) file_get_contents($jobFile), true) ?: [];
        $progress = is_file($dir . '/progress.json')
            ? (json_decode((string) file_get_contents($dir . '/progress.json'), true) ?: [])
            : [];
        $step = $progress['step'] ?? 'starting';
        $status = $step === 'done' ? 'done' : ($step === 'error' ? 'error' : 'running');

        $log = '';
        if (is_file($dir . '/log.txt')) {
            $lines = file($dir . '/log.txt', FILE_IGNORE_NEW_LINES) ?: [];
            $log = implode("\n", array_slice($lines, -20));
        }

        $videoUrl = null;
        if ($status === 'done' && empty($job['attached'])) {
            $file = $dir . '/trailer_khmer.mp4';
            if (is_file($file)) {
                $relative = 'videos/dubbed-' . $id . '.mp4';
                // Stream-copy, never load the whole file into memory:
                // a 1-8 hour video is gigabytes and file_get_contents
                // would exhaust PHP's memory on attach.
                $dest = Storage::disk('public')->path($relative);
                @mkdir(dirname($dest), 0777, true);
                if (!@copy($file, $dest)) {
                    Storage::disk('public')->put($relative, (string) file_get_contents($file));
                }
                $movie = Movie::find($job['movie_id'] ?? 0);
                if ($movie) {
                    $movie->video_url = url('/storage/' . $relative);
                    $movie->save();
                    $videoUrl = $movie->video_url;
                }
                $job['attached'] = true;
                file_put_contents($jobFile, json_encode($job));
            }
        } elseif ($status === 'done') {
            $movie = Movie::find($job['movie_id'] ?? 0);
            $videoUrl = $movie?->video_url;
        }

        return response()->json([
            'id' => $id,
            'status' => $status,
            'step' => $step,
            'detail' => $progress['detail'] ?? '',
            'log' => $log,
            'video_url' => $videoUrl,
        ]);
    }

    /** POST /api/admin/animation-jobs  (multipart)
     *  AI Animation maker: the admin writes a short story as lines
     *  (each line picks the saved male or female Khmer voice and a
     *  scene number) and gives one picture per scene (upload or a
     *  path on this Mac). tools/animation/animate.py speaks the lines
     *  with the saved voice profiles, then assembles a vertical
     *  1080x1920 video with a slow zoom per scene and burned-in Khmer
     *  subtitles. When movie_id is given, the finished video is
     *  attached to that movie. Poll animationJob() for progress. */
    public function startAnimationJob(Request $request): JsonResponse
    {
        $data = $request->validate([
            'title' => ['nullable', 'string', 'max:120'],
            'movie_id' => ['nullable', 'exists:movies,id'],
            'lines' => ['required', 'string'],
            'translate' => ['nullable', 'boolean'],
        ]);
        $lines = json_decode($data['lines'], true);
        if (!is_array($lines) || count($lines) < 1 || count($lines) > 12) {
            return response()->json(['message' => 'Write between 1 and 12 story lines.'], 422);
        }
        $clean = [];
        $scenesUsed = [];
        foreach ($lines as $i => $line) {
            $text = trim((string) ($line['text'] ?? ''));
            $voice = ($line['voice'] ?? 'male') === 'female' ? 'female' : 'male';
            $scene = (int) ($line['scene'] ?? 1);
            if ($text === '' || mb_strlen($text) > 300 || $scene < 1 || $scene > 6) {
                return response()->json(['message' => 'Line ' . ($i + 1) . ' needs text (up to 300 characters) and a scene from 1 to 6.'], 422);
            }
            $clean[] = ['voice' => $voice, 'text' => $text, 'scene' => $scene];
            $scenesUsed[$scene] = true;
        }

        $script = null;
        foreach ([
            env('ANIMATION_TOOL_PATH'),
            base_path('../../movie-app-nextjs-laravel/tools/animation/animate.py'),
            base_path('tools/animation/animate.py'),
        ] as $candidate) {
            if ($candidate && is_file($candidate)) {
                $script = $candidate;
                break;
            }
        }
        if (!$script) {
            return response()->json(['message' => 'The animation tool (tools/animation/animate.py) was not found on this computer.'], 422);
        }

        $python = null;
        $check = 'import importlib.util,sys; sys.exit(0 if all(importlib.util.find_spec(m) for m in ["voxcpm","soundfile","numpy"]) else 1)';
        foreach (['/opt/homebrew/bin/python3', '/opt/homebrew/bin/python3.13', '/opt/homebrew/bin/python3.12', '/usr/local/bin/python3', '/usr/bin/python3', 'python3'] as $candidate) {
            if ($candidate !== 'python3' && !is_executable($candidate)) {
                continue;
            }
            $code = 1;
            exec(escapeshellarg($candidate) . ' -c ' . escapeshellarg($check) . ' 2>/dev/null', $unused, $code);
            if ($code === 0) {
                $python = $candidate;
                break;
            }
        }
        if (!$python) {
            return response()->json(['message' => 'The voice tools are not installed yet. Open Terminal and run: pip3 install voxcpm soundfile numpy - then press Start again.'], 422);
        }
        $hasFfmpeg = false;
        foreach (['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'] as $candidate) {
            if (is_executable($candidate)) {
                $hasFfmpeg = true;
                break;
            }
        }
        if (!$hasFfmpeg) {
            exec('command -v ffmpeg 2>/dev/null', $ffmpegOut, $ffmpegCode);
            $hasFfmpeg = $ffmpegCode === 0;
        }
        if (!$hasFfmpeg) {
            return response()->json(['message' => 'ffmpeg is not installed yet. Open Terminal and run: brew install ffmpeg - then press Start again.'], 422);
        }

        $id = Str::random(12);
        $dir = storage_path('app/animation-jobs/' . $id);
        @mkdir($dir, 0777, true);

        // Pictures per scene: pose 1 (uploaded file wins, else a path
        // on this Mac, copied into the job) plus optional pose 2 and
        // pose 3 uploads. Several poses make the scene MOVE - they
        // play one after another like cartoon frames.
        foreach (array_keys($scenesUsed) as $scene) {
            $dest = null;
            if ($request->hasFile('scene' . $scene)) {
                $file = $request->file('scene' . $scene);
                $ext = strtolower($file->getClientOriginalExtension() ?: 'jpg');
                if (!in_array($ext, ['jpg', 'jpeg', 'png', 'webp'])) {
                    return response()->json(['message' => 'Scene ' . $scene . ' picture must be a JPG, PNG or WebP image.'], 422);
                }
                $file->move($dir, 'scene-' . $scene . '-1.' . $ext);
                $dest = true;
            } else {
                $path = (string) $request->input('scene_path' . $scene, '');
                if ($path !== '' && is_file($path)) {
                    $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION) ?: 'jpg');
                    if (@copy($path, $dir . '/scene-' . $scene . '-1.' . $ext)) {
                        $dest = true;
                    }
                }
            }
            if (!$dest) {
                return response()->json(['message' => 'Scene ' . $scene . ' has no picture yet - upload one or give its path on this Mac.'], 422);
            }
            foreach ([2, 3] as $pose) {
                if ($request->hasFile('scene' . $scene . 'pose' . $pose)) {
                    $file = $request->file('scene' . $scene . 'pose' . $pose);
                    $ext = strtolower($file->getClientOriginalExtension() ?: 'jpg');
                    if (!in_array($ext, ['jpg', 'jpeg', 'png', 'webp'])) {
                        return response()->json(['message' => 'Scene ' . $scene . ' pose ' . $pose . ' picture must be a JPG, PNG or WebP image.'], 422);
                    }
                    $file->move($dir, 'scene-' . $scene . '-' . $pose . '.' . $ext);
                }
            }
        }

        file_put_contents($dir . '/lines.json', json_encode(['lines' => $clean, 'translate' => !empty($data['translate'])], JSON_UNESCAPED_UNICODE));
        file_put_contents($dir . '/job.json', json_encode([
            'id' => $id,
            'title' => $data['title'] ?? '',
            'movie_id' => isset($data['movie_id']) ? (int) $data['movie_id'] : null,
            'attached' => false,
            'published' => false,
            'video_url' => null,
        ]));

        $cmd = sprintf(
            'cd %s && nohup %s %s --job %s --progress %s > %s 2>&1 < /dev/null &',
            escapeshellarg($dir),
            escapeshellarg($python),
            escapeshellarg($script),
            escapeshellarg($dir),
            escapeshellarg($dir . '/progress.json'),
            escapeshellarg($dir . '/log.txt')
        );
        $proc = proc_open($cmd, [
            0 => ['file', '/dev/null', 'r'],
            1 => ['file', $dir . '/log.txt', 'a'],
            2 => ['file', $dir . '/log.txt', 'a'],
        ], $pipes);
        if (is_resource($proc)) {
            proc_close($proc);
        }

        return response()->json(['id' => $id, 'status' => 'running', 'step' => 'starting']);
    }

    /** GET /api/admin/animation-jobs/{id}
     *  On done, publishes the video to the public disk; when the job
     *  named a movie, attaches it there too (same pattern as dubJob). */
    public function animationJob(string $id): JsonResponse
    {
        if (!preg_match('/^[A-Za-z0-9]+$/', $id)) {
            return response()->json(['message' => 'Bad job id.'], 404);
        }
        $dir = storage_path('app/animation-jobs/' . $id);
        $jobFile = $dir . '/job.json';
        if (!is_file($jobFile)) {
            return response()->json(['message' => 'Job not found.'], 404);
        }
        $job = json_decode((string) file_get_contents($jobFile), true) ?: [];
        $progress = is_file($dir . '/progress.json')
            ? (json_decode((string) file_get_contents($dir . '/progress.json'), true) ?: [])
            : [];
        $step = $progress['step'] ?? 'starting';
        $status = $step === 'done' ? 'done' : ($step === 'error' ? 'error' : 'running');

        $log = '';
        if (is_file($dir . '/log.txt')) {
            $lines = file($dir . '/log.txt', FILE_IGNORE_NEW_LINES) ?: [];
            $log = implode("\n", array_slice($lines, -20));
        }

        $videoUrl = $job['video_url'] ?? null;
        if ($status === 'done' && empty($job['published'])) {
            $file = $dir . '/animation.mp4';
            if (is_file($file)) {
                $relative = 'videos/animation-' . $id . '.mp4';
                $dest = Storage::disk('public')->path($relative);
                @mkdir(dirname($dest), 0777, true);
                if (!@copy($file, $dest)) {
                    Storage::disk('public')->put($relative, (string) file_get_contents($file));
                }
                $videoUrl = url('/storage/' . $relative);
                $job['video_url'] = $videoUrl;
                $job['published'] = true;
                if (!empty($job['movie_id']) && empty($job['attached'])) {
                    $movie = Movie::find($job['movie_id']);
                    if ($movie) {
                        $movie->video_url = $videoUrl;
                        $movie->save();
                        $job['attached'] = true;
                    }
                }
                file_put_contents($jobFile, json_encode($job));
            }
        }

        return response()->json([
            'id' => $id,
            'status' => $status,
            'step' => $step,
            'detail' => $progress['detail'] ?? '',
            'log' => $log,
            'video_url' => $videoUrl,
        ]);
    }

    /** POST /api/admin/join-jobs  (multipart)
     *  Video Joiner: put several clips together into ONE full video.
     *  Clips arrive as uploads (videos[]) and/or as paths on this Mac
     *  (paths, one per line), in order. tools/video-join/join.py
     *  normalizes them onto the first clip's size and concatenates
     *  them (clips without sound get a silent track). Poll joinJob()
     *  for progress; the finished full video is published to the
     *  public disk for preview and download. */
    public function startJoinJob(Request $request): JsonResponse
    {
        $request->validate([
            'videos' => ['nullable', 'array', 'max:10'],
            'videos.*' => ['file', 'max:6291456'],
            'paths' => ['nullable', 'string'],
        ]);

        $script = null;
        foreach ([
            env('JOIN_TOOL_PATH'),
            base_path('../../movie-app-nextjs-laravel/tools/video-join/join.py'),
            base_path('tools/video-join/join.py'),
        ] as $candidate) {
            if ($candidate && is_file($candidate)) {
                $script = $candidate;
                break;
            }
        }
        if (!$script) {
            return response()->json(['message' => 'The join tool (tools/video-join/join.py) was not found on this computer.'], 422);
        }
        $hasFfmpeg = false;
        foreach (['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'] as $candidate) {
            if (is_executable($candidate)) {
                $hasFfmpeg = true;
                break;
            }
        }
        if (!$hasFfmpeg) {
            exec('command -v ffmpeg 2>/dev/null', $ffmpegOut, $ffmpegCode);
            $hasFfmpeg = $ffmpegCode === 0;
        }
        if (!$hasFfmpeg) {
            return response()->json(['message' => 'ffmpeg is not installed yet. Open Terminal and run: brew install ffmpeg - then press Start again.'], 422);
        }

        $id = Str::random(12);
        $dir = storage_path('app/join-jobs/' . $id);
        @mkdir($dir, 0777, true);

        $files = [];
        $n = 0;
        foreach ($request->file('videos') ?: [] as $file) {
            $n++;
            $ext = strtolower($file->getClientOriginalExtension() ?: 'mp4');
            $file->move($dir, 'input-' . $n . '.' . $ext);
            $files[] = $dir . '/input-' . $n . '.' . $ext;
        }
        foreach (preg_split('/\r\n|\r|\n/', (string) $request->input('paths', '')) as $path) {
            $path = trim($path);
            if ($path === '') {
                continue;
            }
            if (!is_file($path)) {
                return response()->json(['message' => 'Video not found on this Mac: ' . $path], 422);
            }
            $files[] = $path;
        }
        if (count($files) < 2) {
            return response()->json(['message' => 'Pick at least two videos to join into one.'], 422);
        }

        file_put_contents($dir . '/inputs.json', json_encode(['files' => $files]));
        file_put_contents($dir . '/job.json', json_encode([
            'id' => $id,
            'published' => false,
            'video_url' => null,
        ]));

        $python = is_executable('/usr/bin/python3') ? '/usr/bin/python3' : 'python3';
        $cmd = sprintf(
            'cd %s && nohup %s %s --job %s --progress %s > %s 2>&1 < /dev/null &',
            escapeshellarg($dir),
            escapeshellarg($python),
            escapeshellarg($script),
            escapeshellarg($dir),
            escapeshellarg($dir . '/progress.json'),
            escapeshellarg($dir . '/log.txt')
        );
        $proc = proc_open($cmd, [
            0 => ['file', '/dev/null', 'r'],
            1 => ['file', $dir . '/log.txt', 'a'],
            2 => ['file', $dir . '/log.txt', 'a'],
        ], $pipes);
        if (is_resource($proc)) {
            proc_close($proc);
        }

        return response()->json(['id' => $id, 'status' => 'running', 'step' => 'starting']);
    }

    /** GET /api/admin/voice-profiles
     *  The saved Khmer voice profiles (~/.khmer-dub-voices/male.wav
     *  and female.wav) that the dub and animation tools clone. Copies
     *  them to the public disk (refreshed when the source is newer)
     *  so the admin can listen to each voice before picking it. */
    public function voiceProfiles(): JsonResponse
    {
        $home = getenv('HOME') ?: '';
        $out = [];
        foreach (['male', 'female'] as $gender) {
            $src = $home . '/.khmer-dub-voices/' . $gender . '.wav';
            $url = null;
            if ($home && is_file($src)) {
                $relative = 'audio/profiles/' . $gender . '.wav';
                $dest = Storage::disk('public')->path($relative);
                @mkdir(dirname($dest), 0777, true);
                if (!is_file($dest) || filemtime($src) > filemtime($dest)) {
                    @copy($src, $dest);
                }
                if (is_file($dest)) {
                    $url = url('/storage/' . $relative);
                }
            }
            $out[] = ['gender' => $gender, 'url' => $url];
        }
        return response()->json($out);
    }

    /** GET /api/admin/join-jobs/{id} - publishes the joined video on done. */
    public function joinJob(string $id): JsonResponse
    {
        if (!preg_match('/^[A-Za-z0-9]+$/', $id)) {
            return response()->json(['message' => 'Bad job id.'], 404);
        }
        $dir = storage_path('app/join-jobs/' . $id);
        $jobFile = $dir . '/job.json';
        if (!is_file($jobFile)) {
            return response()->json(['message' => 'Job not found.'], 404);
        }
        $job = json_decode((string) file_get_contents($jobFile), true) ?: [];
        $progress = is_file($dir . '/progress.json')
            ? (json_decode((string) file_get_contents($dir . '/progress.json'), true) ?: [])
            : [];
        $step = $progress['step'] ?? 'starting';
        $status = $step === 'done' ? 'done' : ($step === 'error' ? 'error' : 'running');

        $log = '';
        if (is_file($dir . '/log.txt')) {
            $lines = file($dir . '/log.txt', FILE_IGNORE_NEW_LINES) ?: [];
            $log = implode("\n", array_slice($lines, -20));
        }

        $videoUrl = $job['video_url'] ?? null;
        if ($status === 'done' && empty($job['published'])) {
            $file = $dir . '/joined.mp4';
            if (is_file($file)) {
                $relative = 'videos/joined-' . $id . '.mp4';
                $dest = Storage::disk('public')->path($relative);
                @mkdir(dirname($dest), 0777, true);
                if (!@copy($file, $dest)) {
                    Storage::disk('public')->put($relative, (string) file_get_contents($file));
                }
                $videoUrl = url('/storage/' . $relative);
                $job['video_url'] = $videoUrl;
                $job['published'] = true;
                file_put_contents($jobFile, json_encode($job));
            }
        }

        return response()->json([
            'id' => $id,
            'status' => $status,
            'step' => $step,
            'detail' => $progress['detail'] ?? '',
            'log' => $log,
            'video_url' => $videoUrl,
        ]);
    }
}
