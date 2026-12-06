import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

// Someone already signed in goes straight to their workspace.
export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  if (await getCurrentUser()) redirect("/dashboard");
  return children;
}
