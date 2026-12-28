"use client";

import { useEffect, useId, useState, type SubmitEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { AlertCircle, ArrowRight, Lock, Mail, Sparkles } from "lucide-react";
import { AtomicaLogo } from "@/components/brand/atomica-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAtomica } from "@/context/atomica-context";
import { normalizeUnknownError } from "@/services/api-client";
import { atomicaBackendClient } from "@/services/atomica-client";
import { enhancementsApi } from "@/lib/enhancements-api";

export default function SignInPage() {
  const router = useRouter();
  const { authStatus, dataMode, completeAuthBootstrap } = useAtomica();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const emailId = useId();
  const passwordId = useId();

  useEffect(() => {
    if (dataMode === "api" && authStatus === "authenticated") {
      router.replace("/");
    }
  }, [authStatus, dataMode, router]);

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    setFieldErrors({});
    setSubmitting(true);

    try {
      const res = await atomicaBackendClient.auth.signIn({
        email: email.trim(),
        password,
      });
      if (res.ok && res.data) {
        await completeAuthBootstrap();
        router.replace("/");
      }
    } catch (err) {
      const normalized = normalizeUnknownError(err);
      setErrorMsg(normalized.message);
      if (normalized.details) {
        setFieldErrors(normalized.details);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="absolute top-5 right-5 sm:top-7 sm:right-7">
        <ThemeToggle variant="icon" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="w-full max-w-md space-y-5"
      >
        {/* Warm Welcome Banner */}
        <div className="blush-gradient-card relative overflow-hidden p-6 text-white">
          <div className="relative z-10 flex items-center gap-3.5">
            <div className="flex size-11 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-xs">
              <AtomicaLogo size={28} />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-white/85 uppercase">
                <Sparkles className="size-3" />
                Atomica
              </div>
              <h1 className="font-editorial text-2xl font-semibold tracking-tight text-white">
                Welcome back
              </h1>
            </div>
          </div>
          <p className="relative z-10 mt-3 text-sm leading-relaxed text-white/90">
            Continue your habits, personal energy tracking, and conversations with Aura.
          </p>
        </div>

        {/* Sign-in Form */}
        <div className="atomica-card p-6 sm:p-7">
          {errorMsg && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor={emailId} className="text-xs font-medium text-foreground">
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id={emailId}
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  aria-invalid={Boolean(fieldErrors.email)}
                  className="h-11 rounded-full bg-muted/45 pl-10"
                />
              </div>
              {fieldErrors.email && (
                <p className="text-xs text-destructive">{fieldErrors.email}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor={passwordId} className="text-xs font-medium text-foreground">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id={passwordId}
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  aria-invalid={Boolean(fieldErrors.password)}
                  className="h-11 rounded-full bg-muted/45 pl-10"
                />
              </div>
              {fieldErrors.password && (
                <p className="text-xs text-destructive">{fieldErrors.password}</p>
              )}
            </div>

            <Button
              type="submit"
              disabled={submitting}
              className="h-11 w-full rounded-full bg-gradient-to-r from-[#FF6B6B] to-[#9B9BCC] text-sm font-semibold text-white shadow-sm hover:opacity-95"
            >
              {submitting ? "Signing in..." : "Sign in"}
              {!submitting && <ArrowRight className="size-4" />}
            </Button>
          </form>
          {notice && <p role="status" className="mt-4 text-center text-xs text-muted-foreground">{notice}</p>}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs">
            <Link href="/forgot-password" className="font-semibold text-atomica-deep-rose hover:underline">Forgot password?</Link>
            <button type="button" className="font-semibold text-atomica-deep-rose hover:underline"
              onClick={async () => {
                if (!email.trim()) { setNotice("Enter your email above first, then resend verification."); return; }
                try { const r = await enhancementsApi.resendVerification(email.trim()); setNotice(r.data?.message ?? "Verification email sent."); }
                catch (err) { setNotice(normalizeUnknownError(err).message); }
              }}>
              Resend verification email
            </button>
          </div>

          <p className="mt-5 text-center text-xs text-muted-foreground">
            New to Atomica?{" "}
            <Link
              href="/signup"
              className="font-semibold text-atomica-deep-rose hover:underline"
            >
              Create your account
            </Link>
          </p>
        </div>
      </motion.div>
    </div>
  );
}
