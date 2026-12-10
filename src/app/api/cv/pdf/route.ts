import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { cvsParaPdf, nombreArchivoCv } from "@/lib/curriculum-server";
import { armarPdfCv } from "@/lib/cv-pdf";

/** GET /api/cv/pdf: «Descargar mi CV», el PDF tal como lo ve administración. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Entrá para descargar tu CV." }, { status: 401 });
  const [cv] = await cvsParaPdf([user.id]);
  if (!cv) return NextResponse.json({ error: "Todavía no terminaste tu CV." }, { status: 404 });
  const pdf = await armarPdfCv([cv], nombreArchivoCv(cv.datos).replace(/\.pdf$/, ""));
  return new NextResponse(Buffer.from(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${nombreArchivoCv(cv.datos)}"`, "Cache-Control": "private, no-store" },
  });
}
