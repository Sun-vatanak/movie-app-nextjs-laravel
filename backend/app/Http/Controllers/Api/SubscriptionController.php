<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Plan;
use App\Models\Subscription;
use App\Services\PaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SubscriptionController extends Controller
{
    /** POST /api/subscribe (auth) { plan_id } */
    public function store(Request $request, PaymentService $payments): JsonResponse
    {
        $data = $request->validate(['plan_id' => ['required', 'exists:plans,id']]);
        $user = $request->user();
        $plan = Plan::findOrFail($data['plan_id']);

        // One active subscription at a time.
        $user->subscriptions()->where('status', 'active')->update(['status' => 'cancelled']);

        $subscription = Subscription::create([
            'user_id' => $user->id,
            'plan_id' => $plan->id,
            'status' => 'active',
            'starts_at' => now(),
            'ends_at' => now()->addMonth(),
        ]);

        $payment = $payments->charge($user, $plan);
        $payment->update(['subscription_id' => $subscription->id]);

        return response()->json([
            'subscription' => $subscription->load('plan'),
            'payment' => $payment,
            'message' => $payment->status === 'paid'
                ? 'Subscription active (test payment).'
                : 'Payment pending confirmation.',
        ], 201);
    }

    /** POST /api/subscription/cancel (auth) */
    public function cancel(Request $request): JsonResponse
    {
        $request->user()->subscriptions()
            ->where('status', 'active')
            ->update(['status' => 'cancelled']);

        return response()->json(['message' => 'Subscription cancelled']);
    }
}
