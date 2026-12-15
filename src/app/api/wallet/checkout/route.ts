import { owner, failure } from "@/lib/wallet/session";
import { stripe, offer } from "@/lib/wallet/stripe";
import { wallet, WalletError } from "@/lib/wallet/store";
export async function POST(req: Request) {
  try {
    const uid = await owner(req);
    const { code } = await req.json();
    if (typeof code !== "string") throw new WalletError("Invalid offer.");
    const client = stripe();
    const url = new URL("/wallet", req.url).href;
    const result = await wallet(uid, async (a) => {
      if (a.frozen) throw new WalletError("Billing paused.");
      if (code === "portal" && a.customer)
        return client.billingPortal.sessions.create({
          customer: a.customer,
          return_url: url,
        });
      const o = offer(code);
      if (o.plan && a.subscription)
        throw new WalletError(
          "Manage your subscription in the billing portal.",
        );
      a.customer ??= (
        await client.customers.create(
          { metadata: { uid } },
          { idempotencyKey: "ct-user-" + uid },
        )
      ).id;
      if (o.plan) {
        const existing = await client.subscriptions.list({
          customer: a.customer,
          limit: 1,
        });
        if (existing.data.length)
          throw new WalletError(
            "A subscription already exists. Refresh or open the billing portal.",
          );
        const open = await client.checkout.sessions.list({
          customer: a.customer,
          status: "open",
          limit: 100,
        });
        const pending = open.data.find(
          (s) =>
            s.mode === "subscription" && s.metadata?.app === "context-wallet",
        );
        if (pending) {
          if (pending.metadata?.code === code) return { url: pending.url };
          await client.checkout.sessions.expire(pending.id);
        }
      }
      const metadata = { uid, code, app: "context-wallet" };
      const session = await client.checkout.sessions.create(
        {
          customer: a.customer,
          mode: o.plan ? "subscription" : "payment",
          success_url: url + "?paid=1",
          cancel_url: url,
          metadata,
          ...(o.plan
            ? { subscription_data: { metadata } }
            : { payment_intent_data: { metadata } }),
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: "usd",
                unit_amount: o.dollars * 100,
                product_data: {
                  name: o.plan
                    ? "Context " + o.plan + " monthly credits"
                    : o.credits + " Context Tokens",
                },
                ...(o.plan
                  ? { recurring: { interval: "month" as const } }
                  : {}),
              },
            },
          ],
        },
        {
          idempotencyKey:
            "ct-" + uid + "-" + code + "-" + Math.floor(Date.now() / 60000),
        },
      );
      return { url: session.url };
    });
    return Response.json({ url: result.url });
  } catch (e) {
    return failure(e);
  }
}
