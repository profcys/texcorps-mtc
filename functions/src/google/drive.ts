/**
 * Google Drive / Docs / Sheets integration using the signed-in user's OAuth access token
 * (scope: https://www.googleapis.com/auth/drive.file). Files are created in the user's own Drive.
 */
const DRIVE = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";

export class GoogleApiError extends Error { constructor(public status: number, message: string) { super(message); } }

async function g(token: string, url: string, init: RequestInit = {}) {
  const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  if (!r.ok) {
    const body = await r.text();
    if (r.status === 401) throw new GoogleApiError(401, "Google 인증이 만료되었습니다. 'Google 계정 다시 연결'을 누른 뒤 다시 시도하세요.");
    if (r.status === 403) throw new GoogleApiError(403, `Google Drive 권한이 없습니다. Drive API 사용 설정과 drive.file 권한을 확인하세요. (${body.slice(0, 200)})`);
    if (r.status === 404) throw new GoogleApiError(404, "Google 파일을 찾을 수 없거나 앱에 접근 권한이 없습니다. Google Picker로 파일을 선택하세요.");
    throw new GoogleApiError(r.status, `Google API 오류(${r.status}): ${body.slice(0, 200)}`);
  }
  return r;
}

function multipart(meta: Record<string, unknown>, body: Buffer | string, mime: string) {
  const boundary = "texcorps" + Math.random().toString(36).slice(2);
  const head = Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`);
  const tail = Buffer.from(`\r\n--${boundary}--`);
  return { body: Buffer.concat([head, Buffer.isBuffer(body) ? body : Buffer.from(body, "utf8"), tail]), type: `multipart/related; boundary=${boundary}` };
}

/** Reads a Google Docs / Sheets / Slides file selected via Google Picker (spec:ch6.2). */
export async function readGoogleFile(token: string, fileId: string): Promise<{ name: string; mimeType: string; text: string }> {
  if (!/^[A-Za-z0-9_-]{10,}$/.test(fileId)) throw new GoogleApiError(400, "올바르지 않은 Google 파일 ID입니다.");
  const meta = await (await g(token, `${DRIVE}/files/${fileId}?fields=name,mimeType&supportsAllDrives=true`)).json() as { name: string; mimeType: string };
  const exportMime =
    meta.mimeType === "application/vnd.google-apps.spreadsheet" ? "text/csv" :
    meta.mimeType === "application/vnd.google-apps.document" || meta.mimeType === "application/vnd.google-apps.presentation" ? "text/plain" : null;
  if (!exportMime) throw new GoogleApiError(400, `Google Docs, Sheets, Slides 파일만 가져올 수 있습니다 (현재: ${meta.mimeType}).`);
  const text = await (await g(token, `${DRIVE}/files/${fileId}/export?mimeType=${encodeURIComponent(exportMime)}`)).text();
  return { name: meta.name, mimeType: meta.mimeType, text };
}

export async function ensureFolder(token: string, name: string): Promise<string> {
  const q = encodeURIComponent(`name='${name.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const found = await (await g(token, `${DRIVE}/files?q=${q}&fields=files(id)`)).json() as { files: { id: string }[] };
  if (found.files[0]) return found.files[0].id;
  const created = await (await g(token, `${DRIVE}/files`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder" }) })).json() as { id: string };
  return created.id;
}

/** Creates a Google Doc by converting HTML (Drive import), returns doc id + link (spec:ch27.1 Google Docs 생성). */
export async function createDocFromHtml(token: string, name: string, html: string, folderId?: string) {
  const m = multipart({ name, mimeType: "application/vnd.google-apps.document", ...(folderId ? { parents: [folderId] } : {}) }, html, "text/html; charset=UTF-8");
  const r = await (await g(token, `${UPLOAD}/files?uploadType=multipart&fields=id,webViewLink`, { method: "POST", headers: { "Content-Type": m.type }, body: m.body })).json() as { id: string; webViewLink: string };
  return r;
}

export async function exportPdf(token: string, fileId: string): Promise<Buffer> {
  const r = await g(token, `${DRIVE}/files/${fileId}/export?mimeType=application/pdf`);
  return Buffer.from(await r.arrayBuffer());
}

export async function uploadFile(token: string, name: string, mime: string, data: Buffer, folderId?: string) {
  const m = multipart({ name, ...(folderId ? { parents: [folderId] } : {}) }, data, mime);
  return await (await g(token, `${UPLOAD}/files?uploadType=multipart&fields=id,webViewLink`, { method: "POST", headers: { "Content-Type": m.type }, body: m.body })).json() as { id: string; webViewLink: string };
}

/** Creates a Google Sheet from CSV (statistics export → Looker Studio source, spec:ch4.1). */
export async function createSheetFromCsv(token: string, name: string, csv: string, folderId?: string) {
  const m = multipart({ name, mimeType: "application/vnd.google-apps.spreadsheet", ...(folderId ? { parents: [folderId] } : {}) }, "﻿" + csv, "text/csv; charset=UTF-8");
  return await (await g(token, `${UPLOAD}/files?uploadType=multipart&fields=id,webViewLink`, { method: "POST", headers: { "Content-Type": m.type }, body: m.body })).json() as { id: string; webViewLink: string };
}
