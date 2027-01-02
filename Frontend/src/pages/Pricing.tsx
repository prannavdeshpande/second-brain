import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Loader2 } from "lucide-react";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { billingApi } from "@/lib/api";
import type { BillingPeriod, PlanId } from "@/types/api";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface PlanDef {
  id: PlanId;
  name: string;
  price: Record<BillingPeriod, number>;
  description: string;
  features: string[];
  popular?: boolean;
}

// Every feature is in every plan. What differs is `LIMITS` in Backend/services/plans.js.
const PLANS: PlanDef[] = [
  {
    id: "free",
    name: "Free",
    price: { monthly: 0, yearly: 0 },
    description: "To find out whether it helps you.",
    features: ["50 items", "Summaries, questions and highlights", "Notebooks you can share", "Files up to 50 MB each"],
  },
  {
    id: "premium",
    name: "Premium",
    price: { monthly: 29, yearly: 290 },
    description: "When your library keeps growing.",
    features: ["As many items as you like", "Everything in Free"],
    popular: true,
  },
  {
    id: "pro",
    name: "Pro",
    price: { monthly: 99, yearly: 990 },
    description: "When your work depends on it.",
    features: ["Everything in Premium", "Priority support"],
  },
];

const Pricing: React.FC = () => {
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuth();
  const [period, setPeriod] = useState<BillingPeriod>("monthly");
  const [busyPlan, setBusyPlan] = useState<PlanId | null>(null);

  const currentPlan = isAuthenticated ? user?.plan || "free" : null;
  const isPaid = Boolean(currentPlan && currentPlan !== "free");

  const handleSelectPlan = async (plan: PlanDef) => {
    if (!isAuthenticated) {
      navigate(plan.id === "free" ? "/signup" : "/login");
      return;
    }

    if (plan.id === "free") {
      navigate("/dashboard");
      return;
    }

    if (isPaid) {
      setBusyPlan(plan.id);
      try {
        const res = await billingApi.customerPortal(`${window.location.origin}/settings?tab=billing`);
        window.location.href = res.url;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not open billing portal.");
      } finally {
        setBusyPlan(null);
      }
      return;
    }

    setBusyPlan(plan.id);
    try {
      const res = await billingApi.createCheckoutSession({
        plan: plan.id,
        period,
        successUrl: `${window.location.origin}/settings?tab=billing&checkout=success`,
        cancelUrl: `${window.location.origin}/pricing`,
      });
      window.location.href = res.url;
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Billing is not currently configured on the server.",
      );
    } finally {
      setBusyPlan(null);
    }
  };

  const label = (plan: PlanDef) => {
    if (currentPlan === plan.id) return isPaid ? "Manage your plan" : "Your plan";
    if (!isAuthenticated) return plan.id === "free" ? "Start free" : `Choose ${plan.name}`;
    if (isPaid) return "Change your plan";
    return `Change to ${plan.name}`;
  };

  return (
    <div className="min-h-screen">
      <PublicHeader />
      <main className="mx-auto w-full max-w-6xl space-y-10 px-5 pb-24 pt-14 sm:px-8 sm:pt-20">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="space-y-3">
            <h1 className="text-3xl sm:text-[2.75rem] sm:leading-[1.15]">Pay when you run out of room.</h1>
            <p className="max-w-[54ch] text-lg text-muted-foreground">Every plan has every feature. Free holds 50 items.</p>
          </div>
          <div role="group" aria-label="Pay per" className="flex rounded border border-border p-1">
            {(["monthly", "yearly"] as const).map((each) => (
              <button
                key={each}
                type="button"
                aria-pressed={period === each}
                onClick={() => setPeriod(each)}
                className={cn(
                  "h-9 rounded px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  period === each ? "bg-hover font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {each === "monthly" ? "Monthly" : "Yearly, 2 months free"}
              </button>
            ))}
          </div>
        </div>

        <div className="grid divide-y divide-border rounded-xl border border-border bg-card md:grid-cols-3 md:divide-x md:divide-y-0">
          {PLANS.map((plan) => (
            <section key={plan.id} aria-label={plan.name} className="flex flex-col gap-6 p-6 sm:p-8">
              <div className="space-y-1">
                <h2 className="text-2xl">{plan.name}</h2>
                <p className="text-muted-foreground">{plan.description}</p>
              </div>
              <p>
                <span className="font-headline text-[2.75rem] font-semibold leading-none tabular-nums">${plan.price[period]}</span>
                {plan.price[period] > 0 && <span className="ml-2 text-muted-foreground">a {period === "monthly" ? "month" : "year"}</span>}
              </p>
              <ul className="flex-1 space-y-2.5">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex gap-2.5"><Check aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-subtle-foreground" /> {feature}</li>
                ))}
              </ul>
              <Button
                variant={plan.popular && !isPaid ? "default" : "outline"}
                className="w-full"
                disabled={busyPlan !== null || (currentPlan === plan.id && !isPaid)}
                onClick={() => void handleSelectPlan(plan)}
              >
                {busyPlan === plan.id && <Loader2 className="h-4 w-4 animate-spin" />}
                {label(plan)}
              </Button>
            </section>
          ))}
        </div>
        <p className="text-muted-foreground">Payments go through Stripe. You can change or cancel your plan in Settings.</p>
      </main>
      <PublicFooter />
    </div>
  );
};

export default Pricing;
