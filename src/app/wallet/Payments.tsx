"use client";
import { useState } from "react";
import {
  services,
  type Service,
  type Source,
  imagePrice,
  maxCharge,
} from "@/lib/wallet/catalog";

type Rule = { provider: string; model: string; last4: string };
export type Rules = Partial<Record<Service, Rule>>;
type Props = {
  rules: Rules;
  prefs: Partial<Record<Service, Source>>;
  available: { text: boolean; images: boolean };
  busy: boolean;
  save: (body: object) => Promise<void>;
};
const providers = {
  openai: "OpenAI",
  google: "Google Gemini",
  anthropic: "Anthropic",
  openrouter: "OpenRouter",
};
const field =
  "mt-1 block w-full rounded-lg border border-white/20 bg-[#171c23] px-3 py-2 text-white";
const action =
  "rounded-lg bg-amber-300 px-4 py-2 text-sm font-semibold text-black disabled:opacity-40";
const serviceList = Object.keys(services) as Service[];
export default function Payments({
  rules,
  prefs,
  available,
  busy,
  save,
}: Props) {
  const saved = serviceList.filter((k) => rules[k] || prefs[k] === "ct");
  const remaining = serviceList.filter((k) => !saved.includes(k));
  const [open, toggle] = useState(false);
  const [editor, edit] = useState<{
    service: Service;
    editing: boolean;
    source: Source;
    provider: string;
    model: string;
    apiKey: string;
  }>();
  const [message, notify] = useState("");
  const [pending, setPending] = useState(false);
  function start(service: Service, editing: boolean) {
    const rule = rules[service];
    toggle(true);
    notify("");
    edit({
      service,
      editing,
      source: prefs[service] ?? "personal",
      provider: rule?.provider || "openai",
      model: rule?.model || "",
      apiKey: "",
    });
  }
  async function submit(service: Service, source: Source | "remove") {
    setPending(true);
    notify("");
    try {
      await save({
        service,
        source,
        rule:
          source === "personal" && editor
            ? {
                provider: editor.provider,
                model: editor.model,
                apiKey: editor.apiKey,
              }
            : undefined,
      });
      edit(undefined);
      notify(
        services[service] +
          (source === "remove" ? " now uses Studio defaults." : " saved."),
      );
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not save the setting.");
    } finally {
      setPending(false);
    }
  }
  const prior = editor && rules[editor.service];
  const reuse = prior && prior.provider === editor?.provider;
  const ct =
    editor && available[editor.service === "images" ? "images" : "text"];
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[.035] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          className="flex items-center gap-3 text-left"
          aria-expanded={open}
          aria-controls="payment-options"
          onClick={() => toggle(!open)}
        >
          <span aria-hidden="true">{open ? "▾" : "▸"}</span>
          <span className="text-xl font-semibold">AI payments</span>
          <span className="text-sm text-gray-400">{saved.length} saved</span>
        </button>
        {!editor && remaining.length > 0 && (
          <button
            className={action}
            disabled={busy || pending}
            onClick={() => start(remaining[0], false)}
          >
            Create Payment
          </button>
        )}
      </div>
      <div hidden={!open} id="payment-options">
        <p className="mt-4 text-sm text-gray-300">
          Choose how each AI service is funded. Other services keep your{" "}
          <a
            href="/workspace/settings#ai-model"
            className="underline text-amber-300"
          >
            Studio defaults
          </a>
          . Saving a setting sends no request to the provider and makes no
          purchase.
        </p>
        {message && (
          <p role="status" className="mt-3 text-sm text-amber-200">
            {message}
          </p>
        )}
        {editor && (
          <form
            className="mt-4 rounded-xl border border-white/10 bg-black/20 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(editor.service, editor.source);
            }}
          >
            <fieldset
              disabled={busy || pending}
              className="grid min-w-0 gap-4 text-sm sm:grid-cols-2"
            >
              <label>
                Service
                <select
                  className={field}
                  disabled={editor.editing}
                  value={editor.service}
                  onChange={(e) => start(e.target.value as Service, false)}
                >
                  {(editor.editing ? [editor.service] : remaining).map((k) => (
                    <option key={k} value={k}>
                      {services[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Payment source
                <select
                  className={field}
                  value={editor.source}
                  onChange={(e) =>
                    edit({
                      ...editor,
                      source: e.target.value as Source,
                      apiKey: "",
                    })
                  }
                >
                  <option value="personal">My API key</option>
                  {(ct || editor.source === "ct") && (
                    <option value="ct">Context Tokens</option>
                  )}
                </select>
              </label>
              {editor.source === "personal" ? (
                <>
                  <label>
                    Provider
                    <select
                      className={field}
                      value={editor.provider}
                      onChange={(e) =>
                        edit({
                          ...editor,
                          provider: e.target.value,
                          model: "",
                          apiKey: "",
                        })
                      }
                    >
                      {Object.entries(providers)
                        .filter(
                          ([k]) =>
                            editor.service !== "images" || k !== "anthropic",
                        )
                        .map(([k, v]) => (
                          <option value={k} key={k}>
                            {v}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Model ID
                    <input
                      className={field}
                      required
                      maxLength={150}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="Exact model ID from provider"
                      value={editor.model}
                      onChange={(e) =>
                        edit({ ...editor, model: e.target.value })
                      }
                    />
                  </label>
                  <label className="sm:col-span-2">
                    API key
                    <input
                      className={field}
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={512}
                      required={!reuse}
                      placeholder={
                        reuse
                          ? "Leave blank to keep ••••" + prior.last4
                          : "Paste your provider key here"
                      }
                      value={editor.apiKey}
                      onChange={(e) =>
                        edit({ ...editor, apiKey: e.target.value })
                      }
                    />
                  </label>
                  <p className="text-gray-300 sm:col-span-2">
                    Stored encrypted for this service. Your provider bills usage
                    directly. No CT is spent.
                  </p>
                </>
              ) : (
                <p className="text-gray-300 sm:col-span-2">
                  {!ct
                    ? "Managed processing is unavailable for this service. Choose your own key."
                    : editor.service === "images"
                      ? imagePrice + " CT per image."
                      : "GPT-5.4 mini · 1.875 CT per 1,000 input tokens and 11.25 CT per 1,000 output tokens. Up to " +
                        maxCharge +
                        " CT reserved per call. A task can make several calls."}{" "}
                  {prior && "Switching to CT removes this service’s saved key."}
                </p>
              )}
              <div className="sm:col-span-2 flex gap-4">
                <button
                  className={action}
                  disabled={editor.source === "ct" && !ct}
                >
                  {pending ? "Saving…" : "Save payment"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    edit(undefined);
                    notify("");
                  }}
                >
                  Cancel
                </button>
              </div>
            </fieldset>
          </form>
        )}
        {!saved.length && !editor && (
          <p className="mt-4 text-sm text-gray-400">No custom payments yet.</p>
        )}
        {saved.map((service) => {
          const r = rules[service];
          return (
            <div
              key={service}
              className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-sm"
            >
              <div className="min-w-0 break-all">
                <strong>{services[service]}</strong>
                <p className="text-gray-400">
                  {prefs[service] === "ct"
                    ? "Context Tokens"
                    : r?.provider
                      ? providers[r.provider as keyof typeof providers] +
                        " · " +
                        r.model +
                        " · ••••" +
                        r.last4
                      : "Replace saved key"}
                </p>
              </div>
              {!editor && (
                <div className="flex gap-4">
                  <button
                    disabled={pending || busy}
                    className="text-amber-300"
                    onClick={() => start(service, true)}
                  >
                    Edit
                  </button>
                  <button
                    disabled={pending || busy}
                    onClick={() => {
                      if (
                        confirm(
                          "Remove this payment and its service key? Future requests will use Studio defaults.",
                        )
                      )
                        void submit(service, "remove");
                    }}
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
