import { NextResponse, type NextRequest } from "next/server";

/*
 * Fast check only: no session cookie → send to /login. The real check (cookie
 * matches a live session row) happens in requireUser() on every data read.
 */
export function proxy(request: NextRequest) {
  if (!request.cookies.has("ll-session")) {
    const url = new URL("/login", request.url);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Everything except the login page, the cron/OAuth endpoints, Next internals and static files.
  matcher: ["/((?!login|api/cron|api/schwab|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|ico|webp)$).*)"],
};
