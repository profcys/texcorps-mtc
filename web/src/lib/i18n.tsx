import { createContext, useContext, useState, type ReactNode } from "react";
import type { Locale } from "@shared/constants";

type Ctx = { locale: Locale; setLocale: (l: Locale) => void; t: (ko: string, en?: string) => string; L: (o: { ko: string; en?: string } | undefined) => string };
const I18n = createContext<Ctx>(null as any);

/** Korean is the default; English toggle (spec ch32.1). Strings are inlined as t("한국어", "English"). */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, set] = useState<Locale>(() => { try { return (localStorage.getItem("locale") as Locale) || "ko"; } catch { return "ko"; } });
  const setLocale = (l: Locale) => { set(l); try { localStorage.setItem("locale", l); } catch { /* ignore */ } document.documentElement.lang = l; };
  const t = (ko: string, en?: string) => (locale === "en" && en ? en : ko);
  const L = (o: { ko: string; en?: string } | undefined) => (o ? (locale === "en" && o.en ? o.en : o.ko) : "");
  return <I18n.Provider value={{ locale, setLocale, t, L }}>{children}</I18n.Provider>;
}
export const useI18n = () => useContext(I18n);
