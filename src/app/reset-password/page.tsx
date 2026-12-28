"use client";

import { Suspense, useState, type SubmitEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { enhancementsApi } from "@/lib/enhancements-api";
import { normalizeUnknownError } from "@/services/api-client";

function ResetContent() {
  const token = useSearchParams().get("token") ?? "";
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(token ? null : "This reset link is missing its token. Request a new one.");
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const r = await enhancementsApi.resetPassword(token, password);
      setMessage(r.data?.message ?? "Password updated. Please sign in.");
      setDone(true);
    } catch (err) {
      setMessage(normalizeUnknownError(err).message);
    } finally { setSubmitting(false); }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="atomica-card w-full max-w-md space-y-4 p-6 sm:p-7">
        <h1 className="font-editorial text-2xl font-semibold">Choose a new password</h1>
        {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
        {done ? (
          <Link href="/signin" className="flex h-11 w-full items-center justify-center rounded-full bg-primary text-sm font-medium text-primary-foreground">Sign in</Link>
        ) : (
          <form onSubmit={onSubmit} className="space-y-3">
            <label className="text-xs font-medium" htmlFor="new-password">New password</label>
            <Input id="new-password" type="password" required minLength={8} autoComplete="new-password"
              value={password} onChange={(e) => setPassword(e.target.value)} className="h-11 rounded-full bg-muted/45 px-4" />
            <Button type="submit" disabled={submitting || !token} className="h-11 w-full rounded-full">
              {submitting ? "Updating…" : "Update password"}
            </Button>
          </form>
        )}
        <p className="text-center text-xs text-muted-foreground">
          Link expired? <Link href="/forgot-password" className="font-semibold text-atomica-deep-rose hover:underline">Request a new reset link</Link>
        </p>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return <Suspense fallback={null}><ResetContent /></Suspense>;
}
