import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/format";

/** Los id de Prisma (cuid): así una visita por id no paga la búsqueda del enlace. */
const ES_ID = /^c[a-z0-9]{24}$/;

/**
 * El enlace legible del perfil: «maria-gonzalez», o «maria-gonzalez-2» si ya hay
 * otra persona con ese nombre. Se crea la primera vez que hace falta y no cambia
 * más, aunque cambie el nombre: va impreso en los CV que ya se mandaron.
 */
export async function enlacePerfil(professionalId: string, nombre: string): Promise<string> {
  const base = slugify(nombre).slice(0, 60).replace(/-+$/, "");
  if (!base || ES_ID.test(base)) return professionalId;
  for (let n = 1; ; n++) {
    const propio = await prisma.perfilEnlace.findUnique({ where: { professionalId } });
    if (propio) return propio.slug;
    const slug = n === 1 ? base : `${base}-${n}`;
    if (await prisma.perfilEnlace.findUnique({ where: { slug } })) continue;
    try {
      return (await prisma.perfilEnlace.create({ data: { slug, professionalId } })).slug;
    } catch (error) {
      // Dos descargas a la vez: la próxima vuelta encuentra el propio o prueba otro número.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
    }
  }
}

/** Lo que viene en /profesionales/<esto> (id o enlace legible) → id del perfil. */
export async function idDePerfil(valor: string): Promise<string> {
  if (ES_ID.test(valor)) return valor;
  return (await prisma.perfilEnlace.findUnique({ where: { slug: valor } }))?.professionalId ?? valor;
}
