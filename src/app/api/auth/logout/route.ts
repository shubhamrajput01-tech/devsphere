import { destroySession, success } from "@/lib/auth";

export async function POST() {
  await destroySession();
  return success({ signedOut: true });
}
