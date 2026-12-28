"use client";

import { useState, type SubmitEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { enhancementsApi } from "@/lib/enhancements-api";
import { normalizeUnknownError } from "@/services/api-client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const r = await enhancementsApi.forgotPassword(email.trim());
      setMessage(r.data?.message ?? "If an account exists for that email, a password-reset link is on its way.");
    } catch (err) {
      setMessage(normalizeUnknownError(err).message);
    } finally { setSubmitting(false); }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="atomica-card w-full max-w-md space-y-4 p-6 sm:p-7">
        <h1 className="font-editorial text-2xl font-semibold">Forgot your password?</h1>
        <p className="text-sm text-muted-foreground">Enter your email and we will send a secure reset link.</p>
        {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
        <form onSubmit={onSubmit} className="space-y-3">
          <label className="text-xs font-medium" htmlFor="forgot-email">Email address</label>
          <Input id="forgot-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 rounded-full bg-muted/45 px-4" />
          <Button type="submit" disabled={submitting} className="h-11 w-full rounded-full">
            {submitting ? "Sending…" : "Send reset link"}
          </Button>
        </form>
        <p className="text-center text-xs text-muted-foreground">
          Remembered it? <Link href="/signin" className="font-semibold text-atomica-deep-rose hover:underline">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
