"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { enhancementsApi } from "@/lib/enhancements-api";
import { normalizeUnknownError } from "@/services/api-client";

function VerifyContent() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [message, setMessage] = useState(token ? "Verifying your email…" : "This verification link is missing its token.");
  const [done, setDone] = useState(false);
  const [email, setEmail] = useState("");
  const ran = useRef(false);

  useEffect(() => {
    if (!token || ran.current) return;
    ran.current = true;
    enhancementsApi.verifyEmail(token)
      .then((r) => { setMessage(r.data?.message ?? "Email verified. You can now sign in."); setDone(true); })
      .catch((err) => setMessage(normalizeUnknownError(err).message));
  }, [token]);

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="atomica-card w-full max-w-md space-y-4 p-6 sm:p-7">
        <h1 className="font-editorial text-2xl font-semibold">Verify your email</h1>
        <p role="status" className="text-sm leading-relaxed text-muted-foreground">{message}</p>
        {done ? (
          <Link href="/signin" className="flex h-11 w-full items-center justify-center rounded-full bg-primary text-sm font-medium text-primary-foreground">Sign in</Link>
        ) : (
          <form className="space-y-3" onSubmit={async (e) => {
            e.preventDefault();
            try { const r = await enhancementsApi.resendVerification(email.trim()); setMessage(r.data?.message ?? "Verification email sent."); }
            catch (err) { setMessage(normalizeUnknownError(err).message); }
          }}>
            <label className="text-xs font-medium" htmlFor="resend-email">Email for a new verification link</label>
            <Input id="resend-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 rounded-full bg-muted/45 px-4" />
            <Button type="submit" className="h-11 w-full rounded-full">Resend verification email</Button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return <Suspense fallback={null}><VerifyContent /></Suspense>;
}
