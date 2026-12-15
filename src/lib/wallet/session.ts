import { auth } from "@/lib/auth-config";
import { WalletError } from "./store";
export async function owner(req: Request) {
  if (
    req.method !== "GET" &&
    (req.headers.get("origin") !== new URL(req.url).origin ||
      !req.headers.get("content-type")?.startsWith("application/json"))
  )
    throw new WalletError("Use the Studio wallet.");
  const uid = (await auth())?.user?.id;
  if (!uid) throw new WalletError("Sign in to Studio.");
  return uid;
}
export function failure(e: unknown) {
  return Response.json(
    {
      error:
        e instanceof WalletError
          ? e.message
          : "Request failed. Check your settings and try again.",
    },
    { status: e instanceof WalletError ? 402 : 503 },
  );
}
