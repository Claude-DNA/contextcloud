import { stripe, payment } from "@/lib/wallet/stripe";
import { wallet } from "@/lib/wallet/store";
import { query } from "@/lib/db";

export async function POST(req: Request) {
  const client = stripe();
  let event;
  try {
    event = client.webhooks.constructEvent(
      await req.text(),
      req.headers.get("stripe-signature") || "",
      process.env.CT_WEBHOOK_SECRET!,
    );
    if (event.livemode !== process.env.CT_STRIPE_KEY!.startsWith("sk_live_"))
      throw Error();
  } catch {
    return new Response("Bad signature", { status: 400 });
  }
  switch (event.type) {
    case "payment_intent.succeeded": {
      const p = event.data.object,
        m = p.metadata;
      if (
        m.app === "context-wallet" &&
        p.currency === "usd" &&
        typeof p.customer === "string"
      )
        await wallet(
          m.uid,
          payment(p.id, m.code, p.amount_received, p.customer),
        );
      break;
    }
    case "invoice.paid": {
      const i = event.data.object;
      const id = i.parent?.subscription_details?.subscription;
      if (
        typeof id !== "string" ||
        typeof i.customer !== "string" ||
        i.currency !== "usd" ||
        !i.id
      )
        break;
      const sub = await client.subscriptions.retrieve(id);
      const m = sub.metadata;
      if (
        m.app !== "context-wallet" ||
        sub.status !== "active" ||
        sub.customer !== i.customer ||
        i.lines.data.length !== 1
      )
        break;
      const line = i.lines.data[0];
      await wallet(
        m.uid,
        payment(i.id, m.code, i.amount_paid, i.customer, {
          id,
          end: line.period.end,
        }),
      );
      break;
    }
    case "customer.subscription.deleted": {
      const s = event.data.object;
      await query(
        "UPDATE ct_wallet SET subscription=NULL WHERE subscription=$1",
        [s.id],
      );
      break;
    }
    case "charge.refunded":
    case "charge.dispute.created": {
      const charge =
        event.type === "charge.refunded"
          ? event.data.object
          : await client.charges.retrieve(String(event.data.object.charge));
      if (typeof charge.customer === "string")
        await query("UPDATE ct_wallet SET frozen=true WHERE customer=$1", [
          charge.customer,
        ]);
      break;
    }
  }
  return Response.json({ received: true });
}
