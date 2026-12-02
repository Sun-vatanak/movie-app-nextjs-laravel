<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    /**
     * POST /api/register/send-code { email }
     * Step 1 of registration: email a 6-digit verification code.
     * The code is stored hashed and expires after 10 minutes.
     */
    public function sendRegisterCode(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'unique:users,email'],
        ]);

        $code = (string) random_int(100000, 999999);

        DB::table('email_verification_codes')->where('email', $data['email'])->delete();
        DB::table('email_verification_codes')->insert([
            'email' => $data['email'],
            'code_hash' => Hash::make($code),
            'expires_at' => now()->addMinutes(10),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Mail::raw(
            "Your Movieflix verification code is: {$code}\nIt expires in 10 minutes.",
            fn ($message) => $message->to($data['email'])->subject('Your Movieflix verification code')
        );

        $response = ['message' => 'Verification code sent to your email.'];
        // Local testing only: with MAIL_MAILER=log no real email leaves the
        // machine, so the code is returned to the browser in local env.
        // This NEVER happens in production.
        if (app()->environment('local')) {
            $response['debug_code'] = $code;
        }

        return response()->json($response);
    }

    /**
     * POST /api/register { name, email, password, password_confirmation, code }
     * Step 2: the code must match the one emailed in step 1.
     */
    public function register(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
            'code' => ['required', 'digits:6'],
        ]);

        $record = DB::table('email_verification_codes')
            ->where('email', $data['email'])
            ->latest('id')
            ->first();

        if (! $record || now()->greaterThan($record->expires_at)
            || ! Hash::check($data['code'], $record->code_hash)) {
            throw ValidationException::withMessages([
                'code' => ['The verification code is wrong or expired. Request a new one.'],
            ]);
        }

        DB::table('email_verification_codes')->where('email', $data['email'])->delete();

        $user = User::create([
            'name' => $data['name'],
            'email' => $data['email'],
            'password' => $data['password'],
            'role' => 'user',
        ]);

        return response()->json([
            'user' => $user,
            'token' => $user->createToken('web')->plainTextToken,
        ], 201);
    }

    /** POST /api/login */
    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        $user = User::where('email', $data['email'])->first();

        if (! $user || ! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages([
                'email' => ['The provided credentials are incorrect.'],
            ]);
        }

        return response()->json([
            'user' => $user,
            'token' => $user->createToken('web')->plainTextToken,
        ]);
    }

    /** POST /api/logout (auth) */
    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()->delete();
        return response()->json(['message' => 'Logged out']);
    }

    /** GET /api/me (auth) - profile + active subscription */
    public function me(Request $request): JsonResponse
    {
        $user = $request->user()->load('activeSubscription.plan');
        return response()->json($user);
    }

    /** PUT /api/me (auth) - update name / email */
    public function updateProfile(Request $request): JsonResponse
    {
        $user = $request->user();

        $data = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', Rule::unique('users', 'email')->ignore($user->id)],
        ]);

        $user->update($data);

        return response()->json($user->load('activeSubscription.plan'));
    }

    /** POST /api/me/avatar (auth) - upload a profile photo (image, max 5 MB).
     *  The file is stored under public/avatars so it is web-accessible
     *  without needing `php artisan storage:link`. */
    public function uploadAvatar(Request $request): JsonResponse
    {
        $request->validate([
            'avatar' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120'],
        ]);

        $user = $request->user();
        $dir = public_path('avatars');
        if (! is_dir($dir)) {
            mkdir($dir, 0755, true);
        }

        if ($user->avatar) {
            $old = public_path($user->avatar);
            if (is_file($old)) {
                @unlink($old);
            }
        }

        $file = $request->file('avatar');
        $name = 'user-' . $user->id . '-' . time() . '.' . $file->getClientOriginalExtension();
        $file->move($dir, $name);
        $user->update(['avatar' => 'avatars/' . $name]);

        return response()->json($user->load('activeSubscription.plan'));
    }

    /** POST /api/me/password (auth) { current_password, password, password_confirmation } */
    public function changePassword(Request $request): JsonResponse
    {
        $data = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $user = $request->user();

        if (! Hash::check($data['current_password'], $user->password)) {
            throw ValidationException::withMessages([
                'current_password' => ['Your current password is wrong.'],
            ]);
        }

        $user->update(['password' => $data['password']]);

        // Sign out every other device/session; this one stays logged in.
        $currentId = $user->currentAccessToken()->id;
        $user->tokens()->where('id', '!=', $currentId)->delete();

        return response()->json(['message' => 'Password changed. Other devices were signed out.']);
    }
}
