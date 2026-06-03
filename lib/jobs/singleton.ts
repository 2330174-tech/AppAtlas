import { JobStore } from "./store";

const g = globalThis as unknown as { __jobStore?: JobStore };
export const jobStore = g.__jobStore ?? (g.__jobStore = new JobStore());
