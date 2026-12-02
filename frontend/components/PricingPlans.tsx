"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { fetchPlans, getToken, subscribe } from "@/lib/auth";

interface Plan {
  id: number;
  name: string;
  price: number;
  quality: string;
  screens: number;
}

const fallbackPlans: Plan[] = [
  { id: 1, name: "Basic", price: 0, quality: "Good (720p)", screens: 1 },
  { id: 2, name: "Standard", price: 7.99, quality: "Great (1080p)", screens: 2 },
  { id: 3, name: "Premium", price: 12.99, quality: "Best (4K + HDR)", screens: 4 },
];

export default function PricingPlans() {
  const router = useRouter();
  const [plans, setPlans] = useState<Plan[]>(fallbackPlans);
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

  useEffect(() => {
    fetchPlans().then(setPlans).catch(() => setPlans(fallbackPlans));
  }, []);

  async function choose(plan: Plan) {
    if (!getToken()) {
      router.push("/login");
      return;
    }
    setBusyId(plan.id);
    setMessage("");
    try {
      const data = await subscribe(plan.id);
      setMessage(data.message || `You are now on the ${plan.name} plan.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Subscription failed.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="page">
      <h1>Choose your plan</h1>
      <p className="meta">Payments run in test mode — no real card is charged yet.</p>
      <section className="plans">
        {plans.map((plan) => (
          <article key={plan.id} className={plan.name === "Premium" ? "plan plan-featured" : "plan"}>
            <h2>{plan.name}</h2>
            <p className="price">${Number(plan.price).toFixed(2)}<span>/month</span></p>
            <ul>
              <li>{plan.quality}</li>
              <li>Watch on {plan.screens} screen{plan.screens > 1 ? "s" : ""}</li>
              <li>Cancel anytime</li>
            </ul>
            <button className="primary-btn" disabled={busyId === plan.id} onClick={() => choose(plan)}>
              {busyId === plan.id ? "Please wait…" : plan.price === 0 ? "Start free" : "Subscribe"}
            </button>
          </article>
        ))}
      </section>
      {message && <p className="success" role="status">{message}</p>}
    </main>
  );
}
