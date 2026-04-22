import { getConfig } from "./db";

const MISTRAL_BASE_URL = "https://api.mistral.ai";

export interface OCRResult {
  markdown: string;
  pages: number;
}

export async function processPDFWithOCR(file: File): Promise<OCRResult> {
  const apiKey = getConfig("mistral_api_key");
  if (!apiKey) {
    throw new Error("No se encontró la API key de Mistral. Configurá una primero.");
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("purpose", "ocr");

  const uploadRes = await fetch(`${MISTRAL_BASE_URL}/v1/files`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: formData,
  });

  if (!uploadRes.ok) {
    const error = await uploadRes.text();
    throw new Error(`Error subiendo archivo a Mistral: ${uploadRes.status} - ${error}`);
  }

  const uploadData = await uploadRes.json() as { id: string };
  const fileId = uploadData.id;

  const ocrRes = await fetch(`${MISTRAL_BASE_URL}/v1/ocr`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "mistral-ocr-latest",
      document: {
        file_id: fileId,
      },
      include_image_base64: false,
    }),
  });

  if (!ocrRes.ok) {
    const error = await ocrRes.text();
    throw new Error(`Error procesando OCR: ${ocrRes.status} - ${error}`);
  }

  const ocrData = await ocrRes.json() as {
    pages: Array<{ markdown: string; page_number: number }>;
  };

  const markdown = ocrData.pages
    .sort((a, b) => a.page_number - b.page_number)
    .map((p) => p.markdown)
    .join("\n\n---\n\n");

  try {
    await fetch(`${MISTRAL_BASE_URL}/v1/files/${fileId}`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    });
  } catch {
    // Ignore cleanup errors
  }

  return {
    markdown,
    pages: ocrData.pages.length,
  };
}
