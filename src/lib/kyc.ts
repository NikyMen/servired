import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
const TYPES: Record<string, { ext: string; kind: "image" | "video" | "document"; valid: (b: Buffer) => boolean }> = {
  "image/jpeg": { ext: "jpg", kind: "image", valid: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "image/png": { ext: "png", kind: "image", valid: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  "image/webp": { ext: "webp", kind: "image", valid: (b) => b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP" },
  "video/webm": { ext: "webm", kind: "video", valid: (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 },
  "video/mp4": { ext: "mp4", kind: "video", valid: (b) => b.subarray(4, 8).toString("ascii") === "ftyp" },
  // Solo para matrículas y certificados: el KYC no acepta PDF.
  "application/pdf": { ext: "pdf", kind: "document", valid: (b) => b.subarray(0, 5).toString("ascii") === "%PDF-" },
};

function key() {
  const configured = process.env.KYC_ENCRYPTION_KEY;
  if (configured) {
    const decoded = Buffer.from(configured, /^[a-f0-9]{64}$/i.test(configured) ? "hex" : "base64");
    if (decoded.length === 32) return decoded;
  }
  if (process.env.NODE_ENV === "production") throw new Error("KYC_ENCRYPTION_KEY inválida o ausente.");
  return createHash("sha256").update(process.env.ADMIN_SESSION_SECRET || "servired-dev-kyc").digest();
}

export function encryptKyc(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".");
}

export function decryptKyc(value: string) {
  const [ivText, tagText, encryptedText] = value.split(".");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, "base64url")), decipher.final()]).toString("utf8");
}

export function lookupKyc(value: string) {
  return createHmac("sha256", key()).update(value).digest("hex");
}

export function normalizeDigits(value: string) {
  return value.replace(/\D/g, "");
}

export function validCuil(value: string) {
  const digits = normalizeDigits(value);
  if (!/^\d{11}$/.test(digits)) return false;
  const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const sum = weights.reduce((total, weight, index) => total + Number(digits[index]) * weight, 0);
  let check = 11 - (sum % 11);
  if (check === 11) check = 0;
  if (check === 10) check = 9;
  return check === Number(digits[10]);
}

/** El CUIL lleva el DNI en los dígitos 3 a 10 (con un cero adelante si el DNI tiene 7). */
export function dniFromCuil(cuil: string) {
  return normalizeDigits(cuil).slice(2, 10).replace(/^0/, "");
}

export function validPhone(value: string) {
  return /^\d{8,15}$/.test(normalizeDigits(value));
}

/** CVU y CBU usan los mismos dos dígitos verificadores. */
export function validCvu(value: string) {
  const digits = normalizeDigits(value);
  if (!/^\d{22}$/.test(digits)) return false;
  const check = (part: string, weights: number[]) =>
    (10 - weights.reduce((sum, weight, index) => sum + Number(part[index]) * weight, 0) % 10) % 10;
  return check(digits.slice(0, 7), [7, 1, 3, 9, 7, 1, 3]) === Number(digits[7])
    && check(digits.slice(8, 21), [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3]) === Number(digits[21]);
}

export type PaymentHandle = { handle: string; kind: "cvu" | "alias" };

/**
 * Un solo campo para cobrar. Se decide por la forma de lo que escribieron:
 * 22 dígitos es un CVU o CBU (y ahí los verificadores tienen que dar), y
 * cualquier otra cosa con letras es un alias. Un número suelto que no llega a
 * CVU no pasa por alias: casi siempre es un CVU mal copiado.
 */
export function parsePaymentHandle(raw: string): PaymentHandle | null {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  if (/^[\d\s.-]+$/.test(value)) {
    const digits = normalizeDigits(value);
    return digits.length === 22 && validCvu(digits) ? { handle: digits, kind: "cvu" } : null;
  }
  return /^[a-zA-Z0-9.-]{6,80}$/.test(value) ? { handle: value, kind: "alias" } : null;
}

type ChallengePayload = { u: string; c: string; e: number };

/* Una frase se lee natural en cámara y se compara de un vistazo al revisar; seis
   dígitos sueltos se trababan al decirlos y se confundían al escucharlos. Las
   cuatro listas dan ~96.000 combinaciones, del orden del millón de antes: el
   desafío igual no se apoya en adivinar, sino en la firma y los 10 minutos. */
const SUJETOS = ["el plomero", "la vecina", "mi hermano", "la maestra", "el panadero", "mi abuela", "el cartero", "la doctora", "mi primo", "el jardinero", "la pintora", "el electricista"];
const VERBOS = ["arregla", "pinta", "limpia", "busca", "levanta", "ordena", "revisa", "cambia", "guarda", "mide"];
const OBJETOS = ["la puerta verde", "el techo del fondo", "la mesa de madera", "el portón azul", "la ventana rota", "el piso del patio", "la reja de adelante", "el tanque de agua", "la escalera vieja", "el pasillo largo"];
const CIERRES = ["por la mañana", "antes del almuerzo", "en el patio", "desde el balcón", "con mucha calma", "después de la siesta", "en la vereda", "junto a la puerta"];

function pick(list: string[]) {
  return list[randomInt(0, list.length)];
}

export function createVideoChallenge(userId: string) {
  const frase = `${pick(SUJETOS)} ${pick(VERBOS)} ${pick(OBJETOS)} ${pick(CIERRES)}`;
  const challenge = `Hola ServiRed, ${frase}.`;
  const payload: ChallengePayload = { u: userId, c: challenge, e: Date.now() + 10 * 60 * 1000 };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", key()).update(encoded).digest("base64url");
  return { challenge, token: `${encoded}.${signature}`, expiresAt: new Date(payload.e).toISOString() };
}

function verifiedVideoChallenge(userId: string, challenge: string, token: string): ChallengePayload | null {
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;
  const expected = createHmac("sha256", key()).update(encoded).digest("base64url");
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length || !timingSafeEqual(actualBuffer, expectedBuffer)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as ChallengePayload;
    return payload.u === userId && payload.c === challenge && payload.e > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

export function verifyVideoChallenge(userId: string, challenge: string, token: string) {
  return verifiedVideoChallenge(userId, challenge, token) != null;
}

export function videoChallengeExpiry(userId: string, challenge: string, token: string) {
  const payload = verifiedVideoChallenge(userId, challenge, token);
  return payload ? new Date(payload.e) : null;
}

/* Los archivos privados se guardan cifrados (AES-256-GCM): quien se lleve la
   carpeta o un backup solo encuentra bytes ilegibles. Formato en disco:
   "SRK1" + iv (12) + tag (16) + contenido cifrado. La clave de archivos se
   deriva de KYC_ENCRYPTION_KEY para no reusar la misma que firma y cifra
   los números. Los archivos anteriores a esto siguen en claro hasta que se
   corre `pnpm kyc:cifrar`; mientras tanto se leen igual. */
const FILE_MAGIC = Buffer.from("SRK1", "ascii");

function fileKey() {
  return createHmac("sha256", key()).update("servired-kyc-files-v1").digest();
}

export function isEncryptedFile(data: Buffer) {
  return data.length > FILE_MAGIC.length + 28 && data.subarray(0, FILE_MAGIC.length).equals(FILE_MAGIC);
}

export function encryptFile(data: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", fileKey(), iv);
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([FILE_MAGIC, iv, cipher.getAuthTag(), encrypted]);
}

export function decryptFile(data: Buffer<ArrayBuffer>): Buffer<ArrayBuffer> {
  if (!isEncryptedFile(data)) return data; // archivo viejo, todavía en claro
  const start = FILE_MAGIC.length;
  const decipher = createDecipheriv("aes-256-gcm", fileKey(), data.subarray(start, start + 12));
  decipher.setAuthTag(data.subarray(start + 12, start + 28));
  return Buffer.concat([decipher.update(data.subarray(start + 28)), decipher.final()]);
}

const PRIVATE_FILENAME = /^[a-f0-9]{48}\.(jpg|png|webp|webm|mp4|pdf|doc|docx)$/;

export function privateDir() {
  const directory = path.resolve(process.env.PRIVATE_UPLOAD_DIR || path.join(process.cwd(), "data", "kyc"));
  const publicDirectory = path.resolve(process.cwd(), "public");
  const relativeToPublic = path.relative(publicDirectory, directory);
  if (!relativeToPublic || (!relativeToPublic.startsWith("..") && !path.isAbsolute(relativeToPublic))) {
    throw new Error("PRIVATE_UPLOAD_DIR debe estar fuera de public/.");
  }
  return directory;
}

export async function saveKycDocument(file: File, expected: "image" | "video" = "image") {
  const spec = TYPES[file.type];
  if (!spec || spec.kind !== expected) throw new Error(expected === "video" ? "El video debe ser MP4 o WEBM." : "Solo se aceptan imágenes JPG, PNG o WEBP.");
  const max = expected === "video" ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (!file.size || file.size > max) throw new Error(expected === "video" ? "El video debe pesar hasta 25 MB." : "Cada imagen debe pesar hasta 8 MB.");
  const buffer = Buffer.from(await file.arrayBuffer());
  if (!spec.valid(buffer)) throw new Error(`El ${expected === "video" ? "video" : "archivo"} no coincide con su formato.`);
  const filename = `${randomBytes(24).toString("hex")}.${spec.ext}`;
  await mkdir(privateDir(), { recursive: true });
  await writeFile(path.join(privateDir(), filename), encryptFile(buffer), { flag: "wx" });
  return { filename, mimeType: file.type, size: file.size };
}

/**
 * Matrícula o certificado: imagen o PDF de hasta 8 MB, a la misma carpeta
 * privada que el KYC. Como en el KYC, manda el contenido y no la extensión:
 * un archivo que dice ser PDF y no empieza con "%PDF-" se rechaza.
 */
export async function saveCredentialFile(file: File) {
  const spec = TYPES[file.type];
  if (!spec || (spec.kind !== "image" && spec.kind !== "document")) throw new Error("Subí una foto (JPG, PNG o WEBP) o un PDF.");
  if (!file.size || file.size > MAX_IMAGE_BYTES) throw new Error("El archivo tiene que pesar hasta 8 MB.");
  const buffer = Buffer.from(await file.arrayBuffer());
  if (!spec.valid(buffer)) throw new Error("El archivo no coincide con su formato.");
  const filename = `${randomBytes(24).toString("hex")}.${spec.ext}`;
  await mkdir(privateDir(), { recursive: true });
  await writeFile(path.join(privateDir(), filename), encryptFile(buffer), { flag: "wx" });
  return { filename, mimeType: file.type, size: file.size };
}

export const MAX_CV_BYTES = 5 * 1024 * 1024;

const TIPOS_CV = {
  pdf: { mimeType: "application/pdf", valid: (b: Buffer) => b.subarray(0, 5).toString("ascii") === "%PDF-" },
  // DOCX es un zip; DOC, el formato compuesto viejo de Office.
  docx: { mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", valid: (b: Buffer) => b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04 },
  doc: { mimeType: "application/msword", valid: (b: Buffer) => b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0 },
} as const;

/**
 * El CV propio que adjunta quien arma su CV: un PDF de hasta 5 MB, a la
 * carpeta privada (tiene DNI, dirección y teléfono). Manda el contenido: la
 * extensión elige el formato y los primeros bytes lo confirman. Hasta dic/2026
 * también se aceptaban DOC y DOCX; los que ya se subieron se siguen bajando.
 */
export async function saveCvFile(file: File) {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (ext !== "pdf") throw new Error("Subí tu CV en formato PDF.");
  if (!file.size || file.size > MAX_CV_BYTES) throw new Error("El CV tiene que pesar hasta 5 MB.");
  const tipo = TIPOS_CV[ext as keyof typeof TIPOS_CV];
  const buffer = Buffer.from(await file.arrayBuffer());
  if (!tipo.valid(buffer)) throw new Error("El archivo no coincide con su formato.");
  const filename = `${randomBytes(24).toString("hex")}.${ext}`;
  await mkdir(privateDir(), { recursive: true });
  await writeFile(path.join(privateDir(), filename), encryptFile(buffer), { flag: "wx" });
  return { filename, mimeType: tipo.mimeType, size: file.size, name: file.name.replace(/[^\p{L}\p{N} ._()-]/gu, "").slice(0, 120) || `CV.${ext}` };
}

/** El formato real de un archivo según sus primeros bytes, o null. */
export function formatoPorContenido(mimeType: string, buffer: Buffer) {
  const spec = TYPES[mimeType];
  return spec && spec.valid(buffer) ? spec.kind : null;
}

export async function readKycDocument(filename: string) {
  if (!PRIVATE_FILENAME.test(filename)) throw new Error("Documento inválido.");
  return decryptFile(await readFile(path.join(privateDir(), filename)));
}

/** Elimina un documento privado reemplazado; no falla si ya no existe. */
export async function removeKycDocument(filename: string) {
  if (!PRIVATE_FILENAME.test(filename)) return;
  await unlink(path.join(privateDir(), filename)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") console.error("[kyc] no se pudo eliminar un archivo reemplazado:", error);
  });
}
