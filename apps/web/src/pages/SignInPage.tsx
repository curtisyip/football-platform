import { zodResolver } from "@hookform/resolvers/zod";
import { signInRequestSchema, type SignInRequest } from "@football/schemas";
import { useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { BallMark } from "@/components/BallMark";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { currentUserQuery, safeNextPath, useSignIn } from "@/lib/auth";

/** Email and password sign-in (A1). Accounts are made by hand; there is no sign-up or reset. */
export function SignInPage() {
  const [params] = useSearchParams();
  const next = safeNextPath(params.get("next"));
  const navigate = useNavigate();
  const me = useQuery(currentUserQuery);
  const signIn = useSignIn();
  const form = useForm<SignInRequest>({
    resolver: zodResolver(signInRequestSchema),
    defaultValues: { email: "", password: "" },
  });
  const { errors } = form.formState;

  if (me.data) return <Navigate to={next} replace />;

  const onSubmit = form.handleSubmit((values) =>
    signIn.mutate(values, { onSuccess: () => void navigate(next, { replace: true }) }),
  );

  let failure: string | undefined;
  if (signIn.error) {
    failure =
      signIn.error instanceof ApiError && [401, 429].includes(signIn.error.status)
        ? signIn.error.message
        : "Could not sign in. Check your connection and try again.";
  }

  return (
    // The public site's hero (decision 0017): pitch stripes on deep green, the card on top.
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-[image:var(--stripes),linear-gradient(135deg,var(--deep),var(--primary))] p-4">
      <p className="inline-flex items-center gap-2.5 text-lg font-extrabold text-white">
        <BallMark />
        Tournament organiser
      </p>
      <Card className="w-full max-w-sm shadow-[0_8px_30px_rgb(5_26_15/0.35)]">
        <CardHeader>
          <h1 className="text-2xl font-extrabold tracking-tight">Sign in</h1>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-col gap-4">
            {failure && (
              <Alert variant="destructive">
                <AlertDescription>{failure}</AlertDescription>
              </Alert>
            )}
            <div className="flex flex-col gap-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                inputMode="email"
                aria-invalid={errors.email ? true : undefined}
                aria-describedby={errors.email ? "email-error" : undefined}
                {...form.register("email")}
              />
              {errors.email && (
                <p id="email-error" className="text-sm text-destructive">
                  Enter your email address.
                </p>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                aria-invalid={errors.password ? true : undefined}
                aria-describedby={errors.password ? "password-error" : undefined}
                {...form.register("password")}
              />
              {errors.password && (
                <p id="password-error" className="text-sm text-destructive">
                  Enter your password.
                </p>
              )}
            </div>
            <Button type="submit" disabled={signIn.isPending}>
              {signIn.isPending ? "Signing in…" : "Sign in"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
