<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Movie extends Model
{
    use HasFactory;

    protected $fillable = [
        'title',
        'genre',
        'year',
        'rating',
        'runtime',
        'description',
        'poster_url',
        'video_url',
        'director',
    ];

    protected $casts = [
        'rating' => 'float',
        'year' => 'integer',
        'runtime' => 'integer',
    ];
}
