import { open, seal } from "../secret-box";
import type { Provider } from "../ai";
import { services, type Service } from "./catalog";
import { WalletError } from "./store";
import type { PoolClient } from "pg";

type Keys = Record<string, string> | null;
type Rule = { provider: Provider; model: string; apiKey: string };
const slot = (service: Service) => "service:" + service;
function valid(service: Service, rule: Rule) {
  return (
    ["google", "openai", "openrouter", "anthropic"].includes(rule.provider) &&
    !(service === "images" && rule.provider === "anthropic") &&
    typeof rule.model === "string" &&
    /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,149}$/.test(rule.model) &&
    !rule.model.includes("..") &&
    typeof rule.apiKey === "string" &&
    /^[!-~]{8,512}$/.test(rule.apiKey)
  );
}
export function serviceKey(keys: Keys, service: Service): Rule | null {
  const value = keys?.[slot(service)];
  if (!value) return null;
  try {
    const rule = JSON.parse(open(value) || "");
    if (valid(service, rule)) return rule;
  } catch {}
  throw new WalletError("This service key needs to be replaced in Wallet.");
}
export function publicRules(keys: Keys) {
  const rules: Partial<
    Record<Service, { provider: string; model: string; last4: string }>
  > = {};
  for (const s of Object.keys(services) as Service[]) {
    try {
      const r = serviceKey(keys, s);
      if (r)
        rules[s] = {
          provider: r.provider,
          model: r.model,
          last4: r.apiKey.slice(-4),
        };
    } catch {
      rules[s] = { provider: "", model: "", last4: "" };
    }
  }
  return rules;
}
export async function writeKey(
  db: Pick<PoolClient, "query">,
  uid: string,
  service: Service,
  input: Partial<Rule> | null,
) {
  if (!input) {
    await db.query("UPDATE users SET ai_keys=ai_keys-$1::text WHERE id=$2", [
      slot(service),
      uid,
    ]);
    return;
  }
  const row = (
    await db.query("SELECT ai_keys FROM users WHERE id=$1 FOR UPDATE", [uid])
  ).rows[0];
  if (!row) throw new WalletError("Account unavailable.");
  let apiKey = typeof input.apiKey === "string" ? input.apiKey.trim() : "";
  if (!apiKey) {
    const current = serviceKey(row.ai_keys, service);
    if (!current || current.provider !== input.provider)
      throw new WalletError("Enter a key for the selected provider.");
    apiKey = current.apiKey;
  }
  const rule = {
    provider: input.provider,
    model: typeof input.model === "string" ? input.model.trim() : "",
    apiKey,
  } as Rule;
  if (!valid(service, rule))
    throw new WalletError("Check the provider, model ID and API key.");
  await db.query(
    "UPDATE users SET ai_keys=ai_keys || jsonb_build_object($1::text,$2::text) WHERE id=$3",
    [slot(service), seal(JSON.stringify(rule)), uid],
  );
}
