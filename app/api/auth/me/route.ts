// 会话续期：已登录时重新签发 Cookie（滑动续期）
// 前端每次打开应用调用一次，活跃用户的 30 天有效期即持续滚动；密码版本不变，旧设备不受影响
import { NextResponse } from "next/server";
import { SESSION_COOKIE, issueSessionToken, requireAuth, sessionCookieOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const denied = await requireAuth();
  if (denied) return denied;
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await issueSessionToken(), sessionCookieOptions());
  return res;
}
