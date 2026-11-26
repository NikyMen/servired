"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ANALISIS_ALTO, ANALISIS_ANCHO, analizarDocumento, conMargen, diferencia, recorteDocumento, recorteEnFoto } from "@/lib/document-capture";

type Recorte = { x: number; y: number; width: number; height: number };
type Fuente = CanvasImageSource & { width?: number; height?: number };

/** Fotogramas buenos seguidos antes de disparar (~0,5 s). */
const BUENAS = 3;
/** Lado largo máximo de la foto final: se lee todo y pesa bastante menos que 8 MB. */
const LADO_MAXIMO = 3200;
const PESO_MAXIMO = 7.5 * 1024 * 1024;

type ImageCaptureLike = { takePhoto: () => Promise<Blob> };
declare global { interface Window { ImageCapture?: new (track: MediaStreamTrack) => ImageCaptureLike } }

function miniatura(fuente: Fuente, crop: Recorte) {
  const canvas = document.createElement("canvas");
  canvas.width = ANALISIS_ANCHO; canvas.height = ANALISIS_ALTO;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return new Uint8Array();
  ctx.drawImage(fuente, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
  return analizarDocumento(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height).gris;
}

async function aJpeg(fuente: Fuente, crop: Recorte) {
  const escala = Math.min(1, LADO_MAXIMO / Math.max(crop.width, crop.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(crop.width * escala); canvas.height = Math.round(crop.height * escala);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(fuente, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
  const blob = (calidad: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", calidad));
  const alta = await blob(0.92);
  return alta && alta.size > PESO_MAXIMO ? blob(0.8) : alta;
}

/** Foto a resolución completa del sensor, si el navegador la ofrece y responde rápido. */
async function fotoCompleta(track: MediaStreamTrack) {
  if (!window.ImageCapture) return null;
  try {
    const blob = await Promise.race([
      new window.ImageCapture(track).takePhoto(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    return blob ? await createImageBitmap(blob) : null;
  } catch { return null; }
}

export function DocumentCamera({ label, onCapture, onClose }: { label: string; onCapture: (file: File) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [mensaje, setMensaje] = useState("Abriendo cámara…");
  const [progreso, setProgreso] = useState(0);
  const [aspecto, setAspecto] = useState(16 / 9);
  const [lista, setLista] = useState(false);
  const [tomando, setTomando] = useState(false);
  const callbacks = useRef({ onCapture, onClose });
  callbacks.current = { onCapture, onClose };
  const disparar = useRef<() => void>(() => {});

  useEffect(() => {
    let activo = true, timer: ReturnType<typeof setTimeout> | undefined;
    let stream: MediaStream | undefined;
    let anterior: Uint8Array | undefined, buenas = 0, capturando = false;
    const canvas = document.createElement("canvas");
    canvas.width = ANALISIS_ANCHO; canvas.height = ANALISIS_ALTO;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const parar = () => { stream?.getTracks().forEach((track) => track.stop()); clearTimeout(timer); };
    const ocultar = () => { if (document.hidden) callbacks.current.onClose(); };
    document.addEventListener("visibilitychange", ocultar);

    async function capturar() {
      const video = videoRef.current;
      const track = stream?.getVideoTracks()[0];
      if (!activo || capturando || !video?.videoWidth || !track) return;
      capturando = true;
      setTomando(true);
      setMensaje("Tomando foto…");
      navigator.vibrate?.(40);
      const vw = video.videoWidth, vh = video.videoHeight;
      const marco = recorteDocumento(vw, vh);
      const recorteVideo = conMargen(marco, vw, vh);
      // Copia del fotograma ya mismo: si la foto completa falla, se usa esta.
      const cuadro = document.createElement("canvas");
      cuadro.width = vw; cuadro.height = vh;
      cuadro.getContext("2d")?.drawImage(video, 0, 0);
      let fuente: Fuente = cuadro, recorte = recorteVideo;
      const foto = await fotoCompleta(track);
      if (foto && (foto.width > foto.height) === (vw > vh)) {
        const enFoto = conMargen(recorteEnFoto(marco, { width: vw, height: vh }, foto), foto.width, foto.height);
        // Solo si de verdad muestra lo mismo que el marco y tiene más resolución.
        if (enFoto.width > recorteVideo.width * 1.15 && diferencia(miniatura(foto, enFoto), miniatura(cuadro, recorteVideo)) < 28) {
          fuente = foto; recorte = enFoto;
        }
      }
      const blob = await aJpeg(fuente, recorte);
      foto?.close();
      if (!activo) return;
      if (!blob) { capturando = false; buenas = 0; setTomando(false); setMensaje("No pudimos tomar la foto. Intentá de nuevo."); return; }
      parar();
      callbacks.current.onCapture(new File([blob], `${label.replace(/\s+/g, "-")}.jpg`, { type: "image/jpeg" }));
      callbacks.current.onClose();
    }
    disparar.current = () => { void capturar(); };

    function analizar() {
      const video = videoRef.current;
      if (!activo || capturando) return;
      if (video && ctx && video.readyState >= 2 && video.videoWidth) {
        const crop = recorteDocumento(video.videoWidth, video.videoHeight);
        ctx.drawImage(video, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
        const resultado = analizarDocumento(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, anterior);
        anterior = resultado.gris;
        buenas = resultado.mensaje ? 0 : buenas + 1;
        setProgreso(buenas);
        setMensaje(resultado.mensaje ?? "¡Bien! No te muevas…");
        if (buenas >= BUENAS) { void capturar(); return; }
      }
      timer = setTimeout(analizar, 150);
    }

    async function iniciar() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error();
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
        if (!activo) return parar();
        const track = stream.getVideoTracks()[0];
        // Enfoque continuo donde se puede elegir; si el navegador no lo soporta, sigue igual.
        void track?.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => {});
        const video = videoRef.current;
        if (!video) return parar();
        video.srcObject = stream;
        await video.play();
        if (!activo) return parar();
        setAspecto(video.videoWidth / video.videoHeight || 16 / 9);
        setLista(true);
        setMensaje("Poné el DNI dentro del marco. Se saca solo, o tocá el botón.");
        timer = setTimeout(analizar, 300);
      } catch {
        parar();
        if (activo) setMensaje("No pudimos abrir la cámara. Permití su uso en el navegador o cerrá y elegí Galería.");
      }
    }
    void iniciar();
    return () => { activo = false; parar(); document.removeEventListener("visibilitychange", ocultar); };
  }, [label]);

  useEffect(() => {
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") callbacks.current.onClose(); };
    const previo = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", escape);
    return () => { document.body.style.overflow = overflow; document.removeEventListener("keydown", escape); previo?.focus(); };
  }, []);

  const marco = recorteDocumento(aspecto, 1);
  return createPortal(<div role="dialog" aria-modal="true" aria-label={`Escanear ${label}`} className="fixed inset-0 z-[2000] flex flex-col items-center justify-center gap-3 overflow-y-auto bg-slate-950 p-4 text-white">
    <h2 className="text-lg font-bold">{label}</h2>
    <div className="relative shrink-0 overflow-hidden rounded-xl" style={{ aspectRatio: aspecto, width: `min(100%, 42rem, ${62 * aspecto}dvh)` }}>
      <video ref={videoRef} autoPlay muted playsInline className="size-full object-contain" />
      <div className={`pointer-events-none absolute rounded-xl border-4 transition-colors ${progreso ? "border-emerald-400" : "border-white"} shadow-[0_0_0_999px_rgb(0_0_0_/_0.5)]`} style={{ left: `${marco.x / aspecto * 100}%`, top: `${marco.y * 100}%`, width: `${marco.width / aspecto * 100}%`, height: `${marco.height * 100}%` }} />
      {tomando && <div className="pointer-events-none absolute inset-0 animate-pulse bg-white/30" />}
    </div>
    <p role="status" className="min-h-10 max-w-lg text-center text-sm">{mensaje}</p>
    <div className="flex items-center gap-3">
      <button type="button" onClick={onClose} className="rounded-xl border border-white/50 px-5 py-3 font-semibold">Cerrar</button>
      <button autoFocus type="button" onClick={() => disparar.current()} disabled={!lista || tomando} aria-label="Sacar foto ahora" className="flex size-16 items-center justify-center rounded-full border-4 border-white bg-white/20 disabled:opacity-40">
        <span className={`size-11 rounded-full ${progreso ? "bg-emerald-400" : "bg-white"}`} />
      </button>
      <span className="w-[5.5rem] text-xs text-white/70">{lista && !tomando ? "Tocá para sacarla ya" : ""}</span>
    </div>
  </div>, document.body);
}
