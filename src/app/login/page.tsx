import { LockKeyhole } from "lucide-react";
import { Card } from "@/components/ui/display";
import { EmptyState } from "@/components/ui/feedback";

export const metadata = { title: "Sign in · Ledgerline" };

export default function LoginPage() {
  return (
    <main id="content" className="grid min-h-screen place-items-center p-4">
      <Card className="w-full max-w-md">
        <EmptyState
          icon={LockKeyhole}
          title="Sign-in arrives with hosting"
          help="Ledgerline runs only on this computer for now. Email and passkey sign-in come when it goes online."
        />
      </Card>
    </main>
  );
}
