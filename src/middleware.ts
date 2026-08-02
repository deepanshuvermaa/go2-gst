import { NextRequest, NextResponse } from "next/server";

const PUBLIC_PATHS = ["/", "/login", "/api/auth/session", "/api/telegram", "/manifest.json", "/sw.js"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Local testing only: DISABLE_AUTH bypasses auth. Hard-gated to non-production
  // so it can NEVER disable auth on a production deploy, even if the flag leaks.
  if (process.env.DISABLE_AUTH === "true" && process.env.NODE_ENV !== "production") {
    return NextResponse.next();
  }

  // Allow public paths and static assets
  if (
    PUBLIC_PATHS.some((p) => pathname === p) ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api/auth") ||
    pathname.match(/\.(ico|png|jpg|svg|woff2?)$/)
  ) {
    return NextResponse.next();
  }

  const session = req.cookies.get("session")?.value;
  if (!session) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
