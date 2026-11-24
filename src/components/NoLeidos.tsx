"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { contarChatsConNoLeidos } from "@/lib/mensajes";
import { habilitarSonido, sonarNotificacion } from "@/lib/sonido";
import type { Mode } from "@/lib/types";

/** Cada cuánto se pregunta si llegó algo. Más liviano que traer los mensajes. */
const POLL_MS = 12000;

/** Ventana en la que no se repite el "ya lo leí" del mismo hilo. */
const MARCA_MS = 3000;

export type Aviso = {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  url: string;
  readAt: string | null;
  createdAt: string;
};

type NoLeidosCtx = {
  /** Mensajes sin leer por conversación. */
  porConversacion: Record<string, number>;
  /** Chats con algo sin leer: el número del globito, uno por chat. */
  total: number;
  /** El que mira abrió el hilo: baja el contador acá y en el servidor. */
  marcarLeida: (id: string) => void;
  /** Hilo que está a la vista. No suena ni se cuenta mientras se lo mira. */
  mirandoHilo: (id: string | null) => void;
  /** Últimos avisos de la campanita, más nuevos primero. */
  avisos: Aviso[];
  /** Avisos sin leer: el número del globito de la campanita. */
  avisosSinLeer: number;
  /** Al abrir la campanita se da por visto todo lo que había. */
  marcarAvisosLeidos: () => void;
  /** Borra un aviso (o todos, sin id). Se ve al instante; el servidor confirma. */
  borrarAvisos: (id?: string) => Promise<void>;
  /**
   * Chats sin leer del OTRO lado (en Busco, los de Ofrezco y al revés).
   * Quien busca y ofrece a la vez tiene que ver que le escribieron sin
   * cambiar de solapa.
   */
  otroModo: OtroModo;
};

export type OtroModo = { total: number; conversaciones: string[] };
const OTRO_MODO_VACIO: OtroModo = { total: 0, conversaciones: [] };

// Valores por defecto para que <Chat> siga funcionando fuera del provider
// (por ejemplo si algún día se lo usa en una pantalla suelta).
const Ctx = createContext<NoLeidosCtx>({
  porConversacion: {},
  total: 0,
  marcarLeida: () => {},
  mirandoHilo: () => {},
  avisos: [],
  avisosSinLeer: 0,
  marcarAvisosLeidos: () => {},
  borrarAvisos: async () => {},
  otroModo: OTRO_MODO_VACIO,
});

export const useNoLeidos = () => useContext(Ctx);

/**
 * Un solo poll para toda la pantalla.
 *
 * El globito lo miran tres lugares (header, barra inferior y botón flotante) y
 * el chat necesita el detalle por hilo: si cada uno consultara por su cuenta
 * serían cuatro pedidos iguales cada doce segundos, y el sonido sonaría
 * cuatro veces.
 */
export function NoLeidosProvider({
  mode,
  activo,
  children,
}: {
  mode: Mode;
  /** Sin sesión no hay bandeja: ni poll ni sonido. */
  activo: boolean;
  children: React.ReactNode;
}) {
  const esPro = mode === "pro";
  const [porConversacion, setPorConversacion] = useState<Record<string, number>>({});
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const [avisosSinLeer, setAvisosSinLeer] = useState(0);
  const [otroModo, setOtroModo] = useState<OtroModo>(OTRO_MODO_VACIO);
  const previoOtro = useRef<number | null>(null);

  // El snapshot anterior: el sonido sale de comparar, no de que haya sin leer
  // (si no, sonaría en loop mientras quede algo pendiente).
  const previo = useRef<Record<string, number> | null>(null);
  const previoAvisos = useRef<number | null>(null);
  const hiloALaVista = useRef<string | null>(null);
  const ultimaMarca = useRef<Record<string, number>>({});

  const aplicar = useCallback(
    (datos: { porConversacion?: Record<string, number>; otroModo?: OtroModo; avisos?: { total: number; items: Aviso[] } }, silencioso = false) => {
      const nuevo = datos.porConversacion ?? {};
      const anterior = previo.current;

      // En la primera respuesta no suena: lo que ya estaba sin leer no es nuevo.
      if (!silencioso && anterior) {
        const llegoAlgo = Object.entries(nuevo).some(([id, n]) => {
          if (n <= (anterior[id] ?? 0)) return false;
          // Con el hilo abierto y la pestaña a la vista el usuario ya lo está
          // viendo; en segundo plano sí conviene avisarle.
          return !(id === hiloALaVista.current && document.visibilityState === "visible");
        });
        // Una propuesta o una solicitud por vencer también merecen el sonido,
        // pero uno solo: suena si subió algo, no una vez por cosa que subió.
        const avisoNuevo = datos.avisos != null && previoAvisos.current != null && datos.avisos.total > previoAvisos.current;
        // Un chat nuevo del otro lado también suena: no se lo está mirando.
        const otroNuevo = datos.otroModo != null && previoOtro.current != null && datos.otroModo.total > previoOtro.current;
        if (llegoAlgo || avisoNuevo || otroNuevo) sonarNotificacion();
      }

      previo.current = nuevo;
      /* Si el poll trae lo mismo que ya había, se devuelve el estado anterior:
         así React no vuelve a dibujar el encabezado, la barra de abajo y el
         chat cada 12 segundos por nada. */
      setPorConversacion((actual) => (igual(actual, nuevo) ? actual : nuevo));
      // "Marcar leído" no lo trae: se conserva lo último que dijo el poll.
      if (datos.otroModo) {
        previoOtro.current = datos.otroModo.total;
        const otro = datos.otroModo;
        setOtroModo((actual) => (igual(actual, otro) ? actual : otro));
      }
      if (datos.avisos) {
        previoAvisos.current = datos.avisos.total;
        const items = datos.avisos.items;
        setAvisos((actual) => (igual(actual, items) ? actual : items));
        setAvisosSinLeer(datos.avisos.total);
      }
    },
    []
  );

  // Poll del resumen. A diferencia del chat, sigue con la pestaña en segundo
  // plano: avisar de un mensaje mientras mirás otra pestaña es justamente para
  // lo que existe esto.
  useEffect(() => {
    if (!activo) {
      previo.current = null;
      previoAvisos.current = null;
      previoOtro.current = null;
      setOtroModo(OTRO_MODO_VACIO);
      setPorConversacion({});
      setAvisos([]);
      setAvisosSinLeer(0);
      return;
    }
    let cancelado = false;
    let consultando = false;
    const controller = new AbortController();

    async function consultar() {
      if (cancelado || consultando || document.hidden || !navigator.onLine) return;
      consultando = true;
      try {
        const res = await fetch(`/api/conversaciones/no-leidos${esPro ? "?como=pro" : ""}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok || cancelado) return;
        const data = await res.json();
        if (!cancelado) aplicar(data);
      } catch {
        // Se cayó la red un segundo: el próximo tick reintenta solo.
      } finally {
        consultando = false;
      }
    }

    consultar();
    const timer = setInterval(consultar, POLL_MS);
    // Al volver a la pestaña se refresca sin esperar los doce segundos.
    document.addEventListener("visibilitychange", consultar);
    window.addEventListener("focus", consultar);
    return () => {
      cancelado = true;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", consultar);
      window.removeEventListener("focus", consultar);
    };
  }, [activo, esPro, aplicar]);

  // El audio arranca suspendido hasta que la persona toca algo: se lo despierta
  // en el primer gesto, si no el primer mensaje llega mudo.
  useEffect(() => {
    if (!activo) return;
    const despertar = () => habilitarSonido();
    window.addEventListener("pointerdown", despertar, { once: true });
    window.addEventListener("keydown", despertar, { once: true });
    return () => {
      window.removeEventListener("pointerdown", despertar);
      window.removeEventListener("keydown", despertar);
    };
  }, [activo]);

  const marcarLeida = useCallback(
    async (id: string) => {
      const ahora = Date.now();
      // El chat llama a esto cada vez que entra algo al hilo abierto: sin freno
      // sería un UPDATE por mensaje recibido.
      if (ahora - (ultimaMarca.current[id] ?? 0) < MARCA_MS) return;
      ultimaMarca.current[id] = ahora;

      // Baja el globito en el acto; el servidor confirma con el resumen nuevo.
      // Se escribe el cero aunque el hilo no esté en el mapa: antes del primer
      // poll el chat se guía por el número que trajo el servidor al renderizar.
      setPorConversacion((prev) => (prev[id] === 0 ? prev : { ...prev, [id]: 0 }));
      if (previo.current) previo.current = { ...previo.current, [id]: 0 };

      try {
        const res = await fetch(`/api/conversaciones/${id}/leido`, { method: "POST" });
        if (!res.ok) return;
        // Silencioso: acá los contadores sólo bajan, nada que anunciar.
        aplicar(await res.json(), true);
      } catch {
        // El próximo poll lo vuelve a dejar en su lugar.
      }
    },
    [aplicar]
  );

  const mirandoHilo = useCallback((id: string | null) => {
    hiloALaVista.current = id;
  }, []);

  const marcarAvisosLeidos = useCallback(async () => {
    // Baja el globito en el acto; el próximo poll lo confirma.
    setAvisosSinLeer(0);
    previoAvisos.current = 0;
    setAvisos((current) => current.map((aviso) => (aviso.readAt ? aviso : { ...aviso, readAt: new Date().toISOString() })));
    await fetch("/api/avisos/leido", { method: "POST" }).catch(() => {});
  }, []);

  const borrarAvisos = useCallback(async (id?: string) => {
    const borradoSinLeer = avisos.some((aviso) => (!id || aviso.id === id) && !aviso.readAt);
    setAvisos((current) => (id ? current.filter((aviso) => aviso.id !== id) : []));
    if (!id) {
      setAvisosSinLeer(0);
      previoAvisos.current = 0;
    } else if (borradoSinLeer) {
      // Bajar el contador sin que el próximo poll lo tome como "llegó algo".
      setAvisosSinLeer((n) => Math.max(0, n - 1));
      previoAvisos.current = Math.max(0, (previoAvisos.current ?? 1) - 1);
    }
    await fetch("/api/avisos", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(id ? { id } : { todos: true }),
    }).catch(() => {});
  }, [avisos]);

  const valor = useMemo<NoLeidosCtx>(
    () => ({
      porConversacion,
      total: contarChatsConNoLeidos(porConversacion),
      marcarLeida,
      mirandoHilo,
      avisos,
      avisosSinLeer,
      marcarAvisosLeidos,
      borrarAvisos,
      otroModo,
    }),
    [porConversacion, marcarLeida, mirandoHilo, avisos, avisosSinLeer, marcarAvisosLeidos, borrarAvisos, otroModo]
  );

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

/**
 * El globito rojo con el número.
 *
 * Rojo y no el color del modo: es un aviso, tiene que despegarse del acento de
 * la pantalla en vez de confundirse con él.
 */
export function NoLeidosBadge({
  n,
  className = "",
  label,
}: {
  n: number;
  className?: string;
  /** Qué se cuenta, para el lector de pantalla. Por defecto, chats. */
  label?: string;
}) {
  if (n <= 0) return null;
  return (
    <span
      className={`inline-flex min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] leading-[18px] font-bold text-white ring-2 ring-white/80 ${className}`}
    >
      {/* Visualmente se corta en 9+, pero el número real se dice completo. */}
      <span aria-hidden>{n > 9 ? "9+" : n}</span>
      <span className="sr-only">
        {label ?? (n === 1 ? "1 chat sin leer" : `${n} chats sin leer`)}
      </span>
    </span>
  );
}

/** Igualdad por contenido de lo que trae el poll (objetos chicos de JSON). */
function igual(a: unknown, b: unknown) {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}
