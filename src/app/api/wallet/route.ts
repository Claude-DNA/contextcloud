import { publicRules, writeKey } from "@/lib/wallet/service-keys";
import { getClient, query } from "@/lib/db";
import { setPref, WalletError } from "@/lib/wallet/store";
import { billing } from "@/lib/wallet/billing";
import { services, type Service } from "@/lib/wallet/catalog";
import { available } from "@/lib/wallet/gateway";
import { owner, failure } from "@/lib/wallet/session";
const noStore = { headers: { "Cache-Control": "private, no-store" } };
export async function GET(req: Request) {
  try {
    const uid = await owner(req);
    const user = (
      await query(
        "SELECT u.email_verified, u.ai_keys, w.prefs FROM users u LEFT JOIN ct_wallet w ON w.uid=u.id WHERE u.id=$1",
        [uid],
      )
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
        noStore,
      );
    // Balance, plan, holds, history and whether checkout is on come from ConteXtube.
    const account = await billing("account", { uid, verified: true });
    return Response.json(
      { ...account, prefs: user.prefs ?? {}, rules, available: available() },
      noStore,
    );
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
    if (!verified && source === "ct")
      throw new WalletError("Verify your email to use credits.");
    const db = await getClient();
    try {
      await db.query("BEGIN");
      if (verified) await setPref(db, uid, key, source);
      await writeKey(db, uid, key, source === "personal" ? rule : null);
      await db.query("COMMIT");
    } catch (e) {
      await db.query("ROLLBACK");
      throw e;
    } finally {
      db.release();
    }
    return Response.json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
