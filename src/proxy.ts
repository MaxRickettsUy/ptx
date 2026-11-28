import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

// The whole site, API routes included, sits behind one shared password (HTTP Basic Auth; any
// username). Locally SITE_PASSWORD is usually unset, so nothing is checked. On Vercel a missing
// password fails closed rather than publishing the board and its edit routes to anyone.

const challenge = () =>
  new NextResponse("Password required.", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="ptx", charset="UTF-8"' } });

function matches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function proxy(request: NextRequest) {
  const password = process.env.SITE_PASSWORD;
  if (!password) {
    return process.env.VERCEL ? new NextResponse("SITE_PASSWORD is not set for this deployment.", { status: 503 }) : NextResponse.next();
  }

  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Basic ")) return challenge();
  const decoded = Buffer.from(header.slice("Basic ".length), "base64").toString("utf8");
  const given = decoded.slice(decoded.indexOf(":") + 1);
  return matches(given, password) ? NextResponse.next() : challenge();
}

export const config = {
  // Static build output and the team logos aren't private; everything else, API routes included, is.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|team-logos/).*)"],
};
