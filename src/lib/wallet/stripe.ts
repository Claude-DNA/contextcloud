import Stripe from "stripe";
import { plans, packs, type Plan } from "./catalog";
import { record, WalletError, type Account } from "./store";
import type { PoolClient } from "pg";

export function enabled() {
  const key = process.env.CT_STRIPE_KEY || "";
  return (
    !!process.env.CT_WEBHOOK_SECRET &&
    ((key.startsWith("sk_test_") && process.env.VERCEL_ENV !== "production") ||
      (key.startsWith("sk_live_") &&
        process.env.CT_LIVE_PAYMENTS === "enabled" &&
        process.env.VERCEL_ENV === "production"))
  );
}
export function stripe() {
  if (!enabled()) throw new WalletError("Payments are unavailable.");
  return new Stripe(process.env.CT_STRIPE_KEY!, {
    timeout: 8000,
    maxNetworkRetries: 1,
  });
}
export function offer(code: string) {
  if (Object.hasOwn(packs, code))
    return {
      dollars: Number(code),
      credits: packs[Number(code) as keyof typeof packs],
      plan: null,
    };
  if (!Object.hasOwn(plans, code) || code === "free")
    throw new WalletError("Invalid offer.");
  const plan = code as Plan;
  return { dollars: plans[plan][0], credits: plans[plan][1], plan };
}
export function payment(
  ref: string,
  code: string,
  cents: number,
  customer: string,
  renewal?: { id: string; end: number },
) {
  const o = offer(code);
  return async (a: Account, db: Pick<PoolClient, "query">) => {
    if (
      !customer ||
      a.customer !== customer ||
      cents !== 100 * o.dollars ||
      !!o.plan !== !!renewal
    )
      throw new WalletError("Payment mismatch.");
    if (renewal && o.plan) {
      const until = new Date(renewal.end * 1000);
      if (
        !Number.isFinite(until.getTime()) ||
        until <= new Date() ||
        (a.paid_until && a.paid_until >= until)
      )
        return;
      if (a.subscription && a.subscription !== renewal.id)
        throw new WalletError("Subscription mismatch.");
      if (
        !(await record(
          db,
          a.uid,
          ref,
          o.plan + " renewal",
          o.credits - a.included,
        ))
      )
        return;
      a.subscription = renewal.id;
      a.plan = o.plan;
      a.paid_until = until;
      a.included = o.credits;
      a.period = ref;
    } else if (await record(db, a.uid, ref, "Top-up", o.credits))
      a.extra += o.credits;
  };
}
