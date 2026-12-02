<?php

namespace App\Services;

use App\Models\Payment;
use App\Models\Plan;
use App\Models\User;

/**
 * Payment handling.
 *
 * Default mode is "mock": no real card is charged, the payment is marked
 * paid so you can test the full subscription flow. To take real payments,
 * set PAYMENT_PROVIDER=stripe and STRIPE_SECRET in .env, install
 * stripe/stripe-php, and create a real Checkout Session in the stripe
 * branch below - never trust a "paid" result sent by the browser.
 */
class PaymentService
{
    public function charge(User $user, Plan $plan): Payment
    {
        $provider = env('PAYMENT_PROVIDER', 'mock');

        $payment = Payment::create([
            'user_id' => $user->id,
            'amount' => $plan->price,
            'currency' => 'USD',
            'status' => 'pending',
            'provider' => $provider,
        ]);

        if ($provider === 'stripe') {
            // TODO (real payments): create a Stripe Checkout Session with
            // STRIPE_SECRET, store its id in provider_payment_id, redirect
            // the user to Stripe, and only mark this payment "paid" from
            // Stripe's webhook (checkout.session.completed).
            // Until that is wired, fall through to mock behaviour in local.
            if (app()->environment('production')) {
                return $payment; // stays pending until the webhook confirms
            }
        }

        // Mock / free plan: succeed immediately (test mode only).
        $payment->update([
            'status' => 'paid',
            'provider_payment_id' => 'mock_' . uniqid(),
        ]);

        return $payment;
    }
}
