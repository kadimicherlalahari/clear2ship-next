import { NextResponse, type NextRequest } from "next/server";
import { isSandboxId, newSandboxId, SANDBOX_COOKIE } from "@/lib/sandbox-id";

/** Give each new visitor a demo sandbox id (see src/lib/sandbox.ts), visible to the server on this very request. */
export function middleware(req: NextRequest) {
  if (isSandboxId(req.cookies.get(SANDBOX_COOKIE)?.value)) return NextResponse.next();
  const id = newSandboxId();
  req.cookies.set(SANDBOX_COOKIE, id);
  const res = NextResponse.next({ request: { headers: req.headers } });
  res.cookies.set(SANDBOX_COOKIE, id, { path: "/", maxAge: 60 * 60 * 24 * 30, sameSite: "lax", httpOnly: true });
  return res;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|jpg|ico|xlsx|pdf)$).*)"] };
