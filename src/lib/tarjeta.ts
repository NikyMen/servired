import QRCode from "qrcode";

/** Dirección pública completa (para el QR, que se escanea desde otro teléfono). */
export function urlPublica(ruta: string) {
  return `${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}${ruta}`;
}

/** QR en SVG del perfil público. */
export function qrDePerfil(professionalId: string, color = "#0f172a") {
  return QRCode.toString(urlPublica(`/profesionales/${professionalId}`), { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: color, light: "#ffffff" } });
}
