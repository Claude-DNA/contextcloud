import { generate, type AiConfig } from "../ai";
import { generateImage, type ImageConfig } from "../ai/images";
import { ensureSchema } from "../migrations";
import { query } from "../db";
import {
  imagePrice,
  price,
  maxCharge,
  type Service,
  type Source,
} from "./catalog";
import { metered, WalletError } from "./store";

export function available() {
  const text =
    !!process.env.CT_OPENAI_KEY && process.env.CT_MODEL === "gpt-5.4-mini";
  return {
    text,
    images: !!process.env.CT_OPENAI_KEY && !!process.env.CT_IMAGE_MODEL,
  };
}
export async function usingCredits(
  uid: string,
  service: Service,
  override?: Source,
) {
  if (override) return override === "ct";
  await ensureSchema();
  const row = await query("SELECT prefs FROM ct_wallet WHERE uid=$1", [uid]);
  return row.rows[0]?.prefs?.[service] === "ct";
}
export function managedText(uid: string, s: Service): AiConfig | null {
  if (!available().text) return null;
  const model = "gpt-5.4-mini";
  return {
    provider: "openai",
    apiKey: "",
    model,
    managed: async (req) => {
      const size = Buffer.byteLength(
        JSON.stringify([req.prompt, req.system, req.schema]),
      );
      if (size > 250000)
        throw new WalletError(
          "Split this request into smaller sections or use a personal key.",
        );
      const maxTokens = Math.max(
        4096,
        Math.min(16384, Math.floor(Number(req.maxTokens) || 8192)),
      );
      const limit = Math.min(maxCharge, price(size + 1024, maxTokens));
      return metered(uid, s, limit, async () => {
        let cost = 0;
        const result = await generate({
          ...req,
          english: true,
          ai: { provider: "openai", model, apiKey: process.env.CT_OPENAI_KEY! },
          model,
          maxTokens,
          usage: (input, output) => {
            cost = price(input, output);
          },
        });
        if (!cost || !result.trim()) throw Error("Empty managed response");
        return { cost, result };
      });
    },
  };
}
export function managedImage(uid: string): ImageConfig | null {
  if (!available().images) return null;
  const model = process.env.CT_IMAGE_MODEL!;
  return {
    provider: "openai",
    apiKey: "",
    model,
    managed: (prompt, refs) =>
      metered(uid, "images", imagePrice, async () => ({
        result: await generateImage(
          { provider: "openai", model, apiKey: process.env.CT_OPENAI_KEY! },
          prompt,
          refs,
        ),
        cost: imagePrice,
      })),
  };
}
