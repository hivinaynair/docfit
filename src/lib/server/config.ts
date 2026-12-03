/** App-wide limits and settings. Values come from env vars with safe defaults. */
function int(name: string, fallback: number): number {
  const v = parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(v) && v >= 0 ? v : fallback;
}

export const config = {
  /** Largest spreadsheet or template we accept, in bytes. */
  maxUploadBytes: int("DOCFIT_MAX_UPLOAD_BYTES", 10 * 1024 * 1024),
  /** Free exports per user per calendar month (UTC). Generating and previewing are always free. */
  freeExportsPerMonth: int("DOCFIT_FREE_EXPORTS_PER_MONTH", 20),
  /** Projects not used for this many days are deleted by the daily cron. */
  retentionDays: int("DOCFIT_RETENTION_DAYS", 30),
  /** Documents filled and rendered at the same time inside a job. */
  renderBatchSize: int("DOCFIT_RENDER_BATCH_SIZE", 6),
  /** Most students (rows) one project can have. */
  maxRows: int("DOCFIT_MAX_ROWS", 2000),
};
