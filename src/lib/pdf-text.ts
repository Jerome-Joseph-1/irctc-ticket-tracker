import type { TextItem } from "@/providers/types";

async function open(data: ArrayBuffer) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).href;
  return pdfjs.getDocument({ data });
}

/** Positioned text of a PDF, read on the device. `y` grows downwards and pages stack. */
export async function readPdfText(data: ArrayBuffer): Promise<TextItem[]> {
  const task = await open(data);
  const doc = await task.promise;
  const items: TextItem[] = [];
  let top = 0;
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const height = page.getViewport({ scale: 1 }).height;
    for (const item of (await page.getTextContent()).items) {
      if (!("str" in item) || !item.str.trim()) continue;
      items.push({ str: item.str.trim(), x: item.transform[4], y: top + height - item.transform[5], w: item.width });
    }
    top += height;
  }
  await task.destroy();
  return items;
}

/** Draws the first page of a PDF into `canvas`, sharp at `width` CSS pixels wide. */
export async function drawFirstPage(data: ArrayBuffer, canvas: HTMLCanvasElement, width: number) {
  const task = await open(data);
  try {
    const page = await (await task.promise).getPage(1);
    const viewport = page.getViewport({ scale: (width * devicePixelRatio) / page.getViewport({ scale: 1 }).width });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvas, viewport }).promise;
  } finally {
    await task.destroy();
  }
}
