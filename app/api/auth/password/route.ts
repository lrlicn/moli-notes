// 修改密码：校验当前密码 → DB 写入新哈希 + 会话版本 +1
// 版本递增使所有旧设备登录态失效；当前设备签发新版本 Cookie 保持登录
// 环境变量 MOLINOTES_PASSWORD 不受影响，身份是「恢复密码」，忘记应用密码时仍可登录
import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, checkPassword, issueSessionToken, requireAuth, sessionCookieOptions, updatePassword } from "@/lib/auth";

export const dynamic = "force-dynamic";

const MIN_LEN = 6;
const MAX_LEN = 128;

export async function PATCH(req: NextRequest) {
  const denied = await requireAuth();
  if (denied) return denied;
  let currentPassword = "";
  let newPassword = "";
  try {
    const body = await req.json();
    currentPassword = typeof body?.currentPassword === "string" ? body.currentPassword : "";
    newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
  } catch {
    return NextResponse.json({ error: "请求格式错误" }, { status: 400 });
  }
  if (!(await checkPassword(currentPassword))) {
    return NextResponse.json({ error: "当前密码错误" }, { status: 400 });
  }
  if (newPassword.length < MIN_LEN || newPassword.length > MAX_LEN) {
    return NextResponse.json({ error: `新密码长度需在 ${MIN_LEN}~${MAX_LEN} 位之间` }, { status: 400 });
  }
  await updatePassword(newPassword);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await issueSessionToken(), sessionCookieOptions());
  return res;
}
