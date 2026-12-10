import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, pendienteDeAlta } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { removeKycDocument, saveCvFile } from "@/lib/kyc";

/** POST /api/cv/adjunto: sube (o reemplaza) el CV propio en PDF, DOC o DOCX. */
export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Entrá para armar tu CV." }, { status: 401 });
  const pendiente = pendienteDeAlta(user);
  if (pendiente) return NextResponse.json({ error: pendiente }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const archivo = form?.get("archivo");
  if (!(archivo instanceof File)) return NextResponse.json({ error: "Elegí un archivo." }, { status: 400 });
  let guardado;
  try {
    guardado = await saveCvFile(archivo);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No pudimos guardar el archivo." }, { status: 422 });
  }
  const previo = await prisma.curriculum.findUnique({ where: { userId: user.id }, select: { adjunto: true } });
  const datosAdjunto = { adjunto: guardado.filename, adjuntoNombre: guardado.name, adjuntoTipo: guardado.mimeType, adjuntoSize: guardado.size };
  await prisma.curriculum.upsert({ where: { userId: user.id }, create: { userId: user.id, ...datosAdjunto }, update: datosAdjunto });
  if (previo?.adjunto) await removeKycDocument(previo.adjunto);
  return NextResponse.json({ ok: true, adjunto: { nombre: guardado.name, size: guardado.size } });
}

/** DELETE /api/cv/adjunto: lo saca; el CV armado con el formulario queda. */
export async function DELETE() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Entrá para armar tu CV." }, { status: 401 });
  const previo = await prisma.curriculum.findUnique({ where: { userId: user.id }, select: { adjunto: true } });
  if (previo?.adjunto) {
    await prisma.curriculum.update({ where: { userId: user.id }, data: { adjunto: null, adjuntoNombre: null, adjuntoTipo: null, adjuntoSize: null } });
    await removeKycDocument(previo.adjunto);
  }
  return NextResponse.json({ ok: true });
}
