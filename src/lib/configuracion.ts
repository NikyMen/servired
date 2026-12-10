import { cache } from "react";
import { prisma } from "@/lib/prisma";

/**
 * Opciones del sitio que administración prende y apaga desde «Configuración».
 * Viven como JSON en `SiteText` (clave "configuracion"), igual que los planes:
 * sumar una opción no pide tocar el esquema. Sin fila, va todo por defecto.
 */
export const CONFIGURACION_SLUG = "configuracion";

export type Configuracion = {
  /**
   * El alta de oferente pide el video de identidad (cara, DNI y la frase en
   * voz alta) antes de que administración la revise. Apagado, alcanza con la
   * foto de perfil y las dos fotos del DNI.
   */
  videoValidacion: boolean;
};

export const CONFIGURACION_DEFAULT: Configuracion = { videoValidacion: true };

/** Lo guardado, con cada opción que falte o venga rota en su valor por defecto. */
export function sanearConfiguracion(raw: unknown): Configuracion {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    videoValidacion: typeof r.videoValidacion === "boolean" ? r.videoValidacion : CONFIGURACION_DEFAULT.videoValidacion,
  };
}

export const getConfiguracion = cache(async (): Promise<Configuracion & { updatedAt: Date | null }> => {
  const fila = await prisma.siteText.findUnique({ where: { slug: CONFIGURACION_SLUG } });
  if (!fila) return { ...CONFIGURACION_DEFAULT, updatedAt: null };
  try {
    return { ...sanearConfiguracion(JSON.parse(fila.body)), updatedAt: fila.updatedAt };
  } catch {
    return { ...CONFIGURACION_DEFAULT, updatedAt: fila.updatedAt };
  }
});

/** Cambia solo las opciones que vienen; el resto queda como estaba. */
export async function guardarConfiguracion(cambios: Partial<Configuracion>) {
  const actual = await getConfiguracion();
  const body = JSON.stringify(sanearConfiguracion({ ...actual, ...cambios }));
  await prisma.siteText.upsert({
    where: { slug: CONFIGURACION_SLUG },
    create: { slug: CONFIGURACION_SLUG, title: "Configuración", body },
    update: { body },
  });
}
