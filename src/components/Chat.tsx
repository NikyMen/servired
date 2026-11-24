"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { AvisoTelefono } from "@/components/AvisoTelefono";
import { tieneTelefono } from "@/lib/contacto";
import Link from "next/link";
import { Avatar } from "@/components/ui";
import { NoLeidosBadge, useNoLeidos } from "@/components/NoLeidos";
import { ChevronLeftIcon, PaperclipIcon, PlusIcon, SendIcon, FileIcon, ClipboardIcon, XIcon } from "@/components/icons";
import { formatBytes } from "@/lib/format";
import { PanelAcuerdo, useAcuerdo } from "@/components/PaymentControls";
import { FranjaAcuerdo } from "@/components/chat/FranjaAcuerdo";
import { HojaConfirmar } from "@/components/chat/HojaConfirmar";
import { HojaPresupuesto } from "@/components/chat/HojaPresupuesto";
import { TarjetaPresupuesto } from "@/components/chat/TarjetaPresupuesto";
import { type AccionFranja, type PropuestaVista, ars, dias, esAvisoDelAcuerdo, esMensajeDePresupuesto, estadoAcuerdo, fechaCorta, motivoSinPresupuesto, propuestaPendiente } from "@/lib/presupuesto";
import { DenunciarConversacion } from "@/components/DenunciarConversacion";
import { fotoChica } from "@/lib/imagen";

export type ChatMessage = {
  id: string;
  sender: string; // "cliente" | "profesional"
  text: string;
  createdAt: string;
  attachmentUrl?: string | null;
  attachmentName?: string | null;
  attachmentType?: string | null;
  attachmentSize?: number | null;
  /** Los 💰: el presupuesto que muestran, para pintar la tarjeta con su estado. */
  proposalId?: string | null;
};

export type ChatConversation = {
  id: string;
  withName: string; // con quién habla el que mira la pantalla
  withColor: string;
  avatarUrl?: string | null;
  profileHref?: string | null;
  messages: ChatMessage[];
  /** Sin leer según el servidor al renderizar. Después manda el poll del globito. */
  noLeidos: number;
};

/** Cada cuánto se buscan mensajes nuevos del hilo abierto. */
const POLL_MS = 5000;

/**
 * ¿Se ven las dos columnas a la vez?
 *
 * Importa para lo sin leer: en md el hilo está siempre a la vista, así que
 * elegirlo ya es leerlo. En móvil hay que abrirlo, y hasta entonces sigue sin
 * leer aunque sea el seleccionado.
 */
function useDosColumnas() {
  const [dos, setDos] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const aplicar = () => setDos(mq.matches);
    aplicar();
    mq.addEventListener("change", aplicar);
    return () => mq.removeEventListener("change", aplicar);
  }, []);
  return dos;
}

/** Chat: lista de conversaciones + hilo. Lo usan cliente (azul) y profesional (verde). */
export function Chat({
  conversations,
  viewer,
  initialConversationId,
  embedded = false,
}: {
  conversations: ChatConversation[];
  viewer: "cliente" | "profesional";
  initialConversationId?: string;
  /** Dentro del popup flotante: en vez de imponer una altura fija, llena a su
   *  contenedor. Así el hilo y la barra de escribir nunca quedan cortados. */
  embedded?: boolean;
}) {
  const initialId = conversations.some((conversation) => conversation.id === initialConversationId) ? initialConversationId! : conversations[0]?.id ?? null;
  const [selectedId, setSelectedId] = useState(initialId);
  // En móvil se ve una pantalla por vez: lista o hilo (patrón app de mensajería)
  const [threadOpen, setThreadOpen] = useState(Boolean(initialConversationId && initialId === initialConversationId));
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  // El servidor da el estado inicial; el polling lo mantiene fresco sin recargar.
  const [byId, setById] = useState<Record<string, ChatMessage[]>>(() =>
    Object.fromEntries(conversations.map((c) => [c.id, c.messages]))
  );

  const fileInput = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const [denunciando, setDenunciando] = useState(false);
  // Conversación cuya foto tiene abierto el globito de "Ver perfil" (una sola a la vez).
  const [globoPerfil, setGloboPerfil] = useState<string | null>(null);

  const isPro = viewer === "profesional";
  const bubbleOwn = isPro ? "bg-pro text-white" : "bg-cliente text-white";
  const sendBtn = isPro ? "bg-pro hover:bg-pro-dark" : "bg-cliente hover:bg-cliente-dark";

  const selected = conversations.find((c) => c.id === selectedId) ?? conversations[0] ?? null;
  const messages = selected ? (byId[selected.id] ?? selected.messages) : [];
  const { booking, propuestas, reload } = useAcuerdo(selected?.id ?? null);
  const acuerdo = selected ? estadoAcuerdo(booking, viewer) : null;

  // Presupuesto: formulario, confirmación, panel del acuerdo y menú del +.
  const [hojaPresupuesto, setHojaPresupuesto] = useState(false);
  const [confirmar, setConfirmar] = useState<{ tipo: "aceptar" | "rechazar"; propuesta: PropuestaVista } | null>(null);
  const [panel, setPanel] = useState<{ inicial: "finish" | "review" | null } | null>(null);
  const [menuMas, setMenuMas] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [errorAcuerdo, setErrorAcuerdo] = useState<string | null>(null);
  const [resaltada, setResaltada] = useState<string | null>(null);
  const tarjetas = useRef<Record<string, HTMLElement | null>>({});
  const propuestaPorId = Object.fromEntries(propuestas.map((p) => [p.id, p]));

  const { porConversacion, marcarLeida, mirandoHilo } = useNoLeidos();
  const dosColumnas = useDosColumnas();
  // El hilo cuenta como leído sólo si se está viendo de verdad.
  const hiloALaVista = (threadOpen || dosColumnas) && selected ? selected.id : null;
  // Id del primer mensaje sin leer de cada hilo: ahí va la línea de "nuevos".
  const [divisor, setDivisor] = useState<Record<string, string | null>>({});

  // Mientras se lo mira no tiene que sonar: el aviso es para lo que no estás viendo.
  useEffect(() => {
    if (!hiloALaVista) return;
    mirandoHilo(hiloALaVista);
    return () => {
      mirandoHilo(null);
      // Al salir se olvida dónde estaba la línea de nuevos: si volvés, se
      // recalcula con lo que haya llegado mientras estabas en otro hilo.
      setDivisor(({ [hiloALaVista]: _, ...resto }) => resto);
    };
  }, [hiloALaVista, mirandoHilo]);

  // Al abrirlo y cada vez que entra algo nuevo estando abierto. El provider
  // frena las repeticiones para no escribir una vez por mensaje.
  useEffect(() => {
    if (!hiloALaVista) return;
    marcarLeida(hiloALaVista);
  }, [hiloALaVista, messages.length, marcarLeida]);

  // Dónde arranca lo que no habías visto. Se fija en el momento de abrir el
  // hilo, porque un instante después queda marcado como leído y ya no habría
  // manera de saber dónde iba la línea.
  useEffect(() => {
    if (!hiloALaVista) return;
    setDivisor((prev) => {
      if (hiloALaVista in prev) return prev; // se decide una sola vez por visita
      const conv = conversations.find((c) => c.id === hiloALaVista);
      const sinLeer = porConversacion[hiloALaVista] ?? conv?.noLeidos ?? 0;
      const list = byId[hiloALaVista] ?? conv?.messages ?? [];
      // Los propios no cuentan como sin leer, así que la línea va antes del
      // más viejo de los últimos `sinLeer` que llegaron del otro lado.
      const entrantes = list.filter((m) => m.sender !== viewer && m.sender !== "sistema");
      const primero = sinLeer > 0 ? entrantes[entrantes.length - sinLeer] : undefined;
      return { ...prev, [hiloALaVista]: primero?.id ?? null };
    });
  }, [hiloALaVista, conversations, byId, viewer, porConversacion]);

  // Hilos que aparecieron después del primer render (contrataciones nuevas).
  useEffect(() => {
    setById((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const c of conversations) {
        if (!(c.id in next)) {
          next[c.id] = c.messages;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [conversations]);

  // Trae los mensajes del hilo. Lo usa el poll y, después de cada acción del
  // acuerdo, el chat: así el aviso (✅, ❌…) aparece sin esperar 5 segundos.
  // Última respuesta de cada hilo, tal cual llegó. Si el poll trae lo mismo
  // no se toca el estado: antes cada 5 segundos se volvía a dibujar el chat
  // entero (todas las burbujas) aunque no hubiera nada nuevo, y en un celular
  // eso se notaba como tirones al escribir o al hacer scroll.
  const ultimaRespuesta = useRef<Record<string, string>>({});
  const traerMensajes = useCallback(async (id: string, sigue: () => boolean = () => true) => {
    try {
      const res = await fetch(`/api/conversaciones/${id}/mensajes`, { cache: "no-store" });
      if (!res.ok || !sigue()) return;
      const texto = await res.text();
      if (!sigue() || ultimaRespuesta.current[id] === texto) return;
      ultimaRespuesta.current[id] = texto;
      const data = JSON.parse(texto) as { messages: ChatMessage[] };
      setById((prev) => ({ ...prev, [id]: data.messages }));
    } catch {
      // Se cayó la red un segundo: el próximo tick reintenta solo.
    }
  }, []);

  // Polling del hilo abierto. Se corta con la pestaña en segundo plano: nadie
  // está mirando y no tiene sentido pegarle al servidor cada 5 segundos.
  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;

    async function poll() {
      if (document.visibilityState !== "visible") return;
      await traerMensajes(selectedId!, () => !cancelled);
    }

    poll();
    const timer = setInterval(poll, POLL_MS);
    document.addEventListener("visibilitychange", poll);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [selectedId, traerMensajes]);

  // Al cambiar de hilo se cierra todo lo del presupuesto del anterior.
  useEffect(() => {
    setHojaPresupuesto(false);
    setConfirmar(null);
    setPanel(null);
    setMenuMas(false);
    setErrorAcuerdo(null);
  }, [selectedId]);

  // Seguir el final del hilo cuando entra algo nuevo. Se mueve sólo la lista:
  // scrollIntoView también corría los contenedores de arriba y escondía el
  // encabezado con el nombre.
  useEffect(() => {
    const el = lista.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, selectedId, threadOpen]);

  // Liberar la URL del preview: si no, queda el blob colgado en memoria.
  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  /** Después de cualquier acción del acuerdo: estado y mensajes, ya. */
  async function despuesDeAccion() {
    if (!selected) return;
    await Promise.all([reload(), traerMensajes(selected.id)]);
  }

  function irATarjeta(propuestaId: string) {
    const tarjeta = tarjetas.current[propuestaId];
    const el = lista.current;
    if (!tarjeta || !el) return false;
    el.scrollTo({ top: Math.max(0, tarjeta.offsetTop - el.offsetTop - 16), behavior: "smooth" });
    setResaltada(propuestaId);
    window.setTimeout(() => setResaltada((actual) => (actual === propuestaId ? null : actual)), 1600);
    return true;
  }

  async function pagar() {
    if (!booking) return;
    setOcupado(true);
    setErrorAcuerdo(null);
    try {
      const res = await fetch(`/api/contrataciones/${booking.id}/checkout`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.error || "No pudimos iniciar el pago.");
      window.location.assign(data.url);
    } catch (cause) {
      setErrorAcuerdo(cause instanceof Error && cause.message !== "Failed to fetch" ? cause.message : "No hay conexión. Probá de nuevo.");
      setOcupado(false);
    }
  }

  function accionFranja(accion: AccionFranja) {
    setErrorAcuerdo(null);
    if (accion === "nuevo") setHojaPresupuesto(true);
    else if (accion === "ver") {
      const pendiente = propuestaPendiente(booking);
      if (!pendiente || !irATarjeta(pendiente.id)) setPanel({ inicial: null });
    } else if (accion === "pagar") void pagar();
    else if (accion === "vincular") window.location.assign("/pro/mi-perfil#cobros");
    else if (accion === "terminar") setPanel({ inicial: "finish" });
    else if (accion === "calificar") setPanel({ inicial: "review" });
    else setPanel({ inicial: null });
  }

  async function responderPresupuesto() {
    if (!confirmar || !booking) return;
    setOcupado(true);
    setErrorAcuerdo(null);
    try {
      const res = await fetch(`/api/contrataciones/${booking.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: confirmar.tipo === "aceptar" ? "accept_proposal" : "reject_proposal" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorAcuerdo(data.error ?? "No pudimos responder el presupuesto.");
        // 409: alguien ya respondió o venció. La tarjeta pasa al estado real.
        if (res.status === 409) await despuesDeAccion();
      } else {
        setConfirmar(null);
        await despuesDeAccion();
      }
    } catch {
      setErrorAcuerdo("No hay conexión. Probá de nuevo.");
    } finally {
      setOcupado(false);
    }
  }

  function abrirHilo(id: string) {
    setGloboPerfil(null);
    setSelectedId(id);
    setThreadOpen(true);
    setError(null);
  }

  function clearFile() {
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  // Se avisa mientras escribe, no recién al tocar enviar. El servidor igual lo rechaza.
  const conTelefono = tieneTelefono(text);

  async function send() {
    if (!selected || sending) return;
    if (text.trim().length === 0 && !file) return;
    if (conTelefono) return;

    setSending(true);
    setError(null);

    try {
      // Primero el archivo: si falla, no se manda un mensaje sin su adjunto.
      let attachment: Record<string, unknown> = {};
      if (file) {
        const fd = new FormData();
        fd.append("file", file);
        const up = await fetch("/api/upload", { method: "POST", body: fd });
        const data = await up.json().catch(() => null);
        if (!up.ok) {
          setError(data?.error ?? "No pude subir el archivo.");
          return;
        }
        attachment = {
          attachmentUrl: data.url,
          attachmentName: data.name,
          attachmentType: data.type,
          attachmentSize: data.size,
        };
      }

      const res = await fetch(`/api/conversaciones/${selected.id}/mensajes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, ...attachment }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? "No pude enviar el mensaje.");
        return;
      }

      const created = (await res.json()) as ChatMessage;
      // Se agrega ya mismo: esperar al próximo poll se siente lento.
      setById((prev) => ({
        ...prev,
        [selected.id]: [...(prev[selected.id] ?? []), { ...created, createdAt: String(created.createdAt) }],
      }));
      setText("");
      clearFile();
    } catch {
      setError("Se cortó la conexión. Probá de nuevo.");
    } finally {
      setSending(false);
    }
  }

  if (conversations.length === 0) {
    return (
      <div className="glass rounded-2xl border-dashed border-white/70 p-12 text-center">
        <p className="text-lg font-semibold text-slate-900">Sin mensajes todavía</p>
        <p className="mt-1 text-slate-500">
          {isPro
            ? "Cuando un cliente te envíe una solicitud, la conversación aparece acá."
            : "Enviá una solicitud de trabajo desde un perfil y la conversación aparece acá."}
        </p>
      </div>
    );
  }

  return (
    // grid-rows acotada: sin ella la fila crece con los mensajes, el hilo deja de
    // scrollear y el encabezado con el nombre queda empujado fuera de la vista.
    <div className={`glass glass-solid grid grid-cols-1 grid-rows-[minmax(0,1fr)] overflow-hidden md:grid-cols-[260px_1fr] ${
      threadOpen
        ? embedded
          ? "absolute inset-0 z-50 min-h-0 rounded-none md:static md:z-auto md:h-full"
          : "fixed inset-0 z-50 h-dvh min-h-0 rounded-none md:static md:z-auto md:h-[min(72dvh,680px)] md:min-h-[480px] md:rounded-2xl"
        : embedded
        ? "h-full min-h-0 rounded-none"
        : "h-[min(72dvh,680px)] min-h-[480px] rounded-2xl"
    }`}>
      {/* Lista de conversaciones */}
      <aside
        className={`${threadOpen ? "hidden md:block" : ""} min-h-0 divide-y divide-white/60 overflow-y-auto overscroll-contain md:border-r md:border-white/60`}
      >
        {conversations.map((c) => {
          const list = byId[c.id] ?? c.messages;
          const last = list[list.length - 1];
          const active = selected?.id === c.id;
          // Hasta el primer poll manda el número que vino del servidor.
          const sinLeer = porConversacion[c.id] ?? c.noLeidos;
          return (
            <div
              key={c.id}
              className={`relative flex min-h-[60px] w-full items-center transition-colors ${
                active ? "md:bg-[rgb(var(--accent-rgb)/0.12)]" : ""
              } ${sinLeer > 0 ? "bg-[rgb(var(--accent-rgb)/0.06)]" : ""} hover:bg-white/60`}
            >
              {/* La foto va aparte del resto de la fila (un botón no puede ir
                  dentro de otro): tocarla abre el globito de "Ver perfil". */}
              <FotoConPerfil
                name={c.withName}
                color={c.withColor}
                avatarUrl={c.avatarUrl}
                profileHref={c.profileHref}
                sinLeer={sinLeer > 0}
                open={globoPerfil === c.id}
                onToggle={() => setGloboPerfil(globoPerfil === c.id ? null : c.id)}
                onClose={() => setGloboPerfil(null)}
                onAbrirHilo={() => abrirHilo(c.id)}
              />
              <button
                onClick={() => abrirHilo(c.id)}
                className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 py-3 pr-4 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-900">
                    {c.withName}
                  </span>
                  {last && (
                    // Sin leer va más oscuro y en negrita, como cualquier bandeja.
                    <span
                      className={`block truncate text-xs ${
                        sinLeer > 0 ? "font-semibold text-slate-700" : "text-slate-500"
                      }`}
                    >
                      {last.text || (last.attachmentType?.startsWith("image/") ? "📷 Foto" : "📎 Archivo")}
                    </span>
                  )}
                </span>
                {/* Acá el número son los mensajes del hilo, no los chats: ya
                    estás mirando uno solo. */}
                <NoLeidosBadge
                  n={sinLeer}
                  className="shrink-0"
                  label={sinLeer === 1 ? "1 mensaje sin leer" : `${sinLeer} mensajes sin leer`}
                />
                <ChevronLeftIcon
                  width={16}
                  height={16}
                  className="shrink-0 rotate-180 text-slate-300 md:hidden"
                />
              </button>
            </div>
          );
        })}
      </aside>

      {/* Hilo */}
      <section className={`${threadOpen ? "flex bg-slate-50 pt-[env(safe-area-inset-top)] md:bg-transparent md:pt-0" : "hidden md:flex"} h-full min-h-0 min-w-0 flex-col`}>
        {selected && (
          <>
            <div className="z-10 flex shrink-0 items-center gap-2 border-b border-white/60 bg-white/80 px-3 py-2.5 backdrop-blur-xl sm:px-4">
              <button
                onClick={() => setThreadOpen(false)}
                aria-label="Volver a conversaciones"
                className="-ml-1 shrink-0 rounded-full p-1.5 text-slate-500 transition-colors hover:bg-white/70 md:hidden"
              >
                <ChevronLeftIcon width={22} height={22} />
              </button>
              <Avatar name={selected.withName} color={selected.withColor} src={selected.avatarUrl} size={36} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900">{selected.withName}</p>
                {acuerdo && (booking ? (
                  <button type="button" onClick={() => setPanel({ inicial: null })} className={`block max-w-full truncate text-left text-xs font-medium underline decoration-dotted underline-offset-2 ${acuerdo.tono}`} aria-label={`${acuerdo.label}. Ver el detalle del acuerdo`}>
                    {acuerdo.label}
                  </button>
                ) : (
                  <p className={`truncate text-xs font-medium ${acuerdo.tono}`}>{acuerdo.label}</p>
                ))}
              </div>
              <MenuHilo
                profileHref={selected.profileHref}
                onDenunciar={() => setDenunciando(true)}
              />
            </div>

            {acuerdo?.franja && <FranjaAcuerdo franja={acuerdo.franja} onAccion={accionFranja} ocupado={ocupado} />}
            {errorAcuerdo && !confirmar && (
              <p role="alert" className="mx-3 mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{errorAcuerdo}</p>
            )}

            <div ref={lista} className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-3 py-4 sm:px-4">
              {messages.map((m, i) => {
                const own = m.sender === viewer;
                const system = m.sender === "sistema";
                const acuerdoMsg = esMensajeDePresupuesto(m.text);
                const aviso = !acuerdoMsg && esAvisoDelAcuerdo(m.text);
                const propuesta = m.proposalId ? propuestaPorId[m.proposalId] : undefined;
                const puedeResponder = Boolean(propuesta && booking?.status === "requested" && propuesta.bookingId === booking.id);
                const dia = diaDe(m.createdAt);
                const nuevoDia = i === 0 || diaDe(messages[i - 1].createdAt) !== dia;
                return (
                  <Fragment key={m.id}>
                    {nuevoDia && <SeparadorDia fecha={m.createdAt} />}
                    {divisor[selected.id] === m.id && <SeparadorNuevos />}
                    <div className={`flex ${system || acuerdoMsg || aviso ? "justify-center" : own ? "justify-end" : "justify-start"}`}>
                      {acuerdoMsg && propuesta ? (
                        <TarjetaPresupuesto
                          ref={(el) => { tarjetas.current[propuesta.id] = el; }}
                          propuesta={propuesta}
                          viewer={viewer}
                          hora={hora(m.createdAt)}
                          resaltada={resaltada === propuesta.id}
                          onAceptar={puedeResponder ? () => { setErrorAcuerdo(null); setConfirmar({ tipo: "aceptar", propuesta }); } : undefined}
                          onRechazar={puedeResponder ? () => { setErrorAcuerdo(null); setConfirmar({ tipo: "rechazar", propuesta }); } : undefined}
                        />
                      ) : acuerdoMsg ? (
                        <TarjetaAcuerdo message={m} />
                      ) : aviso ? (
                        <p className="max-w-[92%] rounded-xl border border-slate-200 bg-slate-100 px-4 py-1.5 text-center text-xs text-slate-600">
                          {m.text} <span className="text-[10px] text-slate-400">· {hora(m.createdAt)}</span>
                        </p>
                      ) : (
                        <div
                          className={`max-w-[85%] break-words rounded-2xl px-3.5 py-2 text-sm shadow-sm sm:max-w-[75%] ${
                            system
                              ? "max-w-[92%] rounded-xl border border-slate-200 bg-slate-100 px-4 text-center text-slate-600 shadow-none"
                              : own
                              ? `${bubbleOwn} rounded-br-md`
                              : "rounded-bl-md bg-white text-slate-800"
                          }`}
                        >
                          {m.attachmentUrl && <Attachment message={m} own={own} />}
                          {m.text && <p className="whitespace-pre-wrap">{m.text}</p>}
                          <p className={`mt-0.5 text-right text-[10px] ${system ? "text-slate-400" : own ? "text-white/70" : "text-slate-400"}`}>
                            {hora(m.createdAt)}
                          </p>
                        </div>
                      )}
                    </div>
                  </Fragment>
                );
              })}
            </div>

            {error && (
              <p
                role="alert"
                className="mx-3 mb-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {error}
              </p>
            )}

            {/* Adjunto elegido, antes de mandarlo */}
            {file && (
              <div className="glass glass-thin animate-fade-in mx-3 mb-2 flex items-center gap-3 rounded-xl p-2">
                {preview ? (
                  <img
                    src={preview}
                    alt=""
                    className="size-12 shrink-0 rounded-lg object-cover"
                  />
                ) : (
                  <span className="glass glass-thin flex size-12 shrink-0 items-center justify-center rounded-lg text-slate-400">
                    <FileIcon width={22} height={22} />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium text-slate-700">
                    {file.name}
                  </span>
                  <span className="text-[11px] text-slate-400">{formatBytes(file.size)}</span>
                </span>
                <button
                  onClick={clearFile}
                  aria-label="Quitar adjunto"
                  className="shrink-0 rounded-full p-1.5 text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-600"
                >
                  <XIcon width={16} height={16} />
                </button>
              </div>
            )}

            <AvisoTelefono texto={text} className="mx-3 mb-2" />

            <form
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
              className="z-10 flex min-w-0 shrink-0 items-center gap-1.5 border-t border-white/60 bg-white/90 p-2 pb-[max(.5rem,env(safe-area-inset-bottom))] backdrop-blur-xl sm:gap-2 sm:p-3"
            >
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  // Se corta acá también, no solo en el servidor: mejor avisar
                  // ahora que después de subir 20 MB al pedo.
                  if (f.size > 8 * 1024 * 1024) {
                    setError("El archivo no puede pesar más de 8 MB.");
                    clearFile();
                    return;
                  }
                  setError(null);
                  setFile(f);
                }}
              />
              {isPro ? (
                <MenuMas
                  open={menuMas}
                  setOpen={setMenuMas}
                  onAdjuntar={() => fileInput.current?.click()}
                  onPresupuesto={() => setHojaPresupuesto(true)}
                  motivo={motivoSinPresupuesto(booking)}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  aria-label="Adjuntar imagen o PDF"
                  title="Adjuntar imagen o PDF"
                  className="grid size-11 shrink-0 place-items-center rounded-xl text-slate-400 transition-colors hover:bg-white/70 hover:text-slate-600"
                >
                  <PaperclipIcon width={20} height={20} />
                </button>
              )}
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Escribí un mensaje…"
                enterKeyHint="send"
                // text-base en móvil: con menos de 16px iOS hace zoom al enfocar.
                className="glass-field min-w-0 flex-1 px-3 py-2 text-base text-slate-950 caret-slate-950 placeholder:text-slate-500 sm:py-2.5 sm:text-sm"
              />
              <button
                type="submit"
                disabled={sending || conTelefono || (text.trim().length === 0 && !file)}
                aria-label="Enviar mensaje"
                className={`flex size-10 shrink-0 items-center justify-center rounded-xl text-white transition-colors disabled:opacity-40 ${sendBtn}`}
              >
                <SendIcon width={18} height={18} />
              </button>
            </form>
            {hojaPresupuesto && (
              <HojaPresupuesto
                conversationId={selected.id}
                bookingId={booking?.status === "requested" ? booking.id : null}
                para={selected.withName}
                onCerrar={() => setHojaPresupuesto(false)}
                onEnviado={async () => {
                  setHojaPresupuesto(false);
                  await despuesDeAccion();
                }}
              />
            )}
            {confirmar && (
              <HojaConfirmar
                titulo={confirmar.tipo === "aceptar" ? "¿Aceptás el presupuesto?" : `¿Rechazás el presupuesto de ${ars(confirmar.propuesta.amount)}?`}
                confirmar={confirmar.tipo === "aceptar" ? "Sí, aceptar" : "Rechazar"}
                peligro={confirmar.tipo === "rechazar"}
                ocupado={ocupado}
                error={errorAcuerdo}
                onConfirmar={responderPresupuesto}
                onCerrar={() => { setConfirmar(null); setErrorAcuerdo(null); }}
              >
                {confirmar.tipo === "aceptar" ? (
                  <>
                    <div className="rounded-2xl bg-slate-50 px-4 py-3">
                      <p className="text-2xl font-bold tabular-nums text-slate-900">{ars(confirmar.propuesta.amount)}</p>
                      {confirmar.propuesta.estimatedDays ? (
                        <p className="text-sm text-slate-600">
                          <b className="font-semibold text-slate-900">{dias(confirmar.propuesta.estimatedDays)}</b> de trabajo · termina el {fechaCorta(new Date(Date.now() + confirmar.propuesta.estimatedDays * 86_400_000))}
                        </p>
                      ) : null}
                    </div>
                    <p className="text-sm text-slate-600">El plazo arranca hoy. Le avisamos a {selected.withName} para que empiece. El pago se hace cuando termine el trabajo.</p>
                  </>
                ) : (
                  <p className="text-sm text-slate-600">Le avisamos a {selected.withName}. Te puede mandar uno nuevo y pueden seguir charlando por acá.</p>
                )}
              </HojaConfirmar>
            )}
            <PanelAcuerdo
              open={panel !== null}
              onClose={() => setPanel(null)}
              viewer={viewer}
              booking={booking}
              inicial={panel?.inicial ?? null}
              onDone={async () => {
                setPanel(null);
                await despuesDeAccion();
              }}
            />
            {denunciando && (
              <DenunciarConversacion
                conversationId={selected.id}
                withName={selected.withName}
                onClose={() => setDenunciando(false)}
              />
            )}
          </>
        )}
      </section>
    </div>
  );
}

const diaDe = (fecha: string) => new Date(fecha).toDateString();
const hora = (fecha: string) => new Date(fecha).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });

/** "Hoy", "Ayer" o la fecha, entre mensajes de días distintos. */
function SeparadorDia({ fecha }: { fecha: string }) {
  const d = new Date(fecha);
  const hoy = new Date();
  const ayer = new Date();
  ayer.setDate(hoy.getDate() - 1);
  const texto =
    d.toDateString() === hoy.toDateString()
      ? "Hoy"
      : d.toDateString() === ayer.toDateString()
      ? "Ayer"
      : d.toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "short", year: d.getFullYear() === hoy.getFullYear() ? undefined : "numeric" });
  return (
    <div className="flex justify-center py-1" role="separator">
      <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-medium text-slate-500 shadow-sm">{texto}</span>
    </div>
  );
}

/** Los mensajes del acuerdo (💰 propuesta, 📋 pedido) como tarjeta, no como burbuja. */
function TarjetaAcuerdo({ message: m }: { message: ChatMessage }) {
  const [titulo, ...resto] = m.text.replace(/^(💰|📋)\s*/, "").split(" · ");
  return (
    <div className="w-full max-w-sm rounded-2xl border border-amber-200 bg-amber-50/95 px-4 py-3 text-sm text-amber-950 shadow-sm">
      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-700">
        <span aria-hidden>{m.text.startsWith("💰") ? "💰" : "📋"}</span>
        {titulo}
      </p>
      {resto.length > 0 && (
        <ul className="mt-1.5 space-y-0.5">
          {resto.map((parte, i) => (
            <li key={i} className={i === 0 ? "text-base font-bold" : "break-words text-amber-900"}>{parte}</li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-right text-[10px] text-amber-700/70">{hora(m.createdAt)}</p>
    </div>
  );
}

/** Foto de la lista de chats. Si la otra parte tiene perfil público, tocarla
 *  saca un globito que nace de la foto con "Ver perfil"; si no, abre el hilo
 *  como el resto de la fila. */
function FotoConPerfil({
  name,
  color,
  avatarUrl,
  profileHref,
  sinLeer,
  open,
  onToggle,
  onClose,
  onAbrirHilo,
}: {
  name: string;
  color: string;
  avatarUrl?: string | null;
  profileHref?: string | null;
  sinLeer: boolean;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onAbrirHilo: () => void;
}) {
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const afuera = (e: PointerEvent) => caja.current && !caja.current.contains(e.target as Node) && onClose();
    const escape = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("pointerdown", afuera);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", afuera);
      document.removeEventListener("keydown", escape);
    };
  }, [open, onClose]);

  return (
    <div ref={caja} className="relative flex shrink-0 items-center self-stretch pl-4 pr-3">
      <button
        type="button"
        onClick={profileHref ? onToggle : onAbrirHilo}
        aria-label={profileHref ? `Opciones de ${name}` : `Abrir conversación con ${name}`}
        aria-expanded={profileHref ? open : undefined}
        className={`relative rounded-full transition-transform ${
          profileHref ? "active:scale-95" : ""
        } ${open ? "ring-2 ring-[rgb(var(--accent-rgb)/0.5)] ring-offset-2" : ""}`}
      >
        <Avatar name={name} color={color} src={avatarUrl} size={42} />
        {/* Punto sobre la foto: se ve quién escribió aunque la fila
            esté cortada por el ancho de la columna. */}
        {sinLeer && (
          <span
            aria-hidden
            className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-red-500 ring-2 ring-white"
          />
        )}
      </button>
      {open && profileHref && (
        // Queda a la derecha de la foto y dentro del alto de la fila: así la
        // columna con scroll no lo corta ni en el último chat.
        <div className="animate-pop-perfil absolute left-[calc(100%-6px)] top-1/2 z-20 -translate-y-1/2">
          <span
            aria-hidden
            className="absolute -left-1.5 top-1/2 size-3 -translate-y-1/2 rotate-45 rounded-[2px] bg-slate-900"
          />
          <Link
            href={profileHref}
            onClick={onClose}
            className="relative flex items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-lg transition-colors hover:bg-slate-800"
          >
            Ver perfil
            <ChevronLeftIcon width={14} height={14} className="rotate-180" />
          </Link>
        </div>
      )}
    </div>
  );
}

/** Menú "⋯" del encabezado del hilo. */
/** El + del oferente: adjuntar o mandar un presupuesto. Si no puede mandar
 *  otro ahora, la opción queda apagada y dice por qué. */
function MenuMas({ open, setOpen, onAdjuntar, onPresupuesto, motivo }: { open: boolean; setOpen: (open: boolean) => void; onAdjuntar: () => void; onPresupuesto: () => void; motivo: string | null }) {
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const afuera = (e: PointerEvent) => caja.current && !caja.current.contains(e.target as Node) && setOpen(false);
    const escape = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", afuera);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", afuera);
      document.removeEventListener("keydown", escape);
    };
  }, [open, setOpen]);

  const opcion = "grid min-h-13 w-full grid-cols-[2.25rem_1fr] items-center gap-3 rounded-xl p-2 text-left transition-colors";
  return (
    <div ref={caja} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label="Adjuntar o enviar presupuesto"
        aria-expanded={open}
        aria-haspopup="menu"
        className={`grid size-11 place-items-center rounded-xl transition-colors ${open ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
      >
        <PlusIcon width={22} height={22} className={`transition-transform ${open ? "rotate-45" : ""}`} />
      </button>
      {open && (
        <div role="menu" className="absolute bottom-full left-0 z-30 mb-2 w-64 rounded-2xl bg-white p-1.5 shadow-xl ring-1 ring-slate-200">
          <button type="button" role="menuitem" onClick={() => { setOpen(false); onAdjuntar(); }} className={`${opcion} hover:bg-slate-100`}>
            <span className="grid size-9 place-items-center rounded-lg bg-slate-100 text-slate-600"><PaperclipIcon width={18} height={18} /></span>
            <span><b className="block text-sm font-semibold text-slate-900">Adjuntar</b><small className="block text-xs text-slate-500">Foto o PDF, hasta 8 MB</small></span>
          </button>
          <button type="button" role="menuitem" disabled={Boolean(motivo)} onClick={() => { setOpen(false); onPresupuesto(); }} className={`${opcion} enabled:hover:bg-slate-100 disabled:cursor-not-allowed`}>
            <span className={`grid size-9 place-items-center rounded-lg ${motivo ? "bg-slate-100 text-slate-400" : "bg-emerald-50 text-pro"}`}><ClipboardIcon width={18} height={18} /></span>
            <span><b className={`block text-sm font-semibold ${motivo ? "text-slate-400" : "text-slate-900"}`}>Enviar presupuesto</b><small className="block text-xs text-slate-500">{motivo ?? "Monto, días y qué incluye"}</small></span>
          </button>
        </div>
      )}
    </div>
  );
}

function MenuHilo({ profileHref, onDenunciar }: { profileHref?: string | null; onDenunciar: () => void }) {
  const [open, setOpen] = useState(false);
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const afuera = (e: MouseEvent) => caja.current && !caja.current.contains(e.target as Node) && setOpen(false);
    const escape = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", afuera);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", afuera);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={caja} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label="Más opciones"
        aria-expanded={open}
        className="flex size-9 items-center justify-center rounded-full text-lg leading-none text-slate-500 transition-colors hover:bg-white/70"
      >
        ⋯
      </button>
      {open && (
        <div className="glass glass-solid animate-reveal-down absolute right-0 z-30 mt-1 w-48 overflow-hidden rounded-xl py-1 text-sm shadow-xl">
          {profileHref && (
            <Link href={profileHref} onClick={() => setOpen(false)} className="block px-3.5 py-2 text-slate-700 hover:bg-white/70">
              Ver perfil
            </Link>
          )}
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onDenunciar();
            }}
            className="block w-full px-3.5 py-2 text-left text-red-600 hover:bg-red-50"
          >
            Denunciar
          </button>
        </div>
      )}
    </div>
  );
}

/** La línea de "hasta acá habías leído", dentro del hilo. */
function SeparadorNuevos() {
  return (
    <div className="flex items-center gap-2 pt-1" role="separator">
      <span className="h-px flex-1 bg-red-200" aria-hidden />
      <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-500">
        Mensajes nuevos
      </span>
      <span className="h-px flex-1 bg-red-200" aria-hidden />
    </div>
  );
}

/** Imagen o PDF dentro de la burbuja. */
function Attachment({ message: m, own }: { message: ChatMessage; own: boolean }) {
  const isImage = m.attachmentType?.startsWith("image/");

  if (isImage) {
    return (
      <a href={m.attachmentUrl!} target="_blank" rel="noopener noreferrer" className="mb-1.5 block">
        {/* <img> y no next/image: son archivos que suben los usuarios, sin
            dimensiones conocidas. Se muestra achicada (fotoChica); el enlace
            abre la original. */}
        <img
          src={fotoChica(m.attachmentUrl!, 640)}
          loading="lazy"
          alt={m.attachmentName ?? "Imagen adjunta"}
          className="max-h-60 w-auto max-w-full rounded-xl object-cover"
          decoding="async"
        />
      </a>
    );
  }

  return (
    <a
      href={m.attachmentUrl!}
      target="_blank"
      rel="noopener noreferrer"
      className={`mb-1.5 flex items-center gap-2.5 rounded-xl p-2 transition-colors ${
        own ? "bg-white/15 hover:bg-white/25" : "bg-white/55 hover:bg-white/75"
      }`}
    >
      <span
        className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${
          own ? "bg-white/20" : "bg-white/60 text-slate-500"
        }`}
      >
        <FileIcon width={18} height={18} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-xs font-semibold">
          {m.attachmentName ?? "Archivo"}
        </span>
        <span className={`text-[10px] ${own ? "text-white/70" : "text-slate-400"}`}>
          PDF{m.attachmentSize ? ` · ${formatBytes(m.attachmentSize)}` : ""}
        </span>
      </span>
    </a>
  );
}
