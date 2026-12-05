// 认证：单用户密码 + HMAC 会话 Cookie
// 密码体系：环境变量 MOLINOTES_PASSWORD 是「恢复密码」（永远可用，忘记应用密码时用它登录）；
// 应用内修改密码后，哈希存入数据库（app_settings），环境变量身份降级为恢复密钥。
// 会话令牌 v2 = `${passwordVersion}.${issuedAt}.${签名}`：改密 bump 版本使旧设备全部失效，
// issuedAt 支撑滑动续期（活跃用户打开应用即续 30 天）。
import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSetting, setSetting } from "./db";

const scrypt = promisify(scryptCb) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>;

export const SESSION_COOKIE = "mn_session";
// 生产环境必须显式配置恢复密码（防止漏配时静默回退到弱密码）；本地开发保留默认便于调试
const PASSWORD =
  process.env.MOLINOTES_PASSWORD || (process.env.NODE_ENV === "production" ? "" : "moli123");
const SECRET = process.env.MOLINOTES_SECRET || `molinotes::${PASSWORD}`;
const TOKEN_TTL = 60 * 60 * 24 * 30; // 30 天

const SCRYPT_KEYLEN = 64;

/** 服务端是否已正确配置恢复密码 */
export function isPasswordConfigured(): boolean {
  return PASSWORD.length > 0;
}

// ---------- 密码校验（DB 哈希优先，环境变量兜底 = 恢复密码） ----------

async function verifyHash(input: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, hashHex] = stored.split(":");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  try {
    const derived = await scrypt(input, Buffer.from(saltHex, "hex"), SCRYPT_KEYLEN);
    const expected = Buffer.from(hashHex, "hex");
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/** 登录校验双通道：应用密码（DB 哈希）或恢复密码（环境变量）任一匹配即通过。
 * 忘记应用密码时，用 Vercel 面板里的 MOLINOTES_PASSWORD 登录，再进应用改新密码即可完成找回 */
export async function checkPassword(input: string): Promise<boolean> {
  const value = input ?? "";
  const stored = await getSetting("password_hash");
  if (stored && (await verifyHash(value, stored))) return true;
  if (!PASSWORD) return false;
  const a = Buffer.from(value);
  const b = Buffer.from(PASSWORD);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** 修改密码：写入 scrypt 哈希 + 会话版本 +1（所有旧设备登录态失效）。调用方需先校验当前密码 */
export async function updatePassword(newPassword: string): Promise<void> {
  const salt = randomBytes(16);
  const derived = await scrypt(newPassword, salt, SCRYPT_KEYLEN);
  await setSetting("password_hash", `scrypt:${salt.toString("hex")}:${derived.toString("hex")}`);
  const v = await passwordVersion();
  await setSetting("pw_version", String(v + 1));
}

// ---------- 会话令牌（版本 + 签发时间 + HMAC） ----------

async function passwordVersion(): Promise<number> {
  const raw = await getSetting("pw_version");
  const v = raw ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(v) && v > 0 ? v : 1;
}

function sign(version: number, issuedAt: number): string {
  return createHmac("sha256", SECRET)
    .update(`molinotes-session-v2:${version}:${issuedAt}`)
    .digest("hex");
}

/** 签发新会话令牌（登录 / 改密 / 滑动续期共用） */
export async function issueSessionToken(): Promise<string> {
  const v = await passwordVersion();
  const issuedAt = Math.floor(Date.now() / 1000);
  return `${v}.${issuedAt}.${sign(v, issuedAt)}`;
}

/** 解析并校验令牌：签名正确且未过 30 天有效期时返回会话信息，否则 null */
function parseSession(value: string | undefined | null): { version: number; issuedAt: number } | null {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [vRaw, atRaw, sig] = parts;
  const version = Number.parseInt(vRaw, 10);
  const issuedAt = Number.parseInt(atRaw, 10);
  if (!Number.isFinite(version) || !Number.isFinite(issuedAt)) return null;
  const expected = sign(version, issuedAt);
  if (sig.length !== expected.length) return null;
  if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  if (issuedAt + TOKEN_TTL < Math.floor(Date.now() / 1000)) return null;
  return { version, issuedAt };
}

/** 校验 Cookie 值：签名、有效期、密码版本三者全部匹配才算已登录 */
export async function isAuthed(value: string | undefined | null): Promise<boolean> {
  const session = parseSession(value);
  if (!session) return false;
  return session.version === (await passwordVersion());
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: TOKEN_TTL,
    // 生产环境（https）开启 Secure，本地 http 调试保持 false
    secure: process.env.NODE_ENV === "production",
  };
}

/** API 路由守卫：未登录时返回 401 响应，已登录返回 null */
export async function requireAuth(): Promise<NextResponse | null> {
  const store = await cookies();
  if (!(await isAuthed(store.get(SESSION_COOKIE)?.value))) {
    return NextResponse.json({ error: "未登录或会话已过期" }, { status: 401 });
  }
  return null;
}
