import { jobStore } from "@/lib/jobs/singleton";
import type { JobEvent } from "@/lib/types/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await params;
  const job = jobStore.get(jobId);
  if (job === undefined) {
    return new Response("not found", { status: 404 });
  }

  const headerValue = req.headers.get("last-event-id");
  const lastSeqStart = headerValue !== null ? Number(headerValue) : -1;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      let lastSeq = lastSeqStart;
      let closed = false;
      let heartbeat: ReturnType<typeof setInterval> | undefined;

      const send = (e: JobEvent): void => {
        if (closed) return;
        const chunk = `id: ${e.seq}\nevent: message\ndata: ${JSON.stringify(e)}\n\n`;
        controller.enqueue(encoder.encode(chunk));
        lastSeq = e.seq;
      };

      const cleanupClose = (): void => {
        if (closed) return;
        closed = true;
        if (heartbeat !== undefined) {
          clearInterval(heartbeat);
          heartbeat = undefined;
        }
        try {
          controller.close();
        } catch {
          // Controller may already be closed (e.g. on abort); ignore.
        }
      };

      // Replay any events the client has not yet seen.
      for (const e of jobStore.eventsSince(jobId, lastSeq)) {
        send(e);
      }

      const current = jobStore.get(jobId);
      if (current === undefined || current.status !== "running") {
        // Already finished — all events have been replayed.
        cleanupClose();
        return;
      }

      const unsub = jobStore.subscribe(jobId, (e) => {
        send(e);
        const j = jobStore.get(jobId);
        if (
          e.type === "generation_complete" ||
          (e.type === "stage_failed" && j?.status === "failed")
        ) {
          unsub();
          cleanupClose();
        }
      });

      // Clean up on client disconnect.
      req.signal.addEventListener("abort", () => {
        try {
          unsub();
        } catch {
          // ignore
        }
        cleanupClose();
      });

      // Heartbeat to keep proxies from dropping an idle stream.
      heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(":\n\n"));
        } catch {
          cleanupClose();
        }
      }, 15000);
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    },
  });
}
