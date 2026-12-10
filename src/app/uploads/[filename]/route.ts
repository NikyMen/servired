import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", pdf: "application/pdf", mp4: "video/mp4", webm: "video/webm" };

export async function GET(req: Request, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  if (!/^[a-f0-9]{32}\.(jpg|png|webp|gif|pdf|mp4|webm)$/.test(filename)) return new NextResponse("Not found", { status: 404 });
  try {
    const file = await readFile(path.join(process.cwd(), "public", "uploads", filename));
    const ext = filename.split(".").pop()!;
    // Videos: el iPhone no los reproduce si no puede pedir de a pedazos (Range).
    if (ext === "mp4" || ext === "webm") {
      const rango = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
      const base = { "Content-Type": TYPES[ext], "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" };
      if (rango && (rango[1] || rango[2])) {
        const total = file.length;
        let inicio = rango[1] ? Number(rango[1]) : Math.max(total - Number(rango[2]), 0);
        let fin = rango[1] && rango[2] ? Math.min(Number(rango[2]), total - 1) : total - 1;
        if (inicio >= total || inicio > fin) return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
        inicio = Math.max(inicio, 0);
        fin = Math.max(fin, inicio);
        return new NextResponse(file.subarray(inicio, fin + 1), { status: 206, headers: { ...base, "Content-Range": `bytes ${inicio}-${fin}/${total}`, "Content-Length": String(fin - inicio + 1) } });
      }
      return new NextResponse(file, { headers: { ...base, "Content-Length": String(file.length) } });
    }
    return new NextResponse(file, { headers: { "Content-Type": TYPES[ext], "Content-Disposition": ext === "pdf" ? `inline; filename="${filename}"` : "inline", "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}

