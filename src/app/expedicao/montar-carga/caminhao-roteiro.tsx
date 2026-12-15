import { corVeiculo, carroceria, rodas, vincos } from "./desenho-viagem";

export function CaminhaoDoRoteiro() {
  return <svg viewBox="0 0 140 56" aria-hidden="true" fill="none">
    <g stroke={corVeiculo.tinta} strokeLinejoin="round" strokeWidth="1.6">
      {carroceria.map((p, i) => <polygon key={i} points={p.pontos.map(([x, y]) => x + "," + y).join(" ")} fill={p.cor} />)}
    </g>
    {vincos.map(([x1, y1, x2, y2], i) => <line key={i} {...{ x1, y1, x2, y2 }}
      stroke={i < 8 || i === vincos.length - 1 ? corVeiculo.sombra : corVeiculo.tinta} strokeWidth="1.3" />)}
    {rodas.map(x => <g key={x}><circle cx={x} cy="42" r="6.6" fill={corVeiculo.tinta} />
      <circle cx={x} cy="42" r="2.8" fill={corVeiculo.papel} /></g>)}
  </svg>;
}
