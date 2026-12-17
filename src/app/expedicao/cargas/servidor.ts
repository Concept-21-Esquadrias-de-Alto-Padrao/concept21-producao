import "server-only";
import { getCurrentPermissionFlags, HttpError, requireAuthenticatedProfile } from "@/lib/server-access";
import { canAccessModule, MODULE_ACCESS } from "@/lib/module-access";
import { isPilotEnvironment } from "../piloto-parcial/environment";
import { doRegistro, estadoVazio, type EstadoSalvo, type Registro, type SessaoCarga } from "./catalogo";
export async function acessoCargas(movimentar = false) {
  if (!isPilotEnvironment()) throw new HttpError(404, "Recurso indisponível.");
  const ctx = await requireAuthenticatedProfile();
  const access = await getCurrentPermissionFlags(["production.pointing.perform", "production.shipping.manage",
    ...MODULE_ACCESS.prods, "production.prods.import_pieces", "production.prods.manage_pieces"], ctx);
  const podeDespachar = access.isMaster || access.permissions["production.shipping.manage"];
  if (!podeDespachar && (movimentar || !access.permissions["production.pointing.perform"])) {
    throw new HttpError(403, "Seu perfil não tem permissão para esta operação na Expedição.");
  }
  if (movimentar) {
    const {
      data,
      error
    } = await ctx.admin.auth.admin.getUserById(ctx.authUserId);
    if (error || !data.user?.email_confirmed_at) throw new HttpError(403, "A saída e o recebimento exigem um usuário confirmado.");
  }
  return {
    ...ctx,
    podeDespachar,
    podeVerDesenhos: canAccessModule(access, MODULE_ACCESS.prods),
    podeVincularPdf: access.isMaster || Boolean(access.permissions["production.prods.import_pieces"] || access.permissions["production.prods.manage_pieces"]),
  };
}
type Contexto = Awaited<ReturnType<typeof acessoCargas>>;
async function lerCatalogo(ctx: Contexto) {
  const linhas: Registro[] = [];
  // A API pode limitar cada página. A chave fixa torna a leitura determinística.
  for (let inicio = 0; ; inicio += 250) {
    const {
      data,
      error
    } = await ctx.admin.from("production_hml_load_catalog").select("*").eq("company_id", ctx.profile.company_id).order("number", {
      ascending: false
    }).range(inicio, inicio + 249);
    if (error) throw new Error("Não foi possível consultar os romaneios emitidos.");
    linhas.push(...(data as Registro[]));
    if (data.length < 250) break;
  }
  return linhas.map(doRegistro);
}
export async function lerCarga(ctx: Contexto) {
  const [fila, documentos] = await Promise.all([ctx.admin.from("production_hml_load_routes").select("revision,state,request_id").eq("company_id", ctx.profile.company_id).maybeSingle(), lerCatalogo(ctx)]);
  if (fila.error) throw new Error("Não foi possível ler as cargas da Expedição.");
  const estado = fila.data?.state as EstadoSalvo | undefined ?? estadoVazio();
  const sessao: SessaoCarga = {
    estado: {
      ...estado,
      documentos
    },
    revisao: fila.data?.revision ?? 0,
    podeDespachar: ctx.podeDespachar
  };
  return {
    sessao,
    ultimoPedido: fila.data?.request_id as string | undefined
  };
}
