<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Plan extends Model
{
    protected $fillable = ['name', 'price', 'quality', 'screens'];
    protected $casts = ['price' => 'float', 'screens' => 'integer'];

    public function subscriptions()
    {
        return $this->hasMany(Subscription::class);
    }
}
