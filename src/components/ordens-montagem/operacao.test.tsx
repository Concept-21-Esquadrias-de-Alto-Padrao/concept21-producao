import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { chaves, type Ordem, type Quadro } from "@/lib/ordens-montagem/modelo";
import { OrdensOperador } from "./operacao";

vi.mock("@/lib/ordens-montagem/apontar", () => ({ apontarMontagem: vi.fn() }));
vi.mock("@/lib/ordens-montagem/acoes", () => ({ consultarOrdens: vi.fn() }));
function quadro(): Quadro {
  return { ordem: [...chaves], revisao: 1, publicado: "", servicos: chaves.map((chave,i) => ({
    chave, situacao: "liberada", prod: "1", codigo: ["J01-M", "P02", "J03-F"][i],
    obra: ["Residencial Ipê", "Casa Horizonte", "Edifício Cedro"][i], quantidade: i === 1 ? 1 : 2, local: "Sala",
  } as Ordem)) };
}
describe("visão do operador da montagem", () => {
  it("dá ação só ao serviço atual e recolhe o terceiro serviço", () => {
    const html = renderToStaticMarkup(<OrdensOperador inicial={quadro()} podeApontar/>);
    const [inicio, restante] = html.split("<details");
    expect(inicio).toContain("Fazer agora");
    expect(inicio).toContain("Montar 2 marcos");
    expect(inicio).toContain("Montar 1 porta de giro");
    expect(inicio.match(/<button/g)).toHaveLength(1);
    expect(inicio).not.toContain("Edifício Cedro");
    expect(restante).toContain("Edifício Cedro");
    expect(restante).not.toMatch(/\bopen(=|\s|>)/);
    expect(html).not.toContain("Simular");
  });
  it("impede apontamento na consulta e pula serviços bloqueados", () => {
    const q = quadro();
    q.servicos[0].situacao = "bloqueada";
    q.servicos[0].bloqueio = "Aguardando usinagem";
    const html = renderToStaticMarkup(<OrdensOperador inicial={q} podeApontar={false}/>);
    expect(html.indexOf("Casa Horizonte")).toBeLessThan(html.indexOf("Residencial Ipê"));
    expect(html).toContain("Aguardando usinagem");
    expect(html).not.toContain("<button");
  });
  it("mostra o estado final real do turno e diferencia a fila indisponível", () => {
    const q = quadro();
    q.servicos.forEach(o => { o.situacao = "concluida"; });
    expect(renderToStaticMarkup(<OrdensOperador inicial={q} podeApontar/>)).toContain("Montagem do turno concluída");
    expect(renderToStaticMarkup(<OrdensOperador inicial={null} podeApontar/>)).toContain("Tentar de novo");
  });
});
