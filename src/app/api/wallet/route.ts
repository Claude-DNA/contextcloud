import { publicRules, writeKey } from "@/lib/wallet/service-keys";
import { getClient, query } from "@/lib/db";
import { wallet, WalletError } from "@/lib/wallet/store";
import { services, type Service } from "@/lib/wallet/catalog";
import { available } from "@/lib/wallet/gateway";
import { owner, failure } from "@/lib/wallet/session";
import { enabled } from "@/lib/wallet/stripe";
export async function GET(req: Request) {
  try {
    const uid = await owner(req);
    const user = (
      await query("SELECT email_verified, ai_keys FROM users WHERE id=$1", [
        uid,
      ])
    ).rows[0];
    const rules = publicRules(user?.ai_keys);
    if (!user?.email_verified)
      return Response.json(
        {
          unverified: true,
          rules,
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
      rules,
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
    const { service, source, rule } = await req.json();
    if (
      typeof service !== "string" ||
      !Object.hasOwn(services, service) ||
      !["ct", "personal", "remove"].includes(source)
    )
      throw new WalletError("Invalid preference.");
    const key = service as Service;
    if (source === "personal" && (!rule || typeof rule !== "object"))
      throw new WalletError("Choose a provider and model.");
    if (source === "ct" && !available()[key === "images" ? "images" : "text"])
      throw new WalletError("Managed AI is unavailable.");
    const verified = (
      await query("SELECT email_verified FROM users WHERE id=$1", [uid])
    ).rows[0]?.email_verified;
    if (!verified) {
      if (source === "ct")
        throw new WalletError("Verify your email to use credits.");
      const db = await getClient();
      try {
        await db.query("BEGIN");
        await writeKey(db, uid, key, source === "remove" ? null : rule);
        await db.query("COMMIT");
      } catch (e) {
        await db.query("ROLLBACK");
        throw e;
      } finally {
        db.release();
      }
    } else {
      await wallet(uid, async (a, db) => {
        if (source === "remove") delete a.prefs[key];
        else a.prefs[key] = source;
        await writeKey(db, uid, key, source === "personal" ? rule : null);
      });
    }
    return Response.json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
