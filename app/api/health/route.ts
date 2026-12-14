import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/lib/turso";

export async function GET() {
  return NextResponse.json({ ok: true, databaseConfigured: isDatabaseConfigured });
}
