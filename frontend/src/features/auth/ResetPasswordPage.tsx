import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { useAuth } from "@/app/auth";
import { appConfig } from "@/app/config";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const resetSchema = z.object({
  password: z.string().min(8, "Use at least 8 characters."),
  confirmPassword: z.string().min(8, "Confirm the new password."),
}).refine((values) => values.password === values.confirmPassword, {
  message: "The passwords do not match.",
  path: ["confirmPassword"],
});

type ResetValues = z.infer<typeof resetSchema>;

export function ResetPasswordPage() {
  const { completePasswordReset } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm<ResetValues>({
    resolver: zodResolver(resetSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  const submit = async (values: ResetValues) => {
    setSubmitting(true);
    setError(null);
    try {
      await completePasswordReset(values.password);
      navigate("/login", { replace: true, state: { notice: "Your password was updated. Sign in with the new password." } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The password could not be updated.");
    } finally {
      setSubmitting(false);
    }
  };

  return <Card>
    <CardHeader>
      <CardTitle className="text-base">Choose a new password</CardTitle>
      <CardDescription>Use the recovery link from your email, then set a new password for your account.</CardDescription>
    </CardHeader>
    <CardContent>
      {!appConfig.isAuthConfigured ? <div role="status" className="mb-4 rounded-lg border border-warning/25 bg-warning/5 px-3.5 py-2.5 text-xs leading-relaxed text-warning">Supabase Auth is not configured here. The recovery link cannot be applied in local mode.</div> : null}
      {error ? <div role="alert" className="mb-4 rounded-lg border border-danger/25 bg-danger/5 px-3.5 py-2.5 text-xs leading-relaxed text-danger">{error}</div> : null}
      <form onSubmit={handleSubmit(submit)} noValidate className="space-y-4">
        <div className="space-y-1.5"><Label htmlFor="new-password">New password</Label><Input id="new-password" type="password" autoComplete="new-password" {...register("password")} />{errors.password ? <p className="text-xs text-danger">{errors.password.message}</p> : null}</div>
        <div className="space-y-1.5"><Label htmlFor="confirm-new-password">Confirm new password</Label><Input id="confirm-new-password" type="password" autoComplete="new-password" {...register("confirmPassword")} />{errors.confirmPassword ? <p className="text-xs text-danger">{errors.confirmPassword.message}</p> : null}</div>
        <Button type="submit" className="w-full" disabled={submitting || !appConfig.isAuthConfigured}>{submitting ? "Updating password…" : "Update password"}</Button>
      </form>
      <p className="mt-4 text-center text-xs text-foreground-secondary"><Link to="/forgot-password" className="text-primary-soft hover:underline">Request a new recovery link</Link></p>
    </CardContent>
  </Card>;
}
