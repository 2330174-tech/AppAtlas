import { NextResponse } from "next/server";
import { z } from "zod";
import { jobStore } from "@/lib/jobs/singleton";
import { runPipeline } from "@/lib/pipeline/pipeline";

export const runtime = "nodejs";

const Body = z.object({ prompt: z.string().min(1) });

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "prompt required" }, { status: 400 });
  }
  const job = jobStore.create(parsed.data.prompt);
  void runPipeline(job.id, jobStore);
  return NextResponse.json({ jobId: job.id });
}
