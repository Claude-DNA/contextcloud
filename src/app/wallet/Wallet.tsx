"use client";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import {
  plans,
  packs,
  services,
  type Source,
  type Service,
  type Plan,
  imagePrice,
  maxCharge,
} from "@/lib/wallet/catalog";

type Summary = {
  unverified?: boolean;
  included: number;
  extra: number;
  held: number;
  plan: Plan;
  customer: boolean;
  active: boolean;
  paused: boolean;
  checkout: boolean;
  available: { images: boolean; text: boolean };
  prefs: Partial<Record<Service, Source>>;
  history: { label: string; amount: number; created: string }[];
};
type PageData = { title: string; body: string; url: string };
const origin = "https://contextube.ai";
const card = "rounded-2xl border border-white/10 bg-white/[.035] p-5 space-y-4";
const btn =
  "rounded-lg bg-amber-300 px-4 py-2 text-sm font-semibold text-black disabled:opacity-40";
const link = "text-amber-300 underline underline-offset-4";
async function call(path = "", body?: object) {
  const signal = AbortSignal.timeout(path === "/interpret" ? 125000 : 30000);
  const r = await fetch(
    "/api/wallet" + path,
    body
      ? {
          method: "POST",
          signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store", signal },
  );
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Request failed");
  return data;
}
export default function Wallet() {
  const { data: session } = useSession();
  const [notice, announce] = useState("");
  const [w, set] = useState<Summary>();
  const [err, error] = useState("");
  const [busy, lock] = useState(false);
  const [page, show] = useState<PageData>();
  const [override, choose] = useState<Source>();
  async function run(fn: () => Promise<void>) {
    lock(true);
    error("");
    announce("");
    try {
      await fn();
    } catch (e) {
      error(
        e instanceof Error && e.name === "TimeoutError"
          ? "Request timed out. Refresh the balance before trying again."
          : e instanceof Error
            ? e.message
            : "Please try again.",
      );
    } finally {
      lock(false);
    }
  }
  async function refresh() {
    set(await call());
  }
  useEffect(() => {
    void run(refresh);
    if (!window.opener) return;
    function receive(e: MessageEvent) {
      if (
        e.origin !== origin ||
        e.source !== window.opener ||
        e.data?.kind !== "entry-page"
      )
        return;
      show(e.data.page);
      window.removeEventListener("message", receive);
    }
    window.addEventListener("message", receive);
    window.opener.postMessage({ kind: "wallet-ready" }, origin);
    return () => window.removeEventListener("message", receive);
  }, []);
  function checkout(code: string) {
    void run(async () => {
      const { url } = await call("/checkout", { code });
      if (!url) throw Error("Checkout unavailable");
      window.location.assign(url);
    });
  }
  const choice = override ?? w?.prefs.entry ?? "personal";
  return (
    <main className="min-h-screen bg-[#101216] text-white">
      <div className="mx-auto max-w-4xl space-y-6 px-5 py-10">
        <nav className="flex flex-wrap gap-5 text-sm text-gray-300">
          <a href="/workspace/settings">← Studio settings</a>
          <a href={origin + "/entry"}>Contextube Entry ↗</a>
          <button
            className="ml-auto"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await refresh();
                announce("Balance refreshed.");
              })
            }
          >
            {busy ? "Updating…" : "Refresh balance"}
          </button>
        </nav>
        <h1 className="text-3xl font-semibold">Shared wallet</h1>
        {notice && (
          <p
            className="sticky top-2 z-10 rounded-lg bg-emerald-950 p-3 text-emerald-100"
            role="status"
          >
            {notice}
          </p>
        )}
        {err && (
          <div role="alert" className="sticky top-2 rounded-xl bg-red-950 p-4">
            {err}
          </div>
        )}
        {!w && !err && <p>Loading your account…</p>}
        {w && (
          <>
            {w.unverified ? (
              <section className="space-y-4 rounded-2xl bg-[#1e302e] p-6">
                <h2 className="text-xl font-semibold">
                  Verify your email for Context Tokens
                </h2>
                <p>
                  Studio hasn’t verified{" "}
                  {session?.user?.email || "the email on this account"}. Your
                  credit balance and payment preferences will appear after
                  verification.
                </p>
                <p className="text-sm text-gray-200">
                  Choose Continue with Google on the sign-in page and use the
                  same email. A different address opens a separate account.
                </p>
                <p className="rounded-lg bg-black/20 p-3 text-sm text-amber-100">
                  Before switching, save your work. Verifying a password account
                  this way disables its old password, signs out other sessions
                  and revokes Studio API access keys. Your saved AI provider
                  keys are separate.
                </p>
                <a
                  href="/auth/signin?callbackUrl=/wallet"
                  className={btn + " inline-block"}
                >
                  Open Studio sign-in
                </a>
                <div className="space-y-2 border-t border-white/15 pt-4">
                  <h3 className="font-medium">Use your own AI keys now</h3>
                  <p className="text-sm text-gray-200">
                    Your provider bills you directly. Studio credits are
                    optional.
                  </p>
                  <div className="flex flex-wrap gap-4">
                    <a className={link} href="/workspace/settings#ai-model">
                      Text model settings
                    </a>
                    <a
                      className={link}
                      href="/workspace/settings#illustrations"
                    >
                      Image model settings
                    </a>
                  </div>
                </div>
              </section>
            ) : (
              <section className="rounded-2xl bg-[#1e302e] p-6">
                <div className="flex justify-between text-sm text-emerald-200">
                  <span>Contextube + ContextCloud Studio</span>
                  <span className="uppercase">{w.plan}</span>
                </div>
                <p className="my-5 text-4xl font-semibold">
                  {(w.included + w.extra).toLocaleString()} CT
                </p>
                <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
                  <span>{w.included} monthly</span>
                  <span>{w.extra} welcome & purchased</span>
                  <span>{w.held} reserved</span>
                </div>
                <p className="mt-3 text-xs text-gray-300">
                  Monthly credits reset each cycle and are used first. Welcome
                  and purchased credits carry over. Free accounts renew on the
                  first day of each month in UTC.
                </p>
                {w.paused && <p>Billing is paused for review.</p>}
              </section>
            )}
            {page && (
              <section className={card}>
                <h2 className="text-xl font-semibold">Interpret one page</h2>
                <p className="break-all">{page.url}</p>
                <p className="text-sm text-gray-300">
                  Send {page.body.length.toLocaleString()} characters to the
                  selected provider. The result returns to Entry for review.
                  Nothing is published. Completed model calls incur usage even
                  if the draft fails evidence checks.
                </p>
                <select
                  aria-label="Pay for this page"
                  className="bg-zinc-800 rounded-lg p-2 mr-3"
                  value={choice}
                  onChange={(e) => choose(e.target.value as Source)}
                >
                  <option value="personal">My configured key · 0 CT</option>
                  <option disabled={!w.available.text} value="ct">
                    Context Tokens · up to {maxCharge} CT
                  </option>
                </select>
                <button
                  disabled={busy || (choice === "ct" && !w.available.text)}
                  className={btn}
                  onClick={() =>
                    run(async () => {
                      if (!window.opener || window.opener.closed)
                        throw Error("Reopen this request in Entry.");
                      const draft = await call("/interpret", {
                        ...page,
                        source: choice,
                      });
                      window.opener.postMessage(
                        { kind: "entry-result", draft },
                        origin,
                      );
                      show(undefined);
                      await refresh();
                      window.close();
                    })
                  }
                >
                  {busy ? "Working…" : "Generate draft"}
                </button>
              </section>
            )}
            {!w.unverified && (
              <>
                <section className={card}>
                  <h2 className="text-xl font-semibold">
                    AI payment preferences
                  </h2>
                  <p className="text-sm text-gray-300">
                    Your key uses your provider account and costs 0 CT.{" "}
                    <a href="/workspace/settings" className={link}>
                      Configure keys and models
                    </a>
                    . No automatic fallback or automatic top-ups.
                  </p>
                  <p className="text-sm text-gray-300">
                    Managed text uses GPT-5.4 mini at 1.875 CT per 1,000 input
                    tokens and 11.25 CT per 1,000 output tokens, rounded up per
                    call. A temporary hold covers up to {maxCharge} CT per call.
                    Images cost {imagePrice} CT each. Some tasks require
                    multiple calls.
                  </p>
                  {!w.available.text && (
                    <p className="text-sm text-amber-200">
                      Managed text is awaiting provider configuration.
                    </p>
                  )}
                  <div className="flex flex-wrap gap-3">
                    {(["ct", "personal"] as const).map((source) => (
                      <button
                        className={btn}
                        key={source}
                        disabled={
                          w.unverified ||
                          busy ||
                          (source === "ct" && !w.available.text)
                        }
                        onClick={() =>
                          run(async () => {
                            await call("", { service: "all", source });
                            await refresh();
                            announce(
                              source === "personal"
                                ? "All services use your own keys."
                                : "Available services now use Context Tokens.",
                            );
                          })
                        }
                      >
                        {source === "ct"
                          ? "Use CT for all available services"
                          : "Use my keys everywhere"}
                      </button>
                    ))}
                  </div>
                  {Object.entries(services).map(([k, label]) => {
                    const service = k as Service;
                    return (
                      <label
                        key={k}
                        className="flex justify-between items-center gap-2 border-t border-white/10 pt-3 text-sm"
                      >
                        {label}
                        <select
                          disabled={busy || w.unverified}
                          className="bg-zinc-800 rounded-lg p-2"
                          value={w.prefs[service] ?? "personal"}
                          onChange={(e) => {
                            const source = e.target.value;
                            void run(async () => {
                              await call("", { source, service });
                              await refresh();
                              announce(label + " preference saved.");
                            });
                          }}
                        >
                          <option value="personal">My API key</option>
                          <option
                            disabled={
                              !w.available[k === "images" ? "images" : "text"]
                            }
                            value="ct"
                          >
                            Context Tokens
                          </option>
                        </select>
                      </label>
                    );
                  })}
                </section>
                <section className={card}>
                  <h2 className="text-xl font-semibold">Add credits</h2>
                  <p className="text-sm text-gray-300">
                    One-time purchase in USD. Base rate of 1,000 CT per dollar.{" "}
                    {w.checkout ? "" : "Checkout is currently unavailable."}
                  </p>
                  <div className="flex gap-2 flex-wrap">
                    {Object.entries(packs).map(([code, n]) => (
                      <button
                        key={code}
                        className={btn}
                        disabled={busy || !w.checkout || w.paused}
                        onClick={() => checkout(code)}
                      >
                        ${code} · {n.toLocaleString()} CT
                      </button>
                    ))}
                  </div>
                </section>
                <section className={card}>
                  <h2 className="text-xl font-semibold">
                    Monthly credit plans
                  </h2>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {Object.entries(plans).map(([code, [usd, n]]) => (
                      <div key={code} className={card}>
                        <h3 className="capitalize">
                          {code} · ${usd}/mo
                        </h3>
                        <p>{n.toLocaleString()} CT per month</p>
                        {code === w.plan ? (
                          <p className="text-emerald-300">Current plan</p>
                        ) : (
                          code !== "free" &&
                          !w.active && (
                            <button
                              className={btn}
                              disabled={!w.checkout || busy || w.paused}
                              onClick={() => checkout(code)}
                            >
                              Subscribe
                            </button>
                          )
                        )}
                      </div>
                    ))}
                  </div>
                  {w.customer && (
                    <button
                      className={link}
                      disabled={busy || !w.checkout}
                      onClick={() => checkout("portal")}
                    >
                      Manage billing or cancel
                    </button>
                  )}
                </section>
                <section className={card}>
                  <h2 className="text-xl font-semibold">Recent activity</h2>
                  {w.history.map((h, i) => (
                    <div key={i} className="flex items-center gap-3 text-sm">
                      <time className="text-gray-400">
                        {new Date(h.created).toLocaleDateString()}
                      </time>
                      <span>
                        {Object.hasOwn(services, h.label)
                          ? services[h.label as Service]
                          : h.label}
                      </span>
                      <span className="ml-auto tabular-nums">
                        {h.amount > 0 ? "+" : ""}
                        {h.amount} CT
                      </span>
                    </div>
                  ))}
                </section>
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
