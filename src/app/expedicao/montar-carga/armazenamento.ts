"use client";

import { useMemo, useSyncExternalStore } from "react";
import { exemplo } from "./exemplo";
import { aplicar, type Acao, type Estado } from "./modelo";
const inicial = exemplo();
function criarArmazem(temporario: boolean) {
  const chave = temporario ? "c21:teste-aba:cargas:v1" : "c21:hml:cargas:v1";
  const ouvintes = new Set<() => void>();
  let cache = inicial,
    ultima: string | null = null,
    semGravacao = false;
  function area() {
    return temporario ? window.sessionStorage : window.localStorage;
  }
  function ler() {
    if (semGravacao) return cache;
    try {
      const texto = area().getItem(chave);
      if (texto !== ultima) {
        const valor = texto ? JSON.parse(texto) as Estado : inicial;
        cache = valor?.versao === 1 && valor.viagens?.length && Array.isArray(valor.lembretes) && Array.isArray(valor.locais) ? valor : inicial;
        ultima = texto;
      }
    } catch {
      semGravacao = true;
    }
    return cache;
  }
  function ouvir(fn: () => void) {
    const alteracao = (e: StorageEvent) => {
      if (e.key === chave || e.key === null) fn();
    };
    ouvintes.add(fn);
    window.addEventListener("storage", alteracao);
    return () => {
      ouvintes.delete(fn);
      window.removeEventListener("storage", alteracao);
    };
  }
  async function gravar(a: Acao | "reiniciar") {
    function salvar() {
      const novo = a === "reiniciar" ? exemplo() : aplicar(ler(), a);
      const texto = JSON.stringify(novo);
      try {
        area().setItem(chave, texto);
      } catch {
        semGravacao = true;
      }
      cache = novo;
      ultima = texto;
      ouvintes.forEach(fn => fn());
      return novo;
    }
    return navigator.locks ? navigator.locks.request(chave, salvar) : salvar();
  }
  return {
    ouvir,
    ler,
    gravar
  };
}
export function useCargas(temporario: boolean) {
  const armazem = useMemo(() => criarArmazem(temporario), [temporario]);
  const estado = useSyncExternalStore(armazem.ouvir, armazem.ler, () => inicial);
  return {
    estado,
    gravar: armazem.gravar
  };
}
