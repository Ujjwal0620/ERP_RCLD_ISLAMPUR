import { NextResponse } from "next/server";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { requireUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET() {
  try {
    await requireUser();
    const directory = path.join(process.cwd(), "public", "assets", "icardtemplates");
    const entries = await readdir(directory, { withFileTypes: true });
    const items = entries
      .filter(entry => entry.isFile() && /\.(jpe?g|png)$/i.test(entry.name))
      .map(entry => ({ filename: entry.name, name: entry.name.replace(/\.[^.]+$/, "") }))
      .sort((a, b) => a.filename.localeCompare(b.filename, undefined, { numeric: true, sensitivity: "base" }));
    return NextResponse.json({ items });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return NextResponse.json({ error: message === "UNAUTHENTICATED" ? "Authentication required." : "Unable to list ID card templates." }, { status: message === "UNAUTHENTICATED" ? 401 : 500 });
  }
}
