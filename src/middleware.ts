import { NextRequest, NextResponse } from "next/server";

const PUBLIC_PATHS = ["/", "/login", "/tools", "/support", "/legal/privacy", "/legal/terms", "/legal/refunds", "/api/auth/session", "/api/auth/logout", "/api/experiment", "/api/health", "/api/ready", "/api/telegram", "/api/itr/reminders", "/api/billing/webhook", "/manifest.json", "/sw.js", "/offline.html", "/sitemap.xml", "/robots.txt"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/api/") && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const site = req.headers.get("sec-fetch-site");
    if (site === "cross-site" || site === "same-site") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  // Local testing only: DISABLE_AUTH bypasses auth. Hard-gated to non-production
  // so it can NEVER disable auth on a production deploy, even if the flag leaks.
  if (process.env.DISABLE_AUTH === "true" && process.env.NODE_ENV === "development") {
    return NextResponse.next();
  }

  // Allow public paths and static assets
  if (
    PUBLIC_PATHS.some((p) => pathname === p) || pathname.startsWith("/tools/") ||
    pathname.startsWith("/_next") ||
    (!pathname.startsWith("/api/") && pathname.match(/\.(ico|png|jpe?g|svg|webp|avif|gif|woff2?)$/))
  ) {
    return NextResponse.next();
  }

  const session = req.cookies.get("session")?.value;
  if (!session) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const login = new URL("/login", req.url);
    if (pathname === "/ca") login.searchParams.set("flow", "accountant");
    return NextResponse.redirect(login);
  }

  // Routes read this to enforce per-account feature switches. Always overwrite
  // any client-supplied value.
  const forwarded = new Headers(req.headers);
  forwarded.set("x-go2gst-path", pathname);
  const response = NextResponse.next({ request: { headers: forwarded } });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
