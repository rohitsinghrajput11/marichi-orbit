import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";
import type { Response } from "express";

export interface CsvColumn<T> {
  key: string;
  header: string;
  value: (row: T) => string | number | boolean | null | undefined;
}

/** Neutralise spreadsheet formula injection (cells starting with = + - @ tab CR). */
function safeCell(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
}

export function toCsv<T>(rows: T[], columns: CsvColumn<T>[]): string {
  return stringify([columns.map((c) => c.header), ...rows.map((r) => columns.map((c) => safeCell(c.value(r))))]);
}

export function sendCsv(res: Response, filename: string, csv: string): void {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
  res.send(csv);
}

export function parseCsv(text: string, maxRows = 2000): Record<string, string>[] {
  const records = parse(text, {
    columns: (header: string[]) => header.map((h) => h.trim()),
    skip_empty_lines: true,
    trim: true,
    bom: true,
    to: maxRows + 1,
  }) as Record<string, string>[];
  return records;
}
