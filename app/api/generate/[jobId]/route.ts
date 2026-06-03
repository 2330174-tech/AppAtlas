import { NextResponse } from "next/server";
import { jobStore } from "@/lib/jobs/singleton";

export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await params;
  const job = jobStore.get(jobId);
  if (job === undefined) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const totalUsd = job.costs.reduce((sum, c) => sum + c.usd, 0);
  const totalTokens = job.costs.reduce(
    (sum, c) => sum + c.promptTokens + c.completionTokens,
    0,
  );
  const byProvider: Record<string, number> = {};
  for (const c of job.costs) {
    byProvider[c.provider] = (byProvider[c.provider] ?? 0) + c.usd;
  }

  const latencyByStage: Record<string, number> = {};
  for (const s of job.stages) {
    if (s.latencyMs !== undefined) {
      latencyByStage[s.name] = s.latencyMs;
    }
  }

  return NextResponse.json({
    status: job.status,
    error: job.error ?? null,
    appSpec: job.appSpec ?? null,
    intent: job.intent ?? null,
    schema: job.schema ?? null,
    repairLog: job.repairLog,
    stages: job.stages,
    cost: {
      byStage: job.costs,
      totalUsd,
      totalTokens,
      byProvider,
    },
    latencyByStage,
  });
}
