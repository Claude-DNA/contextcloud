import { it, expect, describe, beforeAll, afterAll, afterEach, vi } from "vitest";
import { createHmac } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

const mocks = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("../db", () => ({ query: mocks.query, getClient: vi.fn() }));
vi.mock("../migrations", () => ({ ensureSchema: async () => {} }));

import { walletSchema } from "./schema";
import { billing } from "./billing";
import { metered, setPref } from "./store";
import { price } from "./catalog";
import { usingCredits } from "./gateway";

const db = new PGlite();
beforeAll(async () => {
  await db.exec(
    "create table users(id text primary key,email_verified boolean);insert into users values ('u',true),('v',false);" +
      walletSchema,
  );
  mocks.query.mockImplementation((sql: string, params: unknown[]) => db.query(sql, params));
}, 30000);
afterAll(async () => {
  await db.close();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type Call = { path: string; body: Record<string, unknown>; headers: Record<string, string> };
function fakeContextube(reply: (c: Call) => [number, object]) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const c = {
        path: new URL(url).pathname,
        body: JSON.parse(String(init.body)),
        headers: init.headers as Record<string, string>,
      };
      calls.push(c);
      const [status, body] = reply(c);
      return new Response(JSON.stringify(body), { status });
    }),
  );
  return calls;
}

describe("ConteXtube billing client", () => {
  it("signs with the key derived from the publish secret, as ConteXtube expects", async () => {
    vi.stubEnv("CONTEXTUBE_PUBLISH_KEY", "studio-publish-secret-0123456789");
    vi.stubEnv("CONTEXTUBE_URL", "https://ct.example/");
    const calls = fakeContextube(() => [200, { included: 1 }]);
    expect(await billing("account", { uid: "u", verified: true })).toEqual({ included: 1 });
    const [c] = calls;
    expect(c.path).toBe("/api/billing/account");
    const key = createHmac("sha256", "studio-publish-secret-0123456789")
      .update("context-billing-v1")
      .digest();
    const text = JSON.stringify({ uid: "u", verified: true });
    expect(c.headers["x-ct-signature"]).toBe(
      createHmac("sha256", key).update(c.headers["x-ct-time"] + "." + text).digest("hex"),
    );
  });
  it("refuses without a key and turns refusals into messages", async () => {
    vi.stubEnv("CONTEXTUBE_PUBLISH_KEY", "");
    await expect(billing("account", { uid: "u" })).rejects.toThrow(/not set up/);
    vi.stubEnv("CONTEXTUBE_PUBLISH_KEY", "studio-publish-secret-0123456789");
    fakeContextube(() => [402, { error: "Insufficient available CT" }]);
    await expect(billing("reserve", { uid: "u" })).rejects.toThrow(/Insufficient/);
  });
  it("reserves, charges the actual cost, and charges nothing when the job fails", async () => {
    vi.stubEnv("CONTEXTUBE_PUBLISH_KEY", "studio-publish-secret-0123456789");
    const calls = fakeContextube(() => [200, { ok: true }]);
    expect(await metered("u", "chat", 300, async () => ({ result: "done", cost: 999 }))).toBe("done");
    expect(calls.map((c) => c.path.split("/").pop())).toEqual(["reserve", "settle"]);
    expect(calls[0].body).toMatchObject({ uid: "u", service: "chat", limit: 300, verified: true });
    expect(calls[1].body).toMatchObject({ ref: calls[0].body.ref, cost: 300 });
    calls.length = 0;
    await expect(
      metered("u", "chat", 300, async () => {
        throw Error("provider down");
      }),
    ).rejects.toThrow(/provider down/);
    expect(calls[1].body.cost).toBe(0);
    await expect(metered("v", "chat", 300, async () => ({ result: 1, cost: 1 }))).rejects.toThrow(/Verify/);
  });
  it("keeps each service's payment choice in Studio", async () => {
    const tx = { query: mocks.query };
    await setPref(tx as never, "u", "chat", "ct");
    await setPref(tx as never, "u", "entry", "personal");
    expect(await usingCredits("u", "chat")).toBe(true);
    expect(await usingCredits("u", "entry")).toBe(false);
    await setPref(tx as never, "u", "chat", "remove");
    expect(await usingCredits("u", "chat")).toBe(false);
    expect(await usingCredits("u", "chat", "ct")).toBe(true);
  });
  it("pins pricing", () => {
    expect(price(2000, 2000)).toBe(27);
    expect(() => price(-1, 2)).toThrow();
  });
});
