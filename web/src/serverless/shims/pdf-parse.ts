/** pdf-parse replacement built on pdf.js (browser). Same call shape as pdf-parse with a pagerender option. */
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
(pdfjs as any).GlobalWorkerOptions.workerSrc = workerUrl;

export default async function pdfParse(buf: Uint8Array, opts: { pagerender?: (p: any) => Promise<string> } = {}) {
  const doc = await (pdfjs as any).getDocument({ data: new Uint8Array(buf) }).promise;
  const texts: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    if (opts.pagerender) texts.push(await opts.pagerender({ getTextContent: () => page.getTextContent() }));
    else texts.push((await page.getTextContent()).items.map((i: any) => i.str).join(" "));
  }
  return { numpages: doc.numPages, text: texts.join("\n\n") };
}
