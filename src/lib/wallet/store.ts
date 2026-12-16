import { query } from "../db";
import { billing, WalletError } from "./billing";
import type { Service } from "./catalog";
export { WalletError };

export async function verified(uid: string) {
  return !!(await query("SELECT email_verified FROM users WHERE id=$1", [uid]))
    .rows[0]?.email_verified;
}

/** Reserves CT in ConteXtube, runs one managed job, then charges its actual cost (nothing if it failed). */
export async function metered<T>(
  uid: string,
  s: Service,
  limit: number,
  run: () => Promise<{ result: T; cost: number }>,
) {
  if (!(await verified(uid)))
    throw new WalletError("Verify your Studio email to activate Context Tokens.");
  const ref = crypto.randomUUID();
  await billing("reserve", { uid, verified: true, service: s, limit, ref });
  let out;
  try {
    out = await run();
  } catch (e) {
    // An unsettled hold is released by ConteXtube after 30 minutes.
    await billing("settle", { uid, ref, cost: 0 }).catch(() => {});
    throw e;
  }
  await billing("settle", { uid, ref, cost: Math.min(out.cost, limit) });
  return out.result;
}

/** Per-service choice between Context Tokens and the person's own key. Studio keeps it because it is read on every AI call. */
export async function setPref(
  db: { query: typeof query },
  uid: string,
  service: Service,
  source: "ct" | "personal" | "remove",
) {
  await db.query(
    source === "remove"
      ? "INSERT INTO ct_wallet(uid) VALUES($1) ON CONFLICT(uid) DO UPDATE SET prefs=ct_wallet.prefs-$2::text"
      : "INSERT INTO ct_wallet(uid,prefs) VALUES($1,jsonb_build_object($2::text,$3::text)) ON CONFLICT(uid) DO UPDATE SET prefs=ct_wallet.prefs||jsonb_build_object($2::text,$3::text)",
    source === "remove" ? [uid, service] : [uid, service, source],
  );
}
