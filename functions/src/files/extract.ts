import ExcelJS from "exceljs";
import JSZip from "jszip";
import mammoth from "mammoth";
import Papa from "papaparse";
// pdf-parse's index.js runs a debug routine under ESM; import the library file directly.
// @ts-ignore - no types for the deep import
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import type { Attachment } from "../ai/types.js";

export interface Extracted {
  kind: "pdf" | "docx" | "xlsx" | "csv" | "pptx" | "image" | "text";
  pages: { page: number | null; section?: string; text: string }[];
  /** binary attachment to forward to a vision-capable model (images, scanned PDFs) */
  attachment?: Attachment;
  warnings: string[];
}

export const ALLOWED_TYPES: Record<string, string[]> = {
  pdf: ["application/pdf"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  csv: ["text/csv", "application/vnd.ms-excel"],
  jpg: ["image/jpeg"], jpeg: ["image/jpeg"], png: ["image/png"],
  txt: ["text/plain"], md: ["text/markdown", "text/plain"],
};
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

/** Validates by extension + magic bytes (spec:ch33 파일 업로드 검증). */
export function validateUpload(name: string, buf: Buffer): { ext: string } {
  const ext = (name.split(".").pop() ?? "").toLowerCase();
  if (!ALLOWED_TYPES[ext]) throw Object.assign(new Error(`지원하지 않는 파일 형식입니다: .${ext} (PDF, PPTX, DOCX, XLSX, CSV, JPG, PNG, TXT, MD 지원)`), { status: 400 });
  if (buf.length > MAX_UPLOAD_BYTES) throw Object.assign(new Error("파일 크기는 20MB 이하여야 합니다."), { status: 400 });
  const head = buf.subarray(0, 8);
  const isZip = head[0] === 0x50 && head[1] === 0x4b;
  const ok =
    ext === "pdf" ? head.toString("latin1", 0, 5) === "%PDF-" :
    ["docx", "xlsx", "pptx"].includes(ext) ? isZip :
    ext === "png" ? head[0] === 0x89 && head.toString("latin1", 1, 4) === "PNG" :
    ext === "jpg" || ext === "jpeg" ? head[0] === 0xff && head[1] === 0xd8 :
    !buf.subarray(0, 2048).includes(0); // text files: no NUL bytes
  if (!ok) throw Object.assign(new Error("파일 내용이 확장자와 일치하지 않습니다. 파일을 확인하세요."), { status: 400 });
  return { ext };
}

export async function extractFile(name: string, buf: Buffer): Promise<Extracted> {
  const { ext } = validateUpload(name, buf);
  const warnings: string[] = [];
  switch (ext) {
    case "pdf": {
      const pages: string[] = [];
      await pdfParse(buf, {
        pagerender: async (pageData: any) => {
          const tc = await pageData.getTextContent();
          let last: number | undefined; let text = "";
          for (const item of tc.items) { if (last !== undefined && last !== item.transform[5]) text += "\n"; else if (text) text += " "; text += item.str; last = item.transform[5]; }
          pages.push(text);
          return text;
        },
      });
      const total = pages.join("").replace(/\s/g, "").length;
      if (total < 50) {
        warnings.push("PDF에서 텍스트를 거의 추출하지 못했습니다(스캔 이미지 가능성). 원본 PDF를 AI 모델에 직접 전달하여 분석합니다.");
        return { kind: "pdf", pages: [], attachment: { mimeType: "application/pdf", dataBase64: buf.toString("base64"), name }, warnings };
      }
      return { kind: "pdf", pages: pages.map((t, i) => ({ page: i + 1, text: t })), warnings };
    }
    case "docx": {
      const r = await mammoth.extractRawText({ buffer: buf });
      return { kind: "docx", pages: [{ page: null, text: r.value }], warnings };
    }
    case "xlsx": {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf as any);
      const pages: Extracted["pages"] = [];
      wb.eachSheet((ws) => {
        const rows: string[] = [];
        ws.eachRow((row) => {
          const vals = (row.values as any[]).slice(1).map((v) => (v && typeof v === "object" ? (v.text ?? v.result ?? JSON.stringify(v)) : v ?? "")).map(String);
          if (vals.some((v) => v.trim())) rows.push(vals.join(" | "));
        });
        pages.push({ page: null, section: ws.name, text: rows.join("\n") });
      });
      return { kind: "xlsx", pages, warnings };
    }
    case "csv": {
      const r = Papa.parse<string[]>(buf.toString("utf8").replace(/^﻿/, ""), { skipEmptyLines: true });
      return { kind: "csv", pages: [{ page: null, text: r.data.map((row) => row.join(" | ")).join("\n") }], warnings };
    }
    case "pptx": {
      const zip = await JSZip.loadAsync(buf);
      const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))
        .sort((a, b) => Number(a.match(/\d+/g)!.pop()) - Number(b.match(/\d+/g)!.pop()));
      const pages: Extracted["pages"] = [];
      for (const [i, f] of slides.entries()) {
        const xml = await zip.files[f].async("string");
        const paras = xml.split(/<\/a:p>/).map((p) => [...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => decodeXml(m[1])).join("")).filter(Boolean);
        const notesFile = `ppt/notesSlides/notesSlide${f.match(/\d+/g)!.pop()}.xml`;
        let notes = "";
        if (zip.files[notesFile]) notes = [...(await zip.files[notesFile].async("string")).matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => decodeXml(m[1])).join(" ");
        pages.push({ page: i + 1, text: paras.join("\n") + (notes ? `\n[발표자 노트] ${notes}` : "") });
      }
      return { kind: "pptx", pages, warnings };
    }
    case "png": case "jpg": case "jpeg":
      return { kind: "image", pages: [], attachment: { mimeType: ext === "png" ? "image/png" : "image/jpeg", dataBase64: buf.toString("base64"), name }, warnings: ["이미지 파일은 비전 지원 AI 모델로 내용을 인식합니다."] };
    default:
      return { kind: "text", pages: [{ page: null, text: buf.toString("utf8") }], warnings };
  }
}

function decodeXml(s: string) {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

export function joinPages(ex: Extracted, max = 60000): string {
  const s = ex.pages.map((p) => `${p.page ? `[p.${p.page}] ` : ""}${p.section ? `[${p.section}] ` : ""}${p.text}`).join("\n\n");
  return s.length > max ? s.slice(0, max) : s;
}
