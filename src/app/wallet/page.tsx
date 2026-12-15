import { auth } from "@/lib/auth-config";
import { redirect } from "next/navigation";
import Wallet from "./Wallet";
export default async function Page() {
  if (!(await auth())?.user?.id) redirect("/auth/signin?callbackUrl=/wallet");
  return <Wallet />;
}
