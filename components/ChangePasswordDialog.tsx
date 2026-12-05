"use client";

// 修改密码弹窗：当前密码 + 新密码 + 确认，成功后服务端签发新版本会话（旧设备失效）
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "@/lib/client";

interface Props {
  onClose(): void;
  /** 修改成功（AppShell 负责 toast 与关闭） */
  onSaved(): void;
}

export default function ChangePasswordDialog({ onClose, onSaved }: Props) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const firstRef = useRef<HTMLInputElement>(null);
  useEffect(() => firstRef.current?.focus(), []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (loading) return;
    if (next.length < 6) {
      setError("新密码至少 6 位");
      return;
    }
    if (next !== confirm) {
      setError("两次输入的新密码不一致");
      return;
    }
    setLoading(true);
    setError("");
    try {
      await api("/api/auth/password", {
        method: "PATCH",
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "修改失败");
      setLoading(false);
    }
  }

  const inputCls =
    "w-full rounded-xl border border-border-base bg-background px-4 py-2.5 text-sm outline-none transition-colors focus:border-brand focus:ring-2 focus:ring-brand/20";

  return (
    <div className="fixed inset-0 z-50 bg-black/40" onMouseDown={onClose}>
      <div
        className="mn-pop fixed left-1/2 top-1/2 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border-base bg-surface p-6 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <h2 className="text-base font-semibold">修改密码</h2>
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
          修改后其他设备将自动退出，需重新登录
        </p>
        <form onSubmit={onSubmit} className="mt-4 space-y-3">
          <div>
            <label htmlFor="pw-current" className="mb-1.5 block text-xs font-medium text-muted-foreground">
              当前密码
            </label>
            <input
              ref={firstRef}
              id="pw-current"
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => {
                setCurrent(e.target.value);
                if (error) setError("");
              }}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="pw-new" className="mb-1.5 block text-xs font-medium text-muted-foreground">
              新密码（至少 6 位）
            </label>
            <input
              id="pw-new"
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(e) => {
                setNext(e.target.value);
                if (error) setError("");
              }}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="pw-confirm" className="mb-1.5 block text-xs font-medium text-muted-foreground">
              确认新密码
            </label>
            <input
              id="pw-confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => {
                setConfirm(e.target.value);
                if (error) setError("");
              }}
              className={inputCls}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-500">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-surface-muted px-4 py-2 text-sm font-medium text-foreground transition-opacity hover:opacity-75"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={loading || !current || !next || !confirm}
              className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {loading ? "保存中…" : "确认修改"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
