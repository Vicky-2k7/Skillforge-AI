import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { appConfig } from "@/app/config";
import { useAuth } from "@/app/auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/useToast";

const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, "Full name must be at least 2 characters.").max(100),
    email: z.string().trim().email("Enter a valid email address."),
    password: z.string().min(8, "Password must be at least 8 characters."),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

type RegisterValues = z.infer<typeof registerSchema>;

export function RegisterPage() {
  const { toast } = useToast();
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: "", email: "", password: "", confirmPassword: "" },
  });

  const onSubmit = async (values: RegisterValues) => {
    if (!appConfig.isAuthConfigured) {
      toast({
        variant: "warning",
        title: "No account was created",
        description: `The details for ${values.fullName} (${values.email}) are valid, but sign-up is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to connect it.`,
      });
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    setNotice(null);
    try {
      const result = await signUp(values.email, values.password, values.fullName);
      if (result.session) {
        navigate("/dashboard", { replace: true });
      } else {
        setNotice(result.message);
      }
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Sign up failed. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">Create your SkillForge AI account</CardTitle>
          <Badge variant="secondary" className="font-mono">
            {appConfig.isAuthConfigured ? "Supabase Auth" : "Local mode"}
          </Badge>
        </div>
        <CardDescription>
          Build a personalized study workspace grounded in your own course materials.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-3.5">
          <div className="space-y-1.5">
            <Label htmlFor="reg-name">Full Name</Label>
            <Input id="reg-name" placeholder="Aarav Sharma" autoComplete="name" {...register("fullName")} />
            {errors.fullName ? (
              <p className="text-xs text-danger">{errors.fullName.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-email">Email</Label>
            <Input
              id="reg-email"
              type="email"
              placeholder="you@university.edu"
              autoComplete="email"
              {...register("email")}
            />
            {errors.email ? (
              <p className="text-xs text-danger">{errors.email.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-password">Password</Label>
            <Input
              id="reg-password"
              type="password"
              placeholder="At least 8 characters"
              autoComplete="new-password"
              {...register("password")}
            />
            {errors.password ? (
              <p className="text-xs text-danger">{errors.password.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-confirm">Confirm Password</Label>
            <Input
              id="reg-confirm"
              type="password"
              placeholder="Repeat password"
              autoComplete="new-password"
              {...register("confirmPassword")}
            />
            {errors.confirmPassword ? (
              <p className="text-xs text-danger">{errors.confirmPassword.message}</p>
            ) : null}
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
            {submitting ? "Creating account…" : "Create Account"}
          </Button>
          <p className="text-center text-[10px] leading-relaxed text-foreground-muted">
            {appConfig.isAuthConfigured
              ? "If email confirmation is enabled in your Supabase project, confirm your address before signing in."
              : "Authentication is not configured. No account is created and no password is stored."}
          </p>
        </form>

        <p className="mt-4 text-center text-xs text-foreground-secondary">
          Already have an account?{" "}
          <Link to="/login" className="font-medium text-primary-soft hover:underline">
            Sign in
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
