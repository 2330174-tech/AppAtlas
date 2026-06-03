import { NextResponse } from "next/server";
import { z } from "zod";
import { jobStore } from "@/lib/jobs/singleton";
import { repairStage } from "@/lib/repair/repair";
import { RepairLogger } from "@/lib/repair/log";
import { getRegistry } from "@/lib/integrations/registry";

export const runtime = "nodejs";

const Body = z.object({
  stage: z.enum(["intent", "schema", "appspec"]),
  errorHint: z.string().optional(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await params;
  const job = jobStore.get(jobId);
  if (job === undefined) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }
  const body = parsed.data;

  const storedOutput =
    body.stage === "intent"
      ? job.intent
      : body.stage === "schema"
        ? job.schema
        : job.appSpec;

  if (storedOutput === undefined) {
    return NextResponse.json(
      { error: "no output for stage" },
      { status: 404 },
    );
  }

  const logger = new RepairLogger();
  const result = repairStage({
    stage: body.stage,
    raw: storedOutput,
    schema: job.schema,
    registry: getRegistry(),
    logger,
  });

  return NextResponse.json({
    stage: body.stage,
    outcome: result.outcome,
    value: result.value,
    remainingErrors: result.remainingErrors ?? [],
    repairLog: logger.entries(),
    errorHint: body.errorHint ?? null,
  });
}
