<?php

namespace Database\Seeders;

use App\Models\Plan;
use Illuminate\Database\Seeder;

class PlanSeeder extends Seeder
{
    public function run(): void
    {
        Plan::insert([
            ['name' => 'Basic', 'price' => 0, 'quality' => 'Good (720p)', 'screens' => 1, 'created_at' => now(), 'updated_at' => now()],
            ['name' => 'Standard', 'price' => 7.99, 'quality' => 'Great (1080p)', 'screens' => 2, 'created_at' => now(), 'updated_at' => now()],
            ['name' => 'Premium', 'price' => 12.99, 'quality' => 'Best (4K + HDR)', 'screens' => 4, 'created_at' => now(), 'updated_at' => now()],
        ]);
    }
}
