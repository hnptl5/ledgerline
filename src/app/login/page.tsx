import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Brand, Credit } from "@/components/shell/nav";
import { Card, Skeleton } from "@/components/ui/display";
import { getUser } from "@/lib/auth/session";
import { hasAnyUser } from "@/lib/auth/users";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in · Ledgerline" };

async function LoginBody() {
  if (await getUser()) redirect("/");
  const setup = !(await hasAnyUser());
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl text-fg">{setup ? "Set up your login" : "Sign in"}</h1>
        <p className="text-sm text-muted">
          {setup
            ? "This is the first visit, so you're creating the only login for this journal. Sign-up closes after this."
            : "Your journal, your trades. Signed-in sessions last 30 days."}
        </p>
      </div>
      <LoginForm mode={setup ? "setup" : "signin"} />
    </>
  );
}

export default function LoginPage() {
  return (
    <main id="content" className="grid min-h-screen place-items-center p-4">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <Brand />
        <Card className="flex flex-col gap-5">
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <LoginBody />
          </Suspense>
        </Card>
        <Credit className="text-center" />
      </div>
    </main>
  );
}
