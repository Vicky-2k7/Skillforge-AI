import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import { appConfig } from "@/app/config";
import { useAuth } from "@/app/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/useToast";

const resetSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
});

type ResetValues = z.infer<typeof resetSchema>;

export function ForgotPasswordPage() {
  const { toast } = useToast();
  const { requestPasswordReset } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetValues>({
    resolver: zodResolver(resetSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = async (values: ResetValues) => {
    if (!appConfig.isAuthConfigured) {
      toast({
        variant: "warning",
        title: "No recovery email was sent",
        description: `The format of ${values.email} is valid, but email recovery is not configured.`,
      });
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    setNotice(null);
    try {
      setNotice(await requestPasswordReset(values.email));
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Recovery request failed. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Reset Password</CardTitle>
        <CardDescription>
          Enter your account email to receive a Supabase recovery link.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="reset-email">Account Email</Label>
            <Input
              id="reset-email"
              type="email"
              placeholder="you@university.edu"
              autoComplete="email"
              {...register("email")}
            />
            {errors.email ? <p className="text-xs text-danger">{errors.email.message}</p> : null}
          </div>

          {submitError ? (
            <div
              role="alert"
              className="rounded-lg border border-danger/25 bg-danger/5 px-3.5 py-2.5 text-xs leading-relaxed text-danger"
            >
              {submitError}
            </div>
          ) : null}

          {notice ? (
            <div
              role="status"
              className="rounded-lg border border-teal/25 bg-teal/5 px-3.5 py-2.5 text-xs leading-relaxed text-foreground-secondary"
            >
              {notice}
            </div>
          ) : null}

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? "Sending…" : "Send recovery link"}
          </Button>
        </form>
        <p className="mt-4 text-center text-xs text-foreground-secondary">
          <Link to="/login" className="text-primary-soft hover:underline">
            Return to Sign In
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
