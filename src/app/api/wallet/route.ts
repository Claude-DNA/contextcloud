import { query } from "@/lib/db";
import { wallet, WalletError } from "@/lib/wallet/store";
import { services, type Service } from "@/lib/wallet/catalog";
import { available } from "@/lib/wallet/gateway";
import { owner, failure } from "@/lib/wallet/session";
import { enabled } from "@/lib/wallet/stripe";
export async function GET(req: Request) {
  try {
    const uid = await owner(req);
    const user = (
      await query("SELECT email_verified FROM users WHERE id=$1", [uid])
    ).rows[0];
    if (!user?.email_verified)
      return Response.json(
        {
          unverified: true,
          plan: "free",
          included: 0,
          extra: 0,
          held: 0,
          available: { text: false, images: false },
          prefs: {},
          history: [],
          checkout: false,
        },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    const result = await wallet(uid, async (a, db) => ({
      included: a.included,
      extra: a.extra,
      prefs: a.prefs,
      plan: a.plan,
      until: a.paid_until,
      paused: a.frozen,
      active: !!a.subscription,
      customer: !!a.customer,
      available: available(),
      checkout: enabled(),
      held: (
        await db.query(
          "SELECT coalesce(sum(allowance+extra),0)::int AS total FROM ct_holds WHERE uid=$1",
          [uid],
        )
      ).rows[0].total,
      history: (
        await db.query(
          "SELECT label,amount,created FROM ct_ledger WHERE uid=$1 ORDER BY id DESC LIMIT 50",
          [uid],
        )
      ).rows,
    }));
    return Response.json(result, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: Request) {
  try {
    const uid = await owner(req);
    const { service, source } = await req.json();
    if (
      typeof service !== "string" ||
      (service !== "all" && !Object.hasOwn(services, service)) ||
      !["ct", "personal"].includes(source)
    )
      throw new WalletError("Invalid preference.");
    if (
      source === "ct" &&
      !available()[service === "images" ? "images" : "text"]
    )
      throw new WalletError("Managed AI is unavailable.");
    await wallet(uid, async (a) => {
      if (service === "all") {
        for (const k of Object.keys(services) as Service[])
          if (
            source === "personal" ||
            available()[k === "images" ? "images" : "text"]
          )
            a.prefs[k] = source;
      } else a.prefs[service as Service] = source;
    });
    return Response.json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
