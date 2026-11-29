// server.ts
import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// src/utils/dates.ts
var DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
function isValidCalendarDate(dateStr) {
  const match = DATE_PATTERN.exec(dateStr.trim());
  if (!match) {
    return false;
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return utcDate.getUTCFullYear() === year && utcDate.getUTCMonth() === month - 1 && utcDate.getUTCDate() === day;
}

// src/utils/money.ts
var MAX_AMOUNT_SEN = 1e8;
function parseRinggitToSen(raw) {
  const cleaned = raw.trim().replace(/^RM\s*/i, "").replace(/,/g, "");
  if (!cleaned) {
    return null;
  }
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) {
    return null;
  }
  const ringgitPart = Number.parseInt(match[1], 10);
  const senPart = match[2] ? Number.parseInt(match[2].padEnd(2, "0"), 10) : 0;
  if (!Number.isSafeInteger(ringgitPart) || !Number.isSafeInteger(senPart)) {
    return null;
  }
  const totalSen = ringgitPart * 100 + senPart;
  if (!Number.isSafeInteger(totalSen) || totalSen > MAX_AMOUNT_SEN) {
    return null;
  }
  return totalSen;
}
function formatSenToInputValue(sen) {
  const safeSen = Number.isFinite(sen) ? Math.max(0, Math.round(sen)) : 0;
  const ringgit = Math.floor(safeSen / 100);
  const remainderSen = safeSen % 100;
  return `${ringgit}.${String(remainderSen).padStart(2, "0")}`;
}

// src/server/pdfPages.ts
import { createCanvas } from "@napi-rs/canvas";
var MAX_PDF_PAGES = 4;
var PdfReadError = class extends Error {
};
async function renderPdfPages(bytes) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loading = getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: true,
    disableFontFace: true,
    stopAtErrors: true,
    verbosity: 0
  });
  try {
    const pdf = await loading.promise;
    if (pdf.numPages < 1 || pdf.numPages > MAX_PDF_PAGES) {
      throw new PdfReadError(`PDF receipts must have 1 to ${MAX_PDF_PAGES} pages.`);
    }
    const images = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const unscaled = page.getViewport({ scale: 1 });
      const scale = Math.min(3, 1800 / Math.max(unscaled.width, unscaled.height));
      const viewport = page.getViewport({ scale });
      const canvas = createCanvas(Math.max(1, Math.ceil(viewport.width)), Math.max(1, Math.ceil(viewport.height)));
      const context = canvas.getContext("2d");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, viewport }).promise;
      images.push(canvas.toBuffer("image/png"));
      page.cleanup();
    }
    return images;
  } catch (error) {
    if (error instanceof PdfReadError) throw error;
    throw new PdfReadError("The PDF could not be read. Try a different PDF or enter it manually.");
  } finally {
    await loading.destroy();
  }
}

// src/server/receiptScan.ts
var MAX_RECEIPT_BYTES = 8 * 1024 * 1024;
var REVIEW_FIELDS = ["Merchant", "Transaction date", "Final amount", "Payment method", "Line items"];
var PAYMENT_METHODS = ["Cash", "Card", "DuitNow", "Other", "Unknown"];
var receiptSchema = {
  type: "object",
  properties: {
    merchant: { type: ["string", "null"] },
    transactionDate: { type: ["string", "null"] },
    finalTotalMyr: { type: ["string", "null"] },
    paymentMethod: { type: ["string", "null"] },
    lineItems: {
      type: "array",
      maxItems: 50,
      items: {
        type: "object",
        properties: {
          description: { type: "string" },
          quantity: { type: ["number", "null"] },
          unitPriceMyr: { type: ["string", "null"] }
        },
        required: ["description", "quantity", "unitPriceMyr"]
      }
    },
    reviewFields: { type: "array", maxItems: 5, items: { type: "string", enum: REVIEW_FIELDS } }
  },
  required: ["merchant", "transactionDate", "finalTotalMyr", "paymentMethod", "lineItems", "reviewFields"]
};
var receiptPrompt = `Read the shop receipt image and return only JSON matching the schema. If multiple images are provided, they are PDF pages in order and belong to one receipt.
merchant: printed shop name, or null if unreadable.
transactionDate: printed date as YYYY-MM-DD only when unambiguous, otherwise null.
finalTotalMyr: the printed FINAL amount paid as a decimal MYR string such as "48.00", or null. Do not use the subtotal or add up line items; taxes and discounts may change the final amount.
paymentMethod: Cash, Card, DuitNow, Other, or null; use null unless visible text proves it.
lineItems: visible purchased items with description, quantity, and unitPriceMyr. Use null for an unreadable quantity or unit price. Do not invent items.
reviewFields: a short list of names from Merchant, Transaction date, Final amount, Payment method, Line items ONLY when that field is uncertain or unreadable. If all visible values are clear, use an empty list.
For a blank, unreadable, or non-receipt image, use null for fields and [] for lineItems. Never guess.`;
var transferReviewFields = ["Recipient", "Transaction date", "Amount", "Payment method", "Purpose"];
var transferSchema = {
  type: "object",
  properties: {
    recipient: { type: ["string", "null"] },
    transactionDate: { type: ["string", "null"] },
    amountMyr: { type: ["string", "null"] },
    paymentMethod: { type: ["string", "null"] },
    reviewFields: { type: "array", maxItems: 5, items: { type: "string", enum: transferReviewFields } }
  },
  required: ["recipient", "transactionDate", "amountMyr", "paymentMethod", "reviewFields"]
};
var transferPrompt = `Read this Maybank DuitNow transfer slip and return only JSON matching the schema. If multiple images are provided, they are PDF pages in order and belong to one slip.
recipient: the displayed recipient name only, or null. Never include an account number, phone number, transfer reference, or transaction ID.
transactionDate: the displayed transfer date as YYYY-MM-DD only if unambiguous, otherwise null.
amountMyr: the displayed transferred amount as a decimal MYR string such as "12.00", or null. Do not infer the purpose or a group bill amount.
paymentMethod: DuitNow only if the slip visibly says DuitNow; otherwise null.
reviewFields: include only uncertain or unreadable fields from Recipient, Transaction date, Amount, Payment method, Purpose. Always include Purpose because the student must describe what the payment was for.
For a blank, unreadable, or non-transfer image, use null fields. Ignore account numbers, transfer references, and any other identifiers. Never guess.`;
var ScanError = class extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
};
function isPng(bytes) {
  return bytes.length >= 45 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && bytes.toString("ascii", 12, 16) === "IHDR" && bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0 && bytes.toString("ascii", bytes.length - 8, bytes.length - 4) === "IEND";
}
function isJpeg(bytes) {
  return bytes.length > 64 && bytes[0] === 255 && bytes[1] === 216 && bytes[bytes.length - 2] === 255 && bytes[bytes.length - 1] === 217;
}
function validateReceiptImage(bytes, mimeType) {
  if (!["image/jpeg", "image/png", "application/pdf"].includes(mimeType)) {
    throw new ScanError(415, "Choose a JPEG, PNG, or PDF file.");
  }
  if (bytes.length === 0 || bytes.length > MAX_RECEIPT_BYTES) {
    throw new ScanError(413, "File must be between 1 byte and 8 MB.");
  }
  if (mimeType === "application/pdf") {
    if (bytes.toString("ascii", 0, 5) !== "%PDF-") {
      throw new ScanError(422, "The PDF could not be read. Try a different PDF or enter it manually.");
    }
  } else if (!(mimeType === "image/png" ? isPng(bytes) : isJpeg(bytes))) {
    throw new ScanError(422, "The image could not be read. Try a clear JPEG or PNG photo.");
  }
}
function textOrNull(value, maxLength) {
  if (value === null) return null;
  if (typeof value !== "string") throw new ScanError(502, "The scanner returned invalid receipt data. Please try again.");
  return value.trim().slice(0, maxLength) || null;
}
function validateModelDraft(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ScanError(502, "The scanner returned invalid receipt data. Please try again.");
  }
  const data = raw;
  if (!Array.isArray(data.lineItems) || !Array.isArray(data.reviewFields)) {
    throw new ScanError(502, "The scanner returned invalid receipt data. Please try again.");
  }
  const review = /* @__PURE__ */ new Set();
  for (const field of data.reviewFields) {
    if (typeof field === "string" && REVIEW_FIELDS.includes(field)) review.add(field);
  }
  const merchant = textOrNull(data.merchant, 120);
  if (!merchant) review.add("Merchant");
  const dateText = textOrNull(data.transactionDate, 30);
  const transactionDate = dateText && isValidCalendarDate(dateText) ? dateText : null;
  if (!transactionDate) review.add("Transaction date");
  const totalText = textOrNull(data.finalTotalMyr, 30);
  const totalSen = totalText === null ? null : parseRinggitToSen(totalText);
  const finalTotalMyr = totalSen !== null && totalSen > 0 ? formatSenToInputValue(totalSen) : null;
  if (!finalTotalMyr) review.add("Final amount");
  const methodText = textOrNull(data.paymentMethod, 30);
  const normalizedMethod = methodText ? PAYMENT_METHODS.find((method) => method.toLowerCase() === methodText.toLowerCase()) : null;
  const paymentMethod = normalizedMethod ?? null;
  if (!paymentMethod || paymentMethod === "Unknown") review.add("Payment method");
  const lineItems = [];
  if (data.lineItems.length > 50) review.add("Line items");
  for (const item of data.lineItems.slice(0, 50)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      review.add("Line items");
      continue;
    }
    const row = item;
    const description = textOrNull(row.description, 120);
    if (!description) {
      review.add("Line items");
      continue;
    }
    const quantity = typeof row.quantity === "number" && Number.isFinite(row.quantity) && row.quantity > 0 && row.quantity <= 1e4 ? row.quantity : null;
    const priceText = textOrNull(row.unitPriceMyr, 30);
    const priceSen = priceText === null ? null : parseRinggitToSen(priceText);
    if (quantity === null || priceSen === null) review.add("Line items");
    lineItems.push({ description, quantity, unitPriceMyr: priceSen === null ? null : formatSenToInputValue(priceSen) });
  }
  if (!merchant && !transactionDate && !finalTotalMyr) {
    throw new ScanError(422, "The receipt text could not be read. Try a clearer photo or enter it manually.");
  }
  return { kind: "receipt", merchant, transactionDate, finalTotalMyr, paymentMethod, lineItems, reviewFields: [...review].slice(0, 5) };
}
function validateTransferDraft(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ScanError(502, "The scanner returned invalid transfer data. Please try again.");
  }
  const data = raw;
  if (!Array.isArray(data.reviewFields)) {
    throw new ScanError(502, "The scanner returned invalid transfer data. Please try again.");
  }
  const review = /* @__PURE__ */ new Set();
  for (const field of data.reviewFields) {
    if (typeof field === "string" && transferReviewFields.includes(field)) review.add(field);
  }
  review.add("Purpose");
  const recipientText = textOrNull(data.recipient, 120);
  const merchant = recipientText && !/\d{5,}|account|reference|transaction\s*id/i.test(recipientText) ? recipientText : null;
  if (!merchant) review.add("Recipient");
  const dateText = textOrNull(data.transactionDate, 30);
  const transactionDate = dateText && isValidCalendarDate(dateText) ? dateText : null;
  if (!transactionDate) review.add("Transaction date");
  const amountText = textOrNull(data.amountMyr, 30);
  const amountSen = amountText === null ? null : parseRinggitToSen(amountText);
  const finalTotalMyr = amountSen !== null && amountSen > 0 ? formatSenToInputValue(amountSen) : null;
  if (!finalTotalMyr) review.add("Amount");
  const methodText = textOrNull(data.paymentMethod, 30);
  const paymentMethod = methodText?.toLowerCase() === "duitnow" ? "DuitNow" : null;
  if (!paymentMethod) review.add("Payment method");
  if (!merchant && !transactionDate && !finalTotalMyr) {
    throw new ScanError(422, "The transfer slip could not be read. Try a clearer image or enter it manually.");
  }
  return {
    kind: "transfer",
    merchant,
    transactionDate,
    finalTotalMyr,
    paymentMethod,
    lineItems: [],
    reviewFields: [...review].slice(0, 5)
  };
}
async function scanReceipt(bytes, mimeType, kind = "receipt") {
  validateReceiptImage(bytes, mimeType);
  let images;
  try {
    images = mimeType === "application/pdf" ? await renderPdfPages(bytes) : [bytes];
  } catch (error) {
    if (error instanceof PdfReadError) throw new ScanError(422, error.message);
    throw error;
  }
  const model = process.env.OLLAMA_VISION_MODEL?.trim() || "qwen2.5vl:3b";
  const baseUrl = process.env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434";
  const timeoutMs = Number(process.env.OLLAMA_SCAN_TIMEOUT_MS) || 12e4;
  let response;
  try {
    response = await fetch(new URL("/api/chat", baseUrl), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: kind === "transfer" ? transferPrompt : receiptPrompt, images: images.map((image) => image.toString("base64")) }],
        format: kind === "transfer" ? transferSchema : receiptSchema,
        stream: false,
        options: { temperature: 0, num_predict: 4096 }
      }),
      signal: AbortSignal.timeout(Math.max(1e3, Math.min(timeoutMs, 3e5)))
    });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new ScanError(504, "Scanning timed out. Try again with a smaller file or a faster model.");
    }
    throw new ScanError(503, "Ollama is unavailable. Start Ollama and check OLLAMA_BASE_URL.");
  }
  if (!response.ok) {
    throw new ScanError(503, `The Ollama model ${model} is unavailable or could not read the image. Check that it is installed and supports vision.`);
  }
  let output;
  try {
    const envelope = await response.json();
    output = JSON.parse(String(envelope.message?.content ?? ""));
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new ScanError(504, "Scanning timed out. Try again with a smaller file or a faster model.");
    }
    throw new ScanError(502, "The scanner returned unreadable data. Try a clearer photo or enter it manually.");
  }
  return { draft: kind === "transfer" ? validateTransferDraft(output) : validateModelDraft(output), model };
}
async function receiptScanHandler(req, res) {
  try {
    const bytes = req.body;
    if (!Buffer.isBuffer(bytes)) throw new ScanError(415, "Choose a JPEG, PNG, or PDF file.");
    const kind = req.query.kind === void 0 ? "receipt" : req.query.kind;
    if (kind !== "receipt" && kind !== "transfer") throw new ScanError(400, "Choose receipt or transfer slip scanning.");
    const result = await scanReceipt(bytes, req.headers["content-type"]?.split(";")[0] ?? "", kind);
    res.json(result);
  } catch (error) {
    const scanError = error instanceof ScanError ? error : new ScanError(500, "Receipt scanning failed. Please try again.");
    res.status(scanError.status).json({ error: scanError.message });
  }
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3e3;
  const isProd = process.env.NODE_ENV === "production";
  app.use(express.json({ limit: "2mb" }));
  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      service: "student-expense-tracker",
      scannerModel: process.env.OLLAMA_VISION_MODEL?.trim() || "qwen2.5vl:3b"
    });
  });
  app.post(
    "/api/receipts/scan",
    express.raw({ type: () => true, limit: MAX_RECEIPT_BYTES }),
    receiptScanHandler
  );
  app.use((error, req, res, next) => {
    if (req.path === "/api/receipts/scan" && error && typeof error === "object" && "type" in error && error.type === "entity.too.large") {
      res.status(413).json({ error: "Receipt file must be 8 MB or smaller." });
      return;
    }
    next(error);
  });
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found" });
  });
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexPath = path.join(distDir, "index.html");
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send("Build output not found.");
      }
    });
  }
  app.listen(port, "0.0.0.0", () => {
    console.log(`Student Expense Tracker server listening on http://0.0.0.0:${port}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
