import { prisma } from "@/lib/prisma";

const DIA = 24 * 60 * 60 * 1000;

export type MetricasPerfil = {
  visitas: { ahora: number; antes: number };
  consultas: { ahora: number; antes: number };
  whatsapp: { ahora: number; antes: number };
};

/** Últimos 30 días contra los 30 anteriores: visitas al perfil, chats nuevos y toques de WhatsApp. */
export async function metricasPerfil(professionalId: string, ahora = new Date()): Promise<MetricasPerfil> {
  const desde = new Date(ahora.getTime() - 30 * DIA);
  const antes = new Date(ahora.getTime() - 60 * DIA);
  const periodo = (gte: Date, lt: Date) => ({ professionalId, createdAt: { gte, lt } });
  const [v1, v0, c1, c0, w1, w0] = await Promise.all([
    prisma.pageView.count({ where: periodo(desde, ahora) }),
    prisma.pageView.count({ where: periodo(antes, desde) }),
    prisma.conversation.count({ where: periodo(desde, ahora) }),
    prisma.conversation.count({ where: periodo(antes, desde) }),
    prisma.contactoWhatsapp.count({ where: periodo(desde, ahora) }),
    prisma.contactoWhatsapp.count({ where: periodo(antes, desde) }),
  ]);
  return { visitas: { ahora: v1, antes: v0 }, consultas: { ahora: c1, antes: c0 }, whatsapp: { ahora: w1, antes: w0 } };
}
