import { owner, failure } from "@/lib/wallet/session";
import { verified, WalletError } from "@/lib/wallet/store";
import { billing } from "@/lib/wallet/billing";
/** Payments run in ConteXtube; Studio asks it for a Stripe Checkout or billing-portal address and sends the person there. */
export async function POST(req: Request) {
  try {
    const uid = await owner(req);
    const { code } = await req.json();
    if (typeof code !== "string") throw new WalletError("Invalid offer.");
    if (!(await verified(uid)))
      throw new WalletError("Verify your Studio email to buy Context Tokens.");
    const { url } = await billing<{ url: string }>("checkout", {
      uid,
      verified: true,
      code,
      returnUrl: new URL("/wallet", req.url).href,
    });
    return Response.json({ url });
  } catch (e) {
    return failure(e);
  }
}
