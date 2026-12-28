import { NextResponse } from "next/server";
import { accesoPanel, quienMira } from "@/lib/admin";
import { registrarAcceso } from "@/lib/accesos-documentos";
import { cvsParaPdf, nombreArchivoCv } from "@/lib/curriculum-server";
import { armarPdfCv } from "@/lib/cv-pdf";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/admin/cv/[userId]: el CV de una persona en PDF, para administración
 * o RRHH. Con `?ver=1` se abre en el navegador en vez de bajarse. Solo de quien sigue en «Aceptan dependencia», y queda anotado quién
 * lo descargó, como con los documentos del KYC.
 */
export async function GET(req: Request, { params }: { params: Promise<{ userId: string }> }) {
  const acceso = await accesoPanel();
  if (!acceso) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  const { userId } = await params;
  const persona = await prisma.user.findFirst({ where: { id: userId, ofertasDependencia: true }, select: { id: true } });
  const [cv] = persona ? await cvsParaPdf([persona.id]) : [];
  if (!cv) return NextResponse.json({ error: "Esta persona no tiene un CV terminado." }, { status: 404 });
  await registrarAcceso(req, { source: "cv", documentId: userId, documentKind: "cv_pdf", ownerUserId: userId }, quienMira(acceso));
  const pdf = await armarPdfCv([cv], nombreArchivoCv(cv.datos).replace(/\.pdf$/, ""));
  const modo = new URL(req.url).searchParams.has("ver") ? "inline" : "attachment";
  return new NextResponse(Buffer.from(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `${modo}; filename="${nombreArchivoCv(cv.datos)}"`, "Cache-Control": "private, no-store" },
  });
}
