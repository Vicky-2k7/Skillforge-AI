import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Lock, Mail } from "lucide-react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/useToast";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

type LoginValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const { toast } = useToast();
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = (values: LoginValues) => {
    toast({
      variant: "warning",
      title: "No account was signed in",
      description: `The email and password format for ${values.email} is valid, but authentication is not connected yet.`,
    });
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">Sign in to SkillForge AI</CardTitle>
          <Badge variant="secondary" className="font-mono">
            Phase 2 Auth
          </Badge>
        </div>
        <CardDescription>
          Access your subjects, uploaded documents, Socratic tutor, and mastery tracker.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="login-email">Email</Label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-foreground-muted" />
              <Input
                id="login-email"
                type="email"
                placeholder="you@university.edu"
                className="pl-9"
                {...register("email")}
              />
            </div>
            {errors.email ? (
              <p className="text-xs text-danger">{errors.email.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="login-password">Password</Label>
              <Link
                to="/forgot-password"
                className="text-xs text-foreground-secondary hover:text-foreground"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-foreground-muted" />
              <Input
                id="login-password"
                type={showPassword ? "text" : "password"}
                placeholder="Minimum 8 characters"
                className="pl-9 pr-9"
                {...register("password")}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2.5 top-2.5 text-foreground-muted hover:text-foreground"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password ? (
              <p className="text-xs text-danger">{errors.password.message}</p>
            ) : null}
          </div>

          <Button type="submit" className="w-full">
            Sign In
          </Button>
          <p className="text-center text-[10px] leading-relaxed text-foreground-muted">
            Accounts are not connected yet. This form checks your input only; no account is signed in.
          </p>
        </form>

        <p className="mt-4 text-center text-xs text-foreground-secondary">
          New to SkillForge AI?{" "}
          <Link to="/register" className="font-medium text-primary-soft hover:underline">
            Create an account
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
