import { NextResponse } from "next/server";
import { getMe } from "@/lib/auth";
import { BasecampError, connection } from "@/lib/basecamp";
import { clientsToMove } from "@/lib/basecamp-announce";

export const maxDuration = 120;

// The Basecamp clients on each imported project, and whether they're in OnSite yet.
export async function GET() {
  const me = await getMe();
  if (me.role !== "owner") return NextResponse.json({ error: "Only the Principal Contractor can import from Basecamp." }, { status: 403 });
  try {
    const conn = await connection();
    if (!conn) return NextResponse.json({ error: "Basecamp isn't connected." }, { status: 400 });
    return NextResponse.json({ projects: await clientsToMove(conn) });
  } catch (e) {
    console.error("Basecamp client list failed:", e);
    return NextResponse.json({ error: e instanceof BasecampError ? e.message : "Couldn't reach Basecamp. Try again." }, { status: 502 });
  }
}
