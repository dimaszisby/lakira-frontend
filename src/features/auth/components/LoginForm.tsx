"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "react-hot-toast";

import { APP_NAME } from "@/constants/app";
import { useLoginUserMutation } from "@/features/auth/hooks/login.mutation";
import { hardReplace } from "@/lib/hard-navigate";
import { authRoutes, MEMBERSHIP_ENDED_PARAM, SIGNED_OUT_PARAM } from "@/lib/routes";
import { handleApiError, MEMBERSHIP_ENDED_MESSAGE } from "@/services/api/handleApiError";
import { loginUserSchema } from "@/types/api/zod-user.schema";
import type { LoginRequestDTO } from "@/types/dtos/user.dto";
import { Button } from "@/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui/Card";
import { ErrorMessage } from "@/ui/ErrorMessage";
import { FormField } from "@/ui/FormField";
import { TextField } from "@/ui/TextField";

/** So that a reload does not say it again. */
const dropFromAddress = (param: string) => {
  const url = new URL(window.location.href);
  url.searchParams.delete(param);
  window.history.replaceState(window.history.state, "", url);
};

const LoginForm = () => {
  const searchParams = useSearchParams();
  const returnUrl = searchParams.get("returnUrl");
  const redirectTarget = useMemo(() => authRoutes.afterAuth(returnUrl), [returnUrl]);
  const isSignedOut = searchParams.get(SIGNED_OUT_PARAM) === "1";
  // Kept, because `searchParams` follows the address once the flag is dropped from it.
  const [isMembershipEnded] = useState(() => searchParams.get(MEMBERSHIP_ENDED_PARAM) === "1");

  // Sign-out lands here with a full document load (S-19), which drops the toast
  // it used to show before navigating. The fixed id shows it once under Strict
  // Mode's second effect run; dropping the flag keeps a reload from repeating it.
  useEffect(() => {
    if (!isSignedOut) return;
    toast.success("Logged out successfully", { id: "signed-out" });
    dropFromAddress(SIGNED_OUT_PARAM);
  }, [isSignedOut]);

  useEffect(() => {
    if (isMembershipEnded) dropFromAddress(MEMBERSHIP_ENDED_PARAM);
  }, [isMembershipEnded]);

  const { loginUser, isPending, isSuccess, error } = useLoginUserMutation(
    // Not the router: it may have this address stored as one that leads here, from when the
    // session had ended (#427, ADR-0089).
    () => hardReplace(redirectTarget),
    (err) => {
      console.error("Login Error:", err);
    },
  );

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginRequestDTO>({
    resolver: zodResolver(loginUserSchema.shape.body),
    mode: "onChange",
  });

  const onValid = useCallback(
    async (data: LoginRequestDTO) => {
      try {
        await loginUser(data);
      } catch {
        // Error state is already surfaced via mutation `error` and `onError` callback.
      }
    },
    [loginUser],
  );

  const onInvalid = useCallback((formErrors: typeof errors) => {
    console.warn("Form has errors, preventing submission.", formErrors);
  }, []);

  const handleFormSubmit = useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      event.stopPropagation();

      const submitHandler = handleSubmit(onValid, onInvalid);
      void submitHandler(event);
    },
    [handleSubmit, onValid, onInvalid],
  );

  const serverErrorMsg = useMemo(() => (error ? handleApiError(error).join(", ") : ""), [error]);
  // Success counts too: the form is on the screen until the next page has loaded.
  const isSaving = isPending || isSubmitting || isSuccess;

  return (
    <Card variant="primary" size="md" className="mx-auto w-full max-w-md">
      <CardHeader className="text-center">
        <CardTitle as="h1">Login</CardTitle>
        <CardDescription>Login using your {APP_NAME} Account</CardDescription>
      </CardHeader>

      <CardContent>
        <form method="post" noValidate onSubmit={handleFormSubmit} className="flex flex-col gap-6">
          {isMembershipEnded ? <ErrorMessage message={MEMBERSHIP_ENDED_MESSAGE} /> : null}
          {serverErrorMsg ? <ErrorMessage message={serverErrorMsg} className="mb-2" /> : null}

          {/* Email Field */}
          <FormField invalid={!!errors.email} error={errors.email?.message}>
            <FormField.Label>Email</FormField.Label>
            <FormField.Control>
              <TextField
                placeholder="e.g., john.doe@example.com"
                {...register("email")}
                type="email"
                autoComplete="email"
                invalid={!!errors.email}
                clearable
                required
              />
            </FormField.Control>
          </FormField>

          {/* Password Field */}
          <FormField invalid={!!errors.password} error={errors.password?.message}>
            <FormField.Label>Password</FormField.Label>
            <FormField.Control>
              <TextField
                placeholder="Enter your password"
                {...register("password")}
                autoComplete="current-password"
                invalid={!!errors.password}
                clearable
                required
                type="password"
              />
            </FormField.Control>
          </FormField>

          <Link
            href={authRoutes.forgotPassword()}
            className="self-end text-body2 underline"
            aria-label="Reset your password"
          >
            Forgot your password?
          </Link>

          {/* Submit Button */}
          <Button
            type="submit"
            variant="primary"
            className="mt-4"
            loading={isSaving}
            block
            aria-label="Login"
          >
            {isSaving ? "Logging In..." : "Log in"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
};

export default LoginForm;
