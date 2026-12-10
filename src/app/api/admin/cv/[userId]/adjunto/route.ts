import { NextResponse } from "next/server";
import { accesoPanel, quienMira } from "@/lib/admin";
import { registrarAcceso } from "@/lib/accesos-documentos";
import { readKycDocument } from "@/lib/kyc";
import { prisma } from "@/lib/prisma";

/** GET /api/admin/cv/[userId]/adjunto: el CV propio que subió la persona. */
export async function GET(req: Request, { params }: { params: Promise<{ userId: string }> }) {
  const acceso = await accesoPanel();
  if (!acceso) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  const { userId } = await params;
  const cv = await prisma.curriculum.findFirst({ where: { userId, user: { ofertasDependencia: true } }, select: { adjunto: true, adjuntoNombre: true, adjuntoTipo: true } });
  if (!cv?.adjunto) return NextResponse.json({ error: "No subió un CV propio." }, { status: 404 });
  try {
    await registrarAcceso(req, { source: "cv", documentId: userId, documentKind: "cv_adjunto", ownerUserId: userId }, quienMira(acceso));
    const data = await readKycDocument(cv.adjunto);
    const nombre = (cv.adjuntoNombre || `CV.${cv.adjunto.split(".").pop()}`).replace(/["\\]/g, "");
    return new NextResponse(data, {
      headers: {
        "Content-Type": cv.adjuntoTipo || "application/octet-stream",
        "Content-Length": String(data.length),
        "Content-Disposition": `attachment; filename="${nombre.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(nombre)}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "No se pudo leer el archivo." }, { status: 404 });
  }
}
