import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, pendienteDeAlta } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizarCv, primerPasoIncompleto } from "@/lib/curriculum";

async function cuenta() {
  const user = await getSessionUser();
  if (!user) return { error: NextResponse.json({ error: "Entrá para armar tu CV." }, { status: 401 }) };
  const pendiente = pendienteDeAlta(user);
  if (pendiente) return { error: NextResponse.json({ error: pendiente }, { status: 403 }) };
  return { user };
}

async function leerDatos(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { datos?: unknown } | null;
  return body ? normalizarCv(body.datos) : null;
}

/**
 * PUT /api/cv: guarda el borrador en cada «Continuar». No valida: un paso a
 * medias también se guarda, así un corte de luz no hace perder lo escrito.
 */
export async function PUT(req: NextRequest) {
  const { user, error } = await cuenta();
  if (error) return error;
  const datos = await leerDatos(req);
  if (!datos) return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  datos.email = user.email;
  const json = JSON.stringify(datos);
  await prisma.curriculum.upsert({ where: { userId: user.id }, create: { userId: user.id, datos: json }, update: { datos: json } });
  return NextResponse.json({ ok: true });
}

/**
 * POST /api/cv: «Finalizar». Valida todo el CV y, si está completo, deja a la
 * persona en la lista de «Aceptan dependencia» de administración.
 */
export async function POST(req: NextRequest) {
  const { user, error } = await cuenta();
  if (error) return error;
  const datos = await leerDatos(req);
  if (!datos) return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  datos.email = user.email;
  const falta = primerPasoIncompleto(datos);
  if (falta) return NextResponse.json({ error: falta.error, paso: falta.indice + 1 }, { status: 422 });
  const json = JSON.stringify(datos);
  const ahora = new Date();
  const ya = await prisma.user.findUnique({ where: { id: user.id }, select: { ofertasDependencia: true } });
  await prisma.$transaction([
    prisma.curriculum.upsert({ where: { userId: user.id }, create: { userId: user.id, datos: json, completedAt: ahora }, update: { datos: json, completedAt: ahora } }),
    // Armar el CV es pedir ofertas: entra a la lista (con la fecha de cuando se anotó, si ya estaba).
    ...(ya?.ofertasDependencia ? [] : [prisma.user.update({ where: { id: user.id }, data: { ofertasDependencia: true, ofertasDependenciaAt: ahora } })]),
  ]);
  return NextResponse.json({ ok: true });
}
