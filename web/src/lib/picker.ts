import { connectGoogle, getGoogleToken } from "./auth";

declare global { interface Window { gapi?: any; google?: any } }
const KEY = import.meta.env.VITE_GOOGLE_PICKER_API_KEY;
const APP_ID = import.meta.env.VITE_GOOGLE_APP_ID;
export const pickerAvailable = Boolean(KEY && APP_ID);

function load(src: string) {
  return new Promise<void>((ok, fail) => {
    if (document.querySelector(`script[src="${src}"]`)) return ok();
    const s = document.createElement("script"); s.src = src; s.onload = () => ok(); s.onerror = () => fail(new Error("Google Picker 로드 실패")); document.head.appendChild(s);
  });
}

/** Opens Google Picker for Docs/Sheets/Slides/PDF. With drive.file scope the picked file becomes readable by the app. */
export async function pickGoogleFile(): Promise<{ id: string; name: string; mimeType: string } | null> {
  if (!pickerAvailable) throw new Error("Google Picker 설정(VITE_GOOGLE_PICKER_API_KEY, VITE_GOOGLE_APP_ID)이 필요합니다.");
  const token = getGoogleToken() ?? (await connectGoogle());
  if (!token) throw new Error("Google 계정 연결이 필요합니다.");
  await load("https://apis.google.com/js/api.js");
  await new Promise<void>((ok) => window.gapi.load("picker", { callback: ok }));
  return new Promise((resolve) => {
    const g = window.google.picker;
    const view = new g.DocsView().setIncludeFolders(false).setMimeTypes("application/vnd.google-apps.document,application/vnd.google-apps.spreadsheet,application/vnd.google-apps.presentation,application/pdf");
    const picker = new g.PickerBuilder().setAppId(APP_ID).setOAuthToken(token).setDeveloperKey(KEY).addView(view).setLocale("ko")
      .setCallback((d: any) => {
        if (d.action === g.Action.PICKED) { const f = d.docs[0]; resolve({ id: f.id, name: f.name, mimeType: f.mimeType }); }
        else if (d.action === g.Action.CANCEL) resolve(null);
      }).build();
    picker.setVisible(true);
  });
}
