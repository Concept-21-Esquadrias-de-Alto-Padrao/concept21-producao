"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function EntradaMontagem() {
  const router = useRouter();
  useEffect(() => {
    // Favoritos da primeira versão ainda usam a âncora em Apontamentos.
    if (window.location.hash === "#ordens-de-servico") router.replace("/pointing/montagem");
  }, [router]);
  return <Link href="/pointing/montagem" id="ordens-de-servico"
    className="inline-flex min-h-12 items-center gap-2 rounded-md bg-charcoal px-4 py-2 font-semibold text-white">
    Ordem de serviço da Montagem <ArrowRight size={18} aria-hidden="true"/>
  </Link>;
}
