import { getClient } from "../db";
import { ensureSchema } from "../migrations";
import type { PoolClient } from "pg";
import { plans, type Plan, type Source, type Service } from "./catalog";
export interface Account {
  uid: string;
  period: string;
  included: number;
  extra: number;
  prefs: Partial<Record<Service, Source>>;
  customer: string | null;
  subscription: string | null;
  plan: Plan;
  paid_until: Date | null;
  frozen: boolean;
}
export class WalletError extends Error {
  status = 402;
}
type DB = Pick<PoolClient, "query">;
export async function record(
  db: DB,
  uid: string,
  ref: string,
  label: string,
  amount: number,
) {
  const r = await db.query(
    "INSERT INTO ct_ledger(uid,ref,label,amount) VALUES($1,$2,$3,$4) ON CONFLICT(ref) DO NOTHING RETURNING id",
    [uid, ref, label, amount],
  );
  return !!r.rows.length;
}
export async function locked<T>(
  db: DB,
  uid: string,
  work: (a: Account, db: DB) => Promise<T>,
) {
  const user = await db.query("SELECT email_verified FROM users WHERE id=$1", [
    uid,
  ]);
  if (!user.rows[0]?.email_verified)
    throw new WalletError(
      "Verify your Studio email to activate Context Tokens.",
    );
  await db.query(
    "INSERT INTO ct_wallet(uid) VALUES($1) ON CONFLICT DO NOTHING",
    [uid],
  );
  const a = (
    await db.query("SELECT * FROM ct_wallet WHERE uid=$1 FOR UPDATE", [uid])
  ).rows[0] as Account;
  if (!a.period && (await record(db, uid, "welcome:" + uid, "Welcome", 1000)))
    a.extra += 1000;
  const now = new Date();
  if (!a.paid_until || a.paid_until <= now) {
    a.plan = "free";
    const month = now.toISOString().slice(0, 7);
    if (a.period !== month) {
      const before = a.included;
      a.included = (await record(
        db,
        uid,
        "monthly:" + uid + ":" + month,
        "Monthly allowance",
        plans.free[1] - before,
      ))
        ? plans.free[1]
        : 0;
      a.period = month;
    }
  }
  // Release abandoned reservations after the maximum job lifetime.
  const stale = await db.query(
    "DELETE FROM ct_holds WHERE uid=$1 AND created<now()-interval '30 minutes' RETURNING *",
    [uid],
  );
  for (const h of stale.rows) {
    if (h.period === a.period) a.included += h.allowance;
    a.extra += h.extra;
  }
  const result = await work(a, db);
  await db.query(
    "UPDATE ct_wallet SET period=$2,included=$3,extra=$4,prefs=$5,customer=$6,subscription=$7,plan=$8,paid_until=$9,frozen=$10 WHERE uid=$1",
    [
      uid,
      a.period,
      a.included,
      a.extra,
      JSON.stringify(a.prefs),
      a.customer,
      a.subscription,
      a.plan,
      a.paid_until,
      a.frozen,
    ],
  );
  return result;
}
export async function wallet<T>(
  uid: string,
  work: (a: Account, db: DB) => Promise<T>,
) {
  await ensureSchema();
  const db = await getClient();
  try {
    await db.query("BEGIN");
    const out = await locked(db, uid, work);
    await db.query("COMMIT");
    return out;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    db.release();
  }
}
export function reserve(service: Service, limit: number, ref: string) {
  return async (a: Account, db: DB) => {
    if (
      !Number.isSafeInteger(limit) ||
      limit <= 0 ||
      a.frozen ||
      a.included + a.extra < limit
    )
      throw new WalletError(
        "Insufficient available CT or billing paused. Add funds or choose your own key in Wallet.",
      );
    const allowance = Math.min(a.included, limit);
    await db.query(
      "INSERT INTO ct_holds(ref,uid,period,allowance,extra,service) VALUES($1,$2,$3,$4,$5,$6)",
      [ref, a.uid, a.period, allowance, limit - allowance, service],
    );
    a.included -= allowance;
    a.extra -= limit - allowance;
  };
}
export function settle(ref: string, cost: number) {
  return async (a: Account, db: DB) => {
    const h = (
      await db.query(
        "DELETE FROM ct_holds WHERE uid=$1 AND ref=$2 RETURNING *",
        [a.uid, ref],
      )
    ).rows[0];
    if (!h) throw new WalletError("Reservation expired");
    if (!Number.isSafeInteger(cost) || cost < 0 || cost > h.allowance + h.extra)
      throw Error("Invalid cost");
    if (h.period === a.period) a.included += Math.max(0, h.allowance - cost);
    a.extra += h.extra - Math.max(0, cost - h.allowance);
    if (cost) await record(db, a.uid, ref, h.service, -cost);
  };
}
export async function metered<T>(
  uid: string,
  s: Service,
  limit: number,
  run: () => Promise<{ result: T; cost: number }>,
) {
  const ref = crypto.randomUUID();
  await wallet(uid, reserve(s, limit, ref));
  let out;
  try {
    out = await run();
  } catch (e) {
    await wallet(uid, settle(ref, 0));
    throw e;
  }
  await wallet(uid, settle(ref, Math.min(out.cost, limit)));
  return out.result;
}
