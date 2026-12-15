"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { Banner } from "@/components/ui/feedback";
import { setupOwner, signIn, type AuthState } from "./actions";

export function LoginForm({ mode }: { mode: "setup" | "signin" }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(mode === "setup" ? setupOwner : signIn, {});
  return (
    <form suppressHydrationWarning action={action} className="flex flex-col gap-4">
      <Input label="Email" name="email" type="email" autoComplete="email" required defaultValue={state.email} />
      <Input
        label="Password"
        name="password"
        type="password"
        required
        minLength={mode === "setup" ? 12 : undefined}
        autoComplete={mode === "setup" ? "new-password" : "current-password"}
        hint={mode === "setup" ? "At least 12 characters. A password manager makes this easy." : undefined}
      />
      {mode === "setup" && <Input label="Password again" name="confirm" type="password" required autoComplete="new-password" />}
      <div aria-live="polite">{state.error && <Banner tone="danger">{state.error}</Banner>}</div>
      <Button type="submit" loading={pending}>
        {mode === "setup" ? "Create my login" : "Sign in"}
      </Button>
    </form>
  );
}
