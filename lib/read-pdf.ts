import { fitPages, type DocumentPage } from "./document";

const MAX_FILE_BYTES = 20 * 1024 * 1024;

export type ReadPdf = {
  title: string;
  pages: DocumentPage[];
  /** The last page that fits, which is less than pageCount for a long document. */
  lastPage: number;
  pageCount: number;
};

/** Reads a PDF in the visitor's browser. The file itself never leaves the device. */
export async function readPdf(file: File): Promise<ReadPdf> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("This file is larger than 20 MB. Please choose a smaller PDF.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!new TextDecoder("latin1").decode(bytes.subarray(0, 1024)).includes("%PDF-")) {
    throw new Error("This file is not a PDF.");
  }

  const { extractText, getDocumentProxy } = await import("unpdf");
  let texts: string[];
  try {
    const pdf = await getDocumentProxy(bytes);
    texts = (await extractText(pdf, { mergePages: false })).text;
  } catch (error) {
    if (error instanceof Error && error.name === "PasswordException") {
      throw new Error("This PDF is protected by a password. Remove the password and try again.");
    }
    throw new Error("This PDF could not be read. It may be damaged.");
  }

  const { pages, lastPage } = fitPages(texts);
  if (pages.length === 0) {
    throw new Error("No text was found. A scanned PDF holds only pictures of its pages.");
  }
  const title = file.name.replace(/\.pdf$/i, "").trim().slice(0, 120) || "Your PDF";
  return { title, pages, lastPage, pageCount: texts.length };
}
