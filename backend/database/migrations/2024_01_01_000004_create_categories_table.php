<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('categories', function (Blueprint $table) {
            $table->id();
            $table->string('name')->unique();
            $table->timestamps();
        });

        // Start the list with the genres already used by movies.
        if (Schema::hasTable('movies')) {
            $now = now();
            foreach (DB::table('movies')->distinct()->pluck('genre') as $genre) {
                DB::table('categories')->insertOrIgnore([
                    'name' => $genre,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('categories');
    }
};
