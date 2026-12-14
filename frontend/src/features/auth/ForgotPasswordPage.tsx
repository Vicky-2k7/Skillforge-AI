import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { z } from "zod";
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
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetValues>({
    resolver: zodResolver(resetSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = (values: ResetValues) => {
    toast({
      variant: "warning",
      title: "No recovery email was sent",
      description: `The format of ${values.email} is valid, but email recovery is not connected yet.`,
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Reset Password</CardTitle>
        <CardDescription>
          Enter your account email to receive a Supabase recovery link once Phase 2 Auth is active.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="reset-email">Account Email</Label>
            <Input id="reset-email" type="email" placeholder="you@university.edu" {...register("email")} />
            {errors.email ? <p className="text-xs text-danger">{errors.email.message}</p> : null}
          </div>
          <Button type="submit" className="w-full">
            Validate Email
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
