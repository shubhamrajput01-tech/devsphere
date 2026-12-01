import { requireUser, success } from "@/lib/auth";
import { recommendProblems } from "@/lib/recommend";

export async function GET(request: Request) {
  const user = await requireUser();
  const limit = Math.min(20, Number(new URL(request.url).searchParams.get("limit") || 8));
  return success(await recommendProblems(user.id, limit));
}
