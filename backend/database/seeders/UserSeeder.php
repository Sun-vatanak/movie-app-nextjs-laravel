<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class UserSeeder extends Seeder
{
    public function run(): void
    {
        // DEMO accounts for local testing only - change these passwords
        // before any real deployment.
        User::create([
            'name' => 'Admin',
            'email' => 'admin@movieflix.test',
            'password' => Hash::make('password'),
            'role' => 'admin',
        ]);

        User::create([
            'name' => 'Demo User',
            'email' => 'user@movieflix.test',
            'password' => Hash::make('password'),
            'role' => 'user',
        ]);
    }
}
