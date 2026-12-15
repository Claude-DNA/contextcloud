import { expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import type { PoolClient } from "pg";
import { publicRules, serviceKey, writeKey } from "./service-keys";
import { getAiConfig, getImageConfig } from "../ai-key";

const mocks = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("../db", () => mocks);
vi.mock("../migrations", () => ({ ensureSchema: async () => {} }));
it("isolates service credentials, keeps unrelated keys and never returns secrets in wallet metadata", async () => {
  vi.stubEnv("AUTH_SECRET", "test-secret");
  const db = new PGlite();
  try {
    await db.exec(
      `CREATE TABLE users(id text primary key,ai_keys jsonb); INSERT INTO users VALUES ('me','{"google":"existing"}'),('other','{}');`,
    );
    const conn = db as unknown as PoolClient;
    const keys = async () =>
      (
        await db.query<{ ai_keys: Record<string, string> }>(
          "SELECT ai_keys FROM users WHERE id='me'",
        )
      ).rows[0].ai_keys;
    const chat = {
      provider: "openai" as const,
      model: "testing",
      apiKey: "private-test-value",
    };
    await writeKey(conn, "me", "chat", chat);
    await writeKey(conn, "me", "images", {
      ...chat,
      provider: "google",
      model: "example",
      apiKey: "second-test-key",
    });
    const stored = await keys();
    expect(stored.google).toBe("existing");
    expect(stored["service:chat"]).toMatch(/^enc:v1:/);
    expect(JSON.stringify(stored)).not.toContain(chat.apiKey);
    expect(publicRules(stored).chat).toEqual({
      provider: "openai",
      model: "testing",
      last4: "alue",
    });
    expect(serviceKey(stored, "entry")).toBeNull();
    mocks.query.mockImplementation(async (sql: string) => ({
      rows: [sql.includes("ct_wallet") ? { prefs: {} } : { ai_keys: stored }],
    }));
    expect((await getAiConfig("me", "chat"))?.apiKey).toBe(chat.apiKey);
    expect((await getImageConfig("me"))?.apiKey).toBe("second-test-key");
    await expect(
      writeKey(conn, "me", "images", { ...chat, provider: "anthropic" }),
    ).rejects.toThrow();
    await expect(
      writeKey(conn, "me", "chat", { ...chat, provider: "google", apiKey: "" }),
    ).rejects.toThrow();
    await writeKey(conn, "me", "chat", {
      ...chat,
      model: "edited",
      apiKey: "",
    });
    expect(serviceKey(await keys(), "chat")).toEqual({
      ...chat,
      model: "edited",
    });
    await writeKey(conn, "me", "chat", null);
    expect(serviceKey(await keys(), "chat")).toBeNull();
    expect(serviceKey(await keys(), "images")?.model).toBe("example");
    expect(
      (await db.query("SELECT ai_keys FROM users WHERE id='other'")).rows[0],
    ).toEqual({ ai_keys: {} });
  } finally {
    vi.unstubAllEnvs();
    await db.close();
  }
}, 30000);
