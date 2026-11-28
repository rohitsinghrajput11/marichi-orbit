import ExcelJS from "exceljs";
import type { Response } from "express";
import PDFDocument from "pdfkit";
import { z } from "zod";
import { type Brand, argb, branding, tint } from "../organizations/branding.service.js";
import { toCsv } from "./csv.js";

export const EXPORT_FORMATS = ["csv", "xlsx", "pdf"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];
export type ExportFile = { buffer: Buffer; contentType: string; extension: string };

export const formatQuery = z.object({ format: z.enum(EXPORT_FORMATS).default("csv") });

function text(value: any): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (Array.isArray(value)) return value.map(text).join("; ");
  if (typeof value === "object") return value.name ?? value.toString();
  return String(value);
}

async function toXlsx(title: string, headers: string[], rows: any[][], brand?: Brand) {
  const workbook = new ExcelJS.Workbook();
  if (brand?.name) workbook.company = brand.name;
  const sheet = workbook.addWorksheet(title.replace(/[[\]:*?/\\]/g, " ").slice(0, 31) || "Export");
  sheet.addRow(headers);
  for (const row of rows) sheet.addRow(row.map((v) => (typeof v === "number" || typeof v === "boolean" ? v : text(v))));
  sheet.getRow(1).font = { bold: true, color: brand ? { argb: "FFFFFFFF" } : undefined };
  if (brand) {
    sheet.getRow(1).eachCell((cell) => (cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: argb(brand.color) } }));
    sheet.headerFooter.oddFooter = `&L${brand.name}&R&P / &N`;
  }
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  headers.forEach((header, i) => {
    const longest = Math.max(header.length, ...rows.map((r) => text(r[i]).length));
    sheet.getColumn(i + 1).width = Math.min(60, Math.max(8, longest + 2));
  });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function toPdf(title: string, headers: string[], rows: any[][], brand?: Brand) {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 36 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    const bottom = doc.page.height - doc.page.margins.bottom;
    const cells = rows.map((r) => headers.map((_, i) => text(r[i]).slice(0, 300)));
    const weights = headers.map((h, i) => Math.min(40, Math.max(4, h.length, ...cells.slice(0, 200).map((r) => r[i]!.length))));
    const total = weights.reduce((s, w) => s + w, 0) || 1;
    const widths = weights.map((w) => (w / total) * width);
    const pad = 3;
    const maxHeight = 60;

    const measure = (values: string[], bold = false) => {
      doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(7.5);
      return Math.min(maxHeight, Math.max(...values.map((v, i) => doc.heightOfString(v || " ", { width: widths[i]! - pad * 2 })))) + pad * 2;
    };

    const drawRow = (values: string[], y: number, bold: boolean) => {
      const height = measure(values, bold);
      if (bold) doc.rect(left, y, width, height).fill(brand ? tint(brand.color, 0.82) : "#eeeeee").fillColor("#000000");
      let x = left;
      values.forEach((v, i) => {
        doc.text(v, x + pad, y + pad, { width: widths[i]! - pad * 2, height: height - pad * 2, ellipsis: true });
        x += widths[i]!;
      });
      doc.moveTo(left, y + height).lineTo(left + width, y + height).lineWidth(0.5).strokeColor("#cccccc").stroke();
      return y + height;
    };

    let titleX = left;
    if (brand?.logo) {
      try {
        doc.image(brand.logo, left, doc.page.margins.top - 4, { fit: [90, 26] });
        titleX = left + 100;
      } catch {
        titleX = left;
      }
    }
    doc.font("Helvetica-Bold").fontSize(14).fillColor(brand?.color ?? "#000000").text(title, titleX, doc.page.margins.top);
    doc.fillColor("#000000");
    if (brand?.name) doc.font("Helvetica").fontSize(8).fillColor("#666666").text(brand.name, titleX);
    doc.font("Helvetica").fontSize(8).fillColor("#666666").text(`Generated ${new Date().toISOString().replace("T", " ").slice(0, 16)} UTC · ${rows.length} rows`);
    doc.fillColor("#000000");
    let y = drawRow(headers, doc.y + 8, true);
    for (const values of cells) {
      if (y + measure(values) > bottom) {
        doc.addPage();
        y = drawRow(headers, doc.page.margins.top, true);
      }
      y = drawRow(values, y, false);
    }
    doc.end();
  });
}

export async function buildExport(format: ExportFormat, title: string, headers: string[], rows: any[][], brand?: Brand): Promise<ExportFile> {
  if (format === "xlsx") return { buffer: await toXlsx(title, headers, rows, brand), contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", extension: "xlsx" };
  if (format === "pdf") return { buffer: await toPdf(title, headers, rows, brand), contentType: "application/pdf", extension: "pdf" };
  return { buffer: Buffer.from(toCsv(headers, rows.map((r) => r.map((v) => (v instanceof Date ? v.toISOString() : Array.isArray(v) ? v.join(";") : v))))), contentType: "text/csv; charset=utf-8", extension: "csv" };
}

export function sendExport(res: Response, name: string, file: ExportFile) {
  res.setHeader("Content-Type", file.contentType);
  res.setHeader("Content-Disposition", `attachment; filename="${name}.${file.extension}"`);
  res.send(file.buffer);
}

export async function buildBrandedExport(orgId: any, format: ExportFormat, title: string, headers: string[], rows: any[][]) {
  return buildExport(format, title, headers, rows, format === "csv" ? undefined : await branding(orgId));
}
