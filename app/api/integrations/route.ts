import { NextResponse } from "next/server";
import { getRegistry } from "@/lib/integrations/registry";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(getRegistry());
}
