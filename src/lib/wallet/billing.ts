import { createHmac } from "node:crypto";

/** A refusal the person can act on; its message is shown in the wallet. */
export class WalletError extends Error {
  status = 402;
}

/**
 * Context Token balances, plans and payments live in ConteXtube (contextube.ai/api/billing).
 * Studio signs each request with CT_BILLING_SECRET, or with a key derived from
 * CONTEXTUBE_PUBLISH_KEY, the secret it already shares with ConteXtube for publishing.
 */
function key(): Buffer | null {
  const explicit = process.env.CT_BILLING_SECRET?.trim();
  if (explicit && explicit.length >= 32) return Buffer.from(explicit);
  const publish = process.env.CONTEXTUBE_PUBLISH_KEY?.trim();
  if (publish && publish.length >= 16)
    return createHmac("sha256", publish).update("context-billing-v1").digest();
  return null;
}
const base = () =>
  (process.env.CONTEXTUBE_URL ?? "https://contextube.ai").replace(/\/$/, "");

export async function billing<T = Record<string, unknown>>(
  path: "account" | "reserve" | "settle" | "checkout",
  body: Record<string, unknown>,
): Promise<T> {
  const k = key();
  if (!k) throw new WalletError("Context Tokens are not set up on this server.");
  const text = JSON.stringify(body);
  const time = String(Date.now());
  let r: Response;
  try {
    r = await fetch(base() + "/api/billing/" + path, {
      method: "POST",
      body: text,
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
      headers: {
        "content-type": "application/json",
        "x-ct-time": time,
        "x-ct-signature": createHmac("sha256", k)
          .update(time + "." + text)
          .digest("hex"),
      },
    });
  } catch {
    throw new WalletError("Context Tokens are unavailable right now. Try again shortly.");
  }
  const data = await r.json().catch(() => ({}));
  if (r.status === 402)
    throw new WalletError(data?.error || "Request refused.");
  if (r.status === 401)
    throw new WalletError("Context Tokens are unavailable right now.");
  if (!r.ok) throw Error("Billing failed: " + r.status);
  return data as T;
}
