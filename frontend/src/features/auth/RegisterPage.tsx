import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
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
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: "", email: "", password: "", confirmPassword: "" },
  });

  const onSubmit = (values: RegisterValues) => {
    toast({
      variant: "warning",
      title: "No account was created",
      description: `The details for ${values.fullName} (${values.email}) are valid, but sign-up is not connected yet.`,
    });
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">Create your SkillForge AI account</CardTitle>
          <Badge variant="secondary" className="font-mono">
            Phase 2 Auth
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
            <Input id="reg-name" placeholder="Aarav Sharma" {...register("fullName")} />
            {errors.fullName ? (
              <p className="text-xs text-danger">{errors.fullName.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-email">Email</Label>
            <Input id="reg-email" type="email" placeholder="you@university.edu" {...register("email")} />
            {errors.email ? (
              <p className="text-xs text-danger">{errors.email.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-password">Password</Label>
            <Input id="reg-password" type="password" placeholder="At least 8 characters" {...register("password")} />
            {errors.password ? (
              <p className="text-xs text-danger">{errors.password.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-confirm">Confirm Password</Label>
            <Input id="reg-confirm" type="password" placeholder="Repeat password" {...register("confirmPassword")} />
            {errors.confirmPassword ? (
              <p className="text-xs text-danger">{errors.confirmPassword.message}</p>
            ) : null}
          </div>

          <Button type="submit" className="w-full">
            Create Account
          </Button>
          <p className="text-center text-[10px] leading-relaxed text-foreground-muted">
            Sign-up needs the backend. No account is created and no password is stored.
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
