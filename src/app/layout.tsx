import type { Metadata, Viewport } from "next";
import { Poppins } from "next/font/google";
import { ModeTransition } from "@/components/ModeTransition";
import { AnalyticsTracker } from "@/components/AnalyticsTracker";
import { Suspense } from "react";
import { FranjaPrueba } from "@/components/FranjaPrueba";
import { esTemporadaNavidad } from "@/components/Logo";
import "./globals.css";

const PRUEBA = process.env.ENTORNO_PRUEBA === "1";

/* Poppins servida desde nuestro dominio (next/font la descarga en el build):
   sin la cadena CSS → fonts.googleapis → fonts.gstatic que frenaba el primer
   pintado en el celular. Mientras carga se ve una fuente del sistema con las
   medidas ajustadas, así el texto no salta al cambiar. */
const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
  variable: "--font-poppins",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Cubre los notch/safe-areas de iOS; el layout compensa con env(safe-area-inset-*)
  viewportFit: "cover",
  themeColor: "#ffffff",
};

/* El favicon va por fecha, como el logo: del 1/12 a Reyes lleva el gorro de
   Papá Noel, y después de Reyes vuelve el de siempre. Las cuatro imágenes
   conviven en /public. */
function iconos(): Metadata["icons"] {
  const navidad = esTemporadaNavidad();
  return {
    icon: { url: navidad ? "/icon-navidad.png" : "/icon.png", type: "image/png" },
    apple: navidad ? "/apple-icon-navidad.png" : "/apple-icon.png",
  };
}

const metadataBase: Metadata = {
  title: {
    default: "ServiRed — Encontrá al profesional ideal",
    template: "%s · ServiRed",
  },
  description:
    "Marketplace de servicios que conecta personas con profesionales verificados: plomería, electricidad, limpieza, jardinería y más.",
  // La copia de prueba no tiene que aparecer en Google.
  ...(PRUEBA ? { robots: { index: false, follow: false } } : {}),
};

export function generateMetadata(): Metadata {
  return { ...metadataBase, icons: iconos() };
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className={poppins.variable}>
      <body>
        {/* Vive acá y no en cada layout: el layout raíz no se desmonta al
            navegar, así que es el único que puede notar el cambio de modo. */}
        <ModeTransition />
        <Suspense><AnalyticsTracker /></Suspense>
        {children}
        {PRUEBA && <FranjaPrueba />}
      </body>
    </html>
  );
}
