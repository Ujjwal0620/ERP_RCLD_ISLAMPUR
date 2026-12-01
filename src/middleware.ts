import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";

export async function middleware(request: NextRequest) {
  const token=request.cookies.get("rcld_session")?.value;
  if(!token) return NextResponse.redirect(new URL("/login",request.url));
  try {
    const secret=process.env.AUTH_SECRET;
    if(!secret || secret.length<32) throw new Error("Missing session secret");
    await jwtVerify(token,new TextEncoder().encode(secret),{issuer:"rcld-islampur-erp",audience:"rcld-staff",algorithms:["HS256"]});
    return NextResponse.next();
  } catch {
    const response=NextResponse.redirect(new URL("/login",request.url));
    response.cookies.delete("rcld_session");
    return response;
  }
}
export const config={matcher:["/dashboard/:path*","/students/:path*"]};
