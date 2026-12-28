import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, Check, ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Logo } from "@/components/common/Logo";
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

const PLANS: PlanDef[] = [
  {
    id: "free",
    name: "Free",
    price: { monthly: 0, yearly: 0 },
    description: "Explore Second Brain and organize your first knowledge base.",
    features: [
      "Up to 50 indexed items",
      "File & URL ingestion (up to 50 MB)",
      "Folders, tags & favorites",
      "AI semantic search with citations",
    ],
  },
  {
    id: "premium",
    name: "Premium",
    price: { monthly: 29, yearly: 290 },
    description: "For researchers, builders, and daily knowledge workers.",
    features: [
      "Unlimited indexed items",
      "Multi-format extraction (PDF, audio, video)",
      "Full sharing & public collections",
      "Interactive knowledge graph",
      "JSON data export",
    ],
    popular: true,
  },
  {
    id: "pro",
    name: "Pro",
    price: { monthly: 99, yearly: 990 },
    description: "For power users demanding maximum scale and priority.",
    features: [
      "Everything in Premium",
      "Unlimited indexed items",
      "Stripe customer portal & invoices",
      "Session & security controls",
      "Priority support",
    ],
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

  return (
    <div className="min-h-screen bg-background bg-gradient-mesh text-foreground">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/65 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="shrink-0">
            <Logo />
          </Link>
          <Link to={isAuthenticated ? "/dashboard" : "/"}>
            <Button variant="ghost" size="sm">
              <ArrowLeft className="h-4 w-4" />
              {isAuthenticated ? "Back to Dashboard" : "Back to Home"}
            </Button>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="mb-12 text-center">
          <p className="mb-3 inline-flex rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
            Simple, transparent pricing
          </p>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">
            Scale your <span className="text-gradient">Second Brain</span>
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground sm:text-base">
            Start free with up to 50 indexed items. Upgrade or manage your subscription anytime via Stripe.
          </p>

          {/* Billing Period Toggle */}
          <div className="mt-8 inline-flex items-center gap-1 rounded-full border border-border bg-secondary/60 p-1">
            <button
              type="button"
              onClick={() => setPeriod("monthly")}
              className={cn(
                "rounded-full px-5 py-2 text-xs font-medium transition-all sm:text-sm",
                period === "monthly"
                  ? "bg-gradient-primary text-white shadow-soft"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setPeriod("yearly")}
              className={cn(
                "flex items-center gap-2 rounded-full px-5 py-2 text-xs font-medium transition-all sm:text-sm",
                period === "yearly"
                  ? "bg-gradient-primary text-white shadow-soft"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Yearly
              <Badge variant="secondary" className="bg-emerald-500/15 text-[10px] text-emerald-300 border-emerald-500/30">
                Save 17%
              </Badge>
            </button>
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {PLANS.map((plan, idx) => {
            const isCurrent = currentPlan === plan.id;
            return (
              <motion.div
                key={plan.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: idx * 0.06 }}
              >
                <Card
                  className={cn(
                    "relative flex h-full flex-col border-border/80 bg-card/85 shadow-medium transition-all hover:border-primary/45",
                    plan.popular && "border-primary/60 shadow-glow",
                  )}
                >
                  {plan.popular && (
                    <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                      <Badge className="bg-gradient-primary px-3 py-0.5 text-white shadow-soft">
                        Most Popular
                      </Badge>
                    </div>
                  )}

                  <CardHeader className="pb-6 text-center">
                    <CardTitle className="text-xl">{plan.name}</CardTitle>
                    <CardDescription className="min-h-[40px] text-xs leading-relaxed">
                      {plan.description}
                    </CardDescription>
                    <div className="pt-4">
                      <span className="text-4xl font-extrabold tracking-tight sm:text-5xl">
                        ${plan.price[period]}
                      </span>
                      <span className="ml-1 text-sm text-muted-foreground">
                        /{period === "monthly" ? "mo" : "yr"}
                      </span>
                    </div>
                    {period === "yearly" && plan.price.yearly > 0 && (
                      <p className="mt-1 text-[11px] text-emerald-400">
                        2 months free compared to monthly billing
                      </p>
                    )}
                  </CardHeader>

                  <CardContent className="flex flex-1 flex-col justify-between gap-6">
                    <ul className="space-y-3">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2.5 text-sm text-foreground/90">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>

                    <Button
                      variant={plan.popular && !isCurrent ? "hero" : "outline"}
                      className="w-full"
                      disabled={busyPlan === plan.id || (isCurrent && !isPaid)}
                      onClick={() => handleSelectPlan(plan)}
                    >
                      {busyPlan === plan.id && <Loader2 className="h-4 w-4 animate-spin" />}
                      {isCurrent
                        ? isPaid
                          ? (
                            <>
                              Manage Plan <ExternalLink className="h-3.5 w-3.5" />
                            </>
                          )
                          : "Current Plan"
                        : !isAuthenticated
                          ? plan.id === "free"
                            ? "Get Started Free"
                            : `Choose ${plan.name}`
                          : isPaid
                            ? "Manage in Stripe"
                            : plan.id === "free"
                              ? "Included"
                              : `Upgrade to ${plan.name}`}
                    </Button>
                  </CardContent>
                </Card>
              </motion.div>
            );
          })}
        </div>

        <p className="mt-10 text-center text-xs text-muted-foreground">
          Payments are handled securely by Stripe Checkout. Actual availability depends on configured Stripe price IDs on the server.
        </p>
      </main>
    </div>
  );
};

export default Pricing;
