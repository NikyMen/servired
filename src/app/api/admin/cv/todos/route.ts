import { NextResponse } from "next/server";
import { accesoPanel, quienMira } from "@/lib/admin";
import { registrarAcceso } from "@/lib/accesos-documentos";
import { cvsParaPdf, listarCandidatos } from "@/lib/curriculum-server";
import { armarPdfCv } from "@/lib/cv-pdf";

/**
 * GET /api/admin/cv/todos: «Descargar todos los CV». Un solo PDF con cada CV
 * terminado de «Aceptan dependencia», uno por hoja, en el orden de la lista.
 * Los CV propios que subió cada uno no entran: van por su botón.
 */
export async function GET(req: Request) {
  const acceso = await accesoPanel();
  if (!acceso) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  const candidatos = await listarCandidatos();
  const cvs = await cvsParaPdf(candidatos.filter((c) => c.curriculum?.completedAt).map((c) => c.id));
  if (cvs.length === 0) return NextResponse.json({ error: "Todavía no hay CV terminados." }, { status: 404 });
  const viewer = quienMira(acceso);
  for (const cv of cvs) await registrarAcceso(req, { source: "cv", documentId: cv.userId, documentKind: "cv_todos", ownerUserId: cv.userId }, viewer);
  const fecha = new Date().toISOString().slice(0, 10);
  const pdf = await armarPdfCv(cvs, `CV de ServiRed ${fecha}`);
  return new NextResponse(Buffer.from(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="CV-ServiRed-${fecha}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
