import type { Metadata } from "next";
import { MiCvPagina } from "@/components/cv/MiCvPagina";

export const metadata: Metadata = { title: "Mi CV", robots: { index: false, follow: false } };

export default function MiCvPage() {
  return <MiCvPagina lado="cliente" />;
}
