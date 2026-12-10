import { prisma } from "@/lib/prisma";
import { getPlanesConfig } from "@/lib/planes";
import { emailValido, estadoDesdeMercadoPago, vencimientoProvisorio, vencimientoTrasCobro } from "@/lib/suscripciones-utils";

/**
 * Planes pagos con Suscripciones de Mercado Pago. Cobra la cuenta de ServiRed
 * (MP_SUSCRIPCIONES_ACCESS_TOKEN), no la del profesional: es otra cosa que los
 * cobros de trabajos de lib/mercadopago.ts, aunque comparten el webhook.
 */

const API = "https://api.mercadopago.com";

export function suscripcionesConfiguradas() {
  return Boolean(process.env.MP_SUSCRIPCIONES_ACCESS_TOKEN && process.env.APP_URL);
}

function appUrl() {
  return process.env.APP_URL!.replace(/\/$/, "");
}

async function mp<T>(method: "GET" | "POST" | "PUT", path: string, body?: unknown, idempotencia?: string): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.MP_SUSCRIPCIONES_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
      ...(idempotencia ? { "X-Idempotency-Key": idempotencia } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  if (!response.ok) {
    console.error(`[suscripciones] ${method} ${path} falló (${response.status}):`, await response.text().catch(() => ""));
    throw new Error("Mercado Pago no respondió bien.");
  }
  return response.json() as Promise<T>;
}

type Preapproval = {
  id: string;
  status?: string;
  external_reference?: string;
  init_point?: string;
  auto_recurring?: { transaction_amount?: number; currency_id?: string };
};

type PagoAutorizado = {
  id: number;
  preapproval_id?: string;
  debit_date?: string;
  date_created?: string;
  payment?: { id?: number; status?: string };
};

export type PlanVigente = { suscripcionId: string; planId: string; planName: string; nivel: number; status: string; amount: number; paidUntil: Date; payerEmail: string };

/**
 * El plan pago que tiene hoy, o null (= Gratis). Cuenta la fecha pagada y no
 * el estado: si canceló, sigue con los beneficios hasta que se termine el mes.
 */
export async function planVigente(professionalId: string): Promise<PlanVigente | null> {
  const fila = await prisma.suscripcion.findFirst({
    where: { professionalId, paidUntil: { gt: new Date() } },
    orderBy: [{ nivel: "desc" }, { paidUntil: "desc" }],
  });
  if (!fila?.paidUntil) return null;
  return { suscripcionId: fila.id, planId: fila.planId, planName: fila.planName, nivel: fila.nivel, status: fila.status, amount: fila.amount, paidUntil: fila.paidUntil, payerEmail: fila.payerEmail };
}

/**
 * Copia el plan vigente al perfil (nivelPlan y planHasta), que es lo que miran
 * la búsqueda y las páginas. Se llama cada vez que cambia una suscripción.
 */
export async function recalcularPlan(professionalId: string) {
  const vigente = await planVigente(professionalId);
  await prisma.professional.update({ where: { id: professionalId }, data: { nivelPlan: vigente?.nivel ?? 0, planHasta: vigente?.paidUntil ?? null } });
}

/** La suscripción que todavía va a cobrar (activa o pausada), si hay. */
export function suscripcionEnCurso(professionalId: string) {
  return prisma.suscripcion.findFirst({ where: { professionalId, status: { in: ["activa", "pausada"] } }, orderBy: { createdAt: "desc" } });
}

/** Arma la suscripción en Mercado Pago y devuelve adónde mandar al profesional a pagar. */
export async function crearSuscripcion(professionalId: string, planId: string, payerEmailCrudo: string): Promise<{ url: string } | { error: string }> {
  if (!suscripcionesConfiguradas()) return { error: "Las suscripciones todavía no están habilitadas." };
  const payerEmail = payerEmailCrudo.trim().toLowerCase();
  if (!emailValido(payerEmail)) return { error: "Revisá el correo de tu cuenta de Mercado Pago." };

  const config = await getPlanesConfig();
  const plan = config.planes.find((p) => p.id === planId);
  if (!plan || plan.monthlyPrice <= 0 || plan.nivel === 0) return { error: "Ese plan no se puede contratar." };

  const enCurso = await suscripcionEnCurso(professionalId);
  if (enCurso) {
    return { error: enCurso.planId === plan.id ? `Ya tenés el plan ${enCurso.planName}.` : `Tenés el plan ${enCurso.planName}. Cancelalo desde Mi perfil y después elegí el nuevo.` };
  }

  // Las que quedaron a medio camino (salió de Mercado Pago sin pagar) no cobran nunca.
  await prisma.suscripcion.updateMany({ where: { professionalId, status: "pendiente" }, data: { status: "cancelada", cancelledAt: new Date() } });

  const fila = await prisma.suscripcion.create({ data: { professionalId, planId: plan.id, planName: plan.name, nivel: plan.nivel, amount: plan.monthlyPrice, payerEmail } });
  try {
    const remoto = await mp<Preapproval>("POST", "/preapproval", {
      reason: `ServiRed · Plan ${plan.name}`,
      external_reference: fila.id,
      payer_email: payerEmail,
      back_url: `${appUrl()}/pro/mi-perfil?suscripcion=${fila.id}#mi-plan`,
      auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: plan.monthlyPrice, currency_id: "ARS" },
      status: "pending",
    }, fila.id);
    if (!remoto.id || !remoto.init_point || !/^https:\/\/(www\.|sandbox\.)?mercadopago\.com(\.ar)?\//.test(remoto.init_point)) throw new Error("Respuesta de Mercado Pago incompleta.");
    await prisma.suscripcion.update({ where: { id: fila.id }, data: { mpPreapprovalId: remoto.id } });
    return { url: remoto.init_point };
  } catch {
    await prisma.suscripcion.delete({ where: { id: fila.id } }).catch(() => undefined);
    return { error: "Mercado Pago no pudo iniciar la suscripción. Probá de nuevo en un rato." };
  }
}

/**
 * Trae el estado real desde Mercado Pago y lo guarda. Lo llaman el webhook y
 * la vuelta desde Mercado Pago: el aviso solo dice "cambió algo", los datos
 * confiables salen siempre de la API.
 */
export async function sincronizarPreapproval(preapprovalId: string) {
  // Una que no armamos nosotros no se consulta: no hay nada que actualizar.
  const fila = await prisma.suscripcion.findUnique({ where: { mpPreapprovalId: preapprovalId } });
  if (!fila) return null;
  const remoto = await mp<Preapproval>("GET", `/preapproval/${encodeURIComponent(preapprovalId)}`);
  if (remoto.id !== preapprovalId || remoto.external_reference !== fila.id) return null;
  if (remoto.auto_recurring?.currency_id && remoto.auto_recurring.currency_id !== "ARS") return null;

  const status = estadoDesdeMercadoPago(remoto.status);
  const amount = Math.round(Number(remoto.auto_recurring?.transaction_amount ?? fila.amount)) || fila.amount;
  const actualizada = await prisma.suscripcion.update({
    where: { id: fila.id },
    data: {
      status,
      amount,
      // Solo al activarse: si no, cada aviso de un cobro rechazado regalaría días.
      ...(status === "activa" && fila.status === "pendiente" ? { paidUntil: vencimientoProvisorio(fila.paidUntil) } : {}),
      ...(status === "cancelada" && !fila.cancelledAt ? { cancelledAt: new Date() } : {}),
    },
  });
  await recalcularPlan(fila.professionalId);
  return actualizada;
}

/** Aviso de un cobro mensual: si salió aprobado, extiende el mes pagado. */
export async function procesarPagoAutorizado(id: string) {
  const pago = await mp<PagoAutorizado>("GET", `/authorized_payments/${encodeURIComponent(id)}`);
  if (!pago.preapproval_id) return;
  const fila = await prisma.suscripcion.findUnique({ where: { mpPreapprovalId: pago.preapproval_id } });
  if (!fila) return;
  if (pago.payment?.status === "approved") {
    const cobro = new Date(pago.debit_date ?? pago.date_created ?? Date.now());
    const cobroValido = Number.isNaN(cobro.getTime()) ? new Date() : cobro;
    await prisma.suscripcion.update({ where: { id: fila.id }, data: { paidUntil: vencimientoTrasCobro(fila.paidUntil, cobroValido), lastPaymentAt: cobroValido } });
    await recalcularPlan(fila.professionalId);
  }
  await sincronizarPreapproval(pago.preapproval_id);
}

/** Corta los cobros que vienen. Los beneficios siguen hasta el fin del mes pagado. */
export async function cancelarSuscripcion(professionalId: string): Promise<{ ok: true } | { error: string }> {
  const fila = await suscripcionEnCurso(professionalId);
  if (!fila?.mpPreapprovalId) return { error: "No tenés un plan pago para cancelar." };
  try {
    await mp<Preapproval>("PUT", `/preapproval/${encodeURIComponent(fila.mpPreapprovalId)}`, { status: "cancelled" });
  } catch {
    return { error: "Mercado Pago no pudo cancelar la suscripción. Probá de nuevo en un rato." };
  }
  await prisma.suscripcion.update({ where: { id: fila.id }, data: { status: "cancelada", cancelledAt: new Date() } });
  return { ok: true };
}
