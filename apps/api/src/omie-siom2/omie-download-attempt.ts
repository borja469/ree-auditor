import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { currentOmieOperationId } from "./omie-operation-context";
import { sanitizeDiagnostic } from "./omie-minimum-interval.service";

export async function recordOmieDownloadAttempt(input: {
  kind: "programas" | "incrementos" | "precios" | "transacciones";
  downloadId: string;
  operationId?: string;
  startedAt: Date;
  outcome: "ERROR" | "EMPTY_PRESERVED" | "KNOWN_NOTICE" | "INTERRUPTED";
  reason?: string;
  previousDownloadAt?: Date | null;
}) {
  const directory = join(process.env.DATA_DIR || "/app/data", "omie-siom2-attempts");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const record = { attemptId: randomUUID(), operationId: input.operationId ?? currentOmieOperationId() ?? null,
    kind: input.kind, downloadId: input.downloadId, startedAt: input.startedAt.toISOString(),
    finishedAt: new Date().toISOString(), outcome: input.outcome,
    reason: input.reason ? sanitizeDiagnostic(input.reason) : null,
    previousDownloadAt: input.previousDownloadAt?.toISOString() ?? null };
  await writeFile(join(directory, `${record.attemptId}.download.json`), JSON.stringify(record), { mode: 0o600 });
  return record;
}
