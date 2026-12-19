import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

// The site is public to read; anything that changes a slip needs the one shared password
// (HTTP Basic Auth, any username). The browser shows its own sign-in box the first time an
// edit asks, then remembers it. Locally SITE_PASSWORD is usually unset, so nothing is checked;
// on Vercel a missing password fails closed, refusing edits rather than opening them to anyone.

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

// POSTs that only refetch scores/stats from ESPN instead of serving the cache: viewing, not editing.
const PUBLIC_POSTS = new Set(["/api/scores", "/api/stats", "/api/stats/nfl", "/api/stats/nba"]);

const challenge = () =>
  new NextResponse("Password required.", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="ptx", charset="UTF-8"' } });

function matches(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function proxy(request: NextRequest) {
  if (READ_METHODS.has(request.method)) return NextResponse.next();
  if (request.method === "POST" && PUBLIC_POSTS.has(request.nextUrl.pathname)) return NextResponse.next();

  const password = process.env.SITE_PASSWORD;
  if (!password) {
    return process.env.VERCEL ? new NextResponse("SITE_PASSWORD is not set, so edits are disabled.", { status: 503 }) : NextResponse.next();
  }

  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Basic ")) return challenge();
  const decoded = Buffer.from(header.slice("Basic ".length), "base64").toString("utf8");
  const given = decoded.slice(decoded.indexOf(":") + 1);
  return matches(given, password) ? NextResponse.next() : challenge();
}

export const config = {
  // Only the API can change anything; pages and assets are plain reads.
  matcher: ["/api/:path*"],
};
