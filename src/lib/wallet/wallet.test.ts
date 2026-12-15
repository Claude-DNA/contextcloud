import { it, expect, describe, beforeAll, afterAll, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { locked, reserve, settle } from "./store";
import { walletSchema } from "./schema";
import { payment, offer, stripe } from "./stripe";
import { price } from "./catalog";
import type { PoolClient } from "pg";
import { usingCredits } from "./gateway";

const db = new PGlite();
const tx = (fn: Parameters<typeof locked>[2], uid = "u") =>
  db.transaction((t) => locked(t as unknown as PoolClient, uid, fn));
const read = () => tx(async (a) => [a.included, a.extra]);
beforeAll(async () => {
  await db.exec(
    "create table users(id text primary key,email_verified boolean);insert into users values ('u',true),('v',false),('z',true);" +
      walletSchema,
  );
}, 30000);
afterAll(async () => {
  await db.close();
});
describe("shared wallet", () => {
  it("issues one welcome grant per verified account", async () => {
    expect(await read()).toEqual([500, 1000]);
    expect(await read()).toEqual([500, 1000]);
    await expect(tx(async () => {}, "v")).rejects.toThrow(/Verify/);
  });
  it("reserves once, refuses overspend, refunds and settles across services", async () => {
    await tx(reserve("entry", 650, "r"));
    expect(await read()).toEqual([0, 850]);
    await expect(tx(reserve("chat", 900, "t"))).rejects.toThrow(/Insufficient/);
    await expect(tx(settle("r", 10), "z")).rejects.toThrow();
    await tx(settle("r", 20));
    expect(await read()).toEqual([480, 1000]);
    await expect(tx(settle("r", 20))).rejects.toThrow();
    await tx(reserve("chat", 700, "x"));
    await tx(settle("x", 0));
    expect(await read()).toEqual([480, 1000]);
  });
  it("checks cents and customer, deduplicates payments and renewals", async () => {
    await tx(async (a) => {
      a.customer = "cus1";
    });
    await expect(tx(payment("p", "25", 1, "cus1"))).rejects.toThrow();
    await expect(tx(payment("p", "25", 2500, "wrong"))).rejects.toThrow();
    for (let i = 0; i < 2; i++) await tx(payment("p", "25", 2500, "cus1"));
    expect(await read()).toEqual([480, 27250]);
    const sub = { id: "sub", end: Math.floor(Date.now() / 1000) + 86400 };
    await tx(payment("inv", "creator", 900, "cus1", sub));
    await tx(reserve("engine", 200, "e"));
    await tx(settle("e", 100));
    await tx(payment("inv", "creator", 900, "cus1", sub));
    expect(await read()).toEqual([5900, 27250]);
  });
  it("pins pricing and explicit key choices", async () => {
    expect(price(2000, 2000)).toBe(27);
    expect(() => price(-1, 2)).toThrow();
    expect(() => offer("unknown")).toThrow();
    expect(await usingCredits("u", "entry", "personal")).toBe(false);
    expect(await usingCredits("u", "entry", "ct")).toBe(true);
  });
  it("rejects unsigned or tampered Stripe payloads", () => {
    vi.stubEnv("CT_STRIPE_KEY", "sk_test_mock");
    vi.stubEnv("CT_WEBHOOK_SECRET", "whsec_mock");
    const hook = stripe().webhooks;
    const payload = JSON.stringify({
      id: "evt",
      type: "payment_intent.succeeded",
    });
    const signature = hook.generateTestHeaderString({
      payload,
      secret: "whsec_mock",
    });
    expect(hook.constructEvent(payload, signature, "whsec_mock").id).toBe(
      "evt",
    );
    expect(() =>
      hook.constructEvent(payload + " ", signature, "whsec_mock"),
    ).toThrow();
    vi.unstubAllEnvs();
  });
});
