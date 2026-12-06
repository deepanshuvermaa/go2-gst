"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

// Sends unexpected browser errors to the admin console. Only the error message
// and the page path leave the browser; no form data or document contents.
export function ErrorReporter() {
  const pathname = usePathname();
  useEffect(() => {
    let sent = 0;
    const report = (message: string) => {
      if (sent >= 5 || !message) return;
      sent++;
      fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "error", page: pathname, message: message.slice(0, 300) }),
        keepalive: true,
      }).catch(() => undefined);
    };
    const onError = (event: ErrorEvent) => report(event.message);
    const onRejection = (event: PromiseRejectionEvent) => report(event.reason instanceof Error ? event.reason.message : String(event.reason));
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, [pathname]);
  return null;
}
