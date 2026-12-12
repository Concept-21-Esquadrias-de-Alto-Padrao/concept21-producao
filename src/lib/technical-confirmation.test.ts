import { readFile } from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { validateConfirmationAccess } from "./technical-confirmation";
import { confirmationHandler } from "../../supabase/functions/technical-receipt-confirm/handler";

const company = "00000000-0000-4000-8000-000000000001";
const actor = "00000000-0000-4000-8000-000000000002";
const delivery = "00000000-0000-4000-8000-000000000003";
const order = "00000000-0000-4000-8000-000000000004";
const prod = "00000000-0000-4000-8000-000000000005";
const peer = "integration-test-only";
const source = "https://production.example.test";
const target = "https://technical.example.test";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const migration = (name: string) => readFile("integrations/technical-receipt/" + name, "utf8");

describe("autorização e confirmação de uma entrega", () => {
  let db: PGlite;
  let version: string;

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table companies(id uuid primary key);
      create table production_contracts(id uuid primary key,company_id uuid,contract_number text,active boolean);
      create table production_prods(id uuid primary key,company_id uuid,contract_id uuid,prod_number text,external_source text,external_id text);
      create table production_prod_lifecycle(prod_id uuid,archived_at timestamptz,historical_recorded_at timestamptz);
      create table production_contract_lifecycle(contract_id uuid,archived_at timestamptz);
      create table production_technical_receipts(prod_id uuid,company_id uuid,delivery_id uuid,order_id uuid,source text,version text);
      create table profiles(id uuid, company_id uuid, status text, is_master boolean);
      create table user_roles(profile_id uuid,company_id uuid,role_id uuid);
      create table roles(id uuid,company_id uuid,active boolean);
      create table role_permissions(role_id uuid,company_id uuid,permission_id uuid);
      create table permissions(id uuid,key text);
      create table technical_prod_batches(id uuid primary key,company_id uuid,contract_id uuid,batch_number text,approved_snapshot jsonb,
        approved_at timestamptz,current_revision int,deleted_at timestamptz,status text);
      create table technical_department_deliveries(id uuid primary key,company_id uuid,prod_batch_id uuid,status text,department text,
        delivery_type text,delivered_at timestamptz,created_at timestamptz,updated_at timestamptz);
      create table technical_department_confirmations(id uuid primary key default gen_random_uuid(),company_id uuid,delivery_id uuid,
        status text,notes text,confirmed_at timestamptz default now(),created_at timestamptz default now());
      create table technical_fabrication_imports(id uuid primary key,prod_batch_id uuid);
    `);
    await db.exec(await migration("technical.sql"));
    await db.exec(await migration("confirmation-tickets.sql"));
    await db.exec(await migration("confirmation-channel.sql"));
    await db.exec(await migration("confirmation-channel.sql"));
    await db.query("insert into companies values($1)",[company]);
    await db.query("insert into production_contracts values($1,$1,'QA',true)",[company]);
    await db.query("insert into production_prods values($1,$2,$2,'1',$3,$4)",[prod,company,"tecnico:"+company,order]);
    await db.query("insert into profiles values($1,$2,'active',false)",[actor,company]);
    await db.query("insert into roles values($1,$1,true)",[company]);
    await db.query("insert into user_roles values($1,$2,$2)",[actor,company]);
    await db.query("insert into permissions values($1,'production.prods.receive_technical_order')",[company]);
    await db.query("insert into role_permissions values($1,$1,$1)",[company]);
    await db.query("insert into technical_prod_batches values($1,$2,$2,'QA_PROD1',$3,now(),1,null,'aprovado')",
      [order,company,JSON.stringify({pieces:[{piece_id:prod,piece:{code:"P01",quantity:1,measured_width_mm:900,measured_height_mm:2100}}]})]);
    await db.query("insert into technical_department_deliveries values($1,$2,$3,'entregue','producao','ordem_producao',now(),now(),now())",
      [delivery,company,order]);
    await db.query("insert into technical_receipt_private.peers values($1,$1,sha256(convert_to($2,'UTF8')))",[company,peer]);
    const list = await db.query<{v:string}>("select (public.technical_receipt_exchange($1,$2,'QA','1')->0->>'version') as v",[peer,company]);
    version = list.rows[0].v;
    await db.query("insert into production_technical_receipts values($1,$2,$3,$4,$5,$6)",[prod,company,delivery,order,"tecnico:"+company,version]);
  }, 30000);
  afterAll(async () => { await db?.close(); });

  async function issue() {
    const ticket = randomBytes(32).toString("hex");
    const {rows} = await db.query<{ok:boolean}>("select public.production_issue_receipt_confirmation($1,$2,$3,$4,$5,$6) as ok",
      [prod,actor,delivery,version,hash(ticket),hash(peer)]);
    expect(rows[0].ok).toBe(true);
    return ticket;
  }
  const redeem = async (ticket: string) => (await db.query<{scope:unknown}>(
    "select public.production_redeem_receipt_confirmation($1,$2) as scope",[ticket,peer])).rows[0].scope;

  it("exige aprovação do Portal e informa o primeiro acesso, a sessão expirada e a manutenção", async () => {
    for (const [status,body,problem] of [
      [403,{allowed:false},"portal_denied"],[401,{allowed:false},"session"],
      [503,{maintenance:true},"maintenance"],[200,{allowed:true,pilot:false},"portal_denied"],
      [503,{},"portal_unavailable"],
    ] as const) {
      await expect(validateConfirmationAccess(source,"test-session",async()=>Response.json(body,{status})))
        .rejects.toMatchObject({problem});
    }
    const portal = vi.fn(async () => Response.json({allowed:true}));
    await validateConfirmationAccess(source,"test-session",portal);
    expect(portal).toHaveBeenCalledWith(source+"/api/internal/module-access",expect.objectContaining({
      body:JSON.stringify({moduleKey:"production"}),headers:expect.objectContaining({Authorization:"Bearer test-session"}),
    }));
  });

  it("descarta autorizações vencidas, de outra revisão ou de operador com vínculo revogado", async () => {
    const expired = await issue();
    await db.query("update production_receipt_private.confirmation_tickets set expires_at=now()-interval '1 second' where digest=decode($1,'hex')",[hash(expired)]);
    expect(await redeem(expired)).toBeNull();
    const changed = await issue();
    await db.query("update production_technical_receipts set version='outra' where prod_id=$1",[prod]);
    expect(await redeem(changed)).toBeNull();
    await db.query("update production_technical_receipts set version=$1 where prod_id=$2",[version,prod]);
    const revoked = await issue();
    await db.query("update profiles set status='inactive' where id=$1",[actor]);
    expect(await redeem(revoked)).toBeNull();
    await db.query("update profiles set status='active' where id=$1",[actor]);
  });

  it("mantém a consulta pública restrita à leitura e a gravação restrita ao serviço autorizado", async () => {
    const result = await db.query<{a:boolean;b:boolean;c:boolean;d:boolean}>(`
      select has_function_privilege('anon','public.technical_confirm_production_receipt(text,uuid,text,text,uuid,text,uuid)','execute') a,
        has_function_privilege('authenticated','public.technical_confirm_production_receipt(text,uuid,text,text,uuid,text,uuid)','execute') b,
        has_function_privilege('service_role','public.technical_confirm_production_receipt(text,uuid,text,text,uuid,text,uuid)','execute') c,
        has_function_privilege('authenticated','public.production_issue_receipt_confirmation(uuid,uuid,uuid,text,text,text)','execute') d`);
    expect(result.rows[0]).toEqual({a:false,b:false,c:true,d:false});
  });

  it("explica a recusa de primeiro acesso retornada pelo Técnico", async () => {
    const scope = { company,contract:"QA",prod:"1",actor,delivery,version };
    const request: typeof fetch = async url => String(url).startsWith(source)
      ? Response.json(scope)
      : Response.json({code:"42501",message:"Confirme seu primeiro acesso no Portal Concept21."},{status:403});
    const handle=confirmationHandler({production:source,technical:target,serviceKey:"test-runtime",request});
    const result=await handle(new Request(target,{method:"POST",headers:{
      "x-concept21-receipt-peer":peer,"x-production-apikey":"sb_publishable_test",
    },body:JSON.stringify({ticket:"b".repeat(64)})}));
    expect(result.status).toBe(403);
    expect(await result.json()).toEqual({code:"technical_first_access"});
  });

  it("confirma pelo canal completo, consome cada autorização uma vez e registra o operador atual sem duplicar", async () => {
    const request: typeof fetch = async (url,init) => {
      const input = JSON.parse(String(init?.body));
      if (url===source+"/rest/v1/rpc/production_redeem_receipt_confirmation") {
        expect(new Headers(init?.headers).get("authorization")).toBeNull();
        return Response.json(await redeem(input.p_ticket));
      }
      expect(url).toBe(target+"/rest/v1/rpc/technical_confirm_production_receipt");
      expect(input.p_token).toBe(peer);
      const {rows}=await db.query<{reply:unknown}>("select public.technical_confirm_production_receipt($1,$2,$3,$4,$5,$6,$7) as reply",
        [input.p_token,input.p_company,input.p_contract,input.p_prod,input.p_ack_delivery,input.p_version,input.p_actor]);
      return Response.json(rows[0].reply);
    };
    const handle = confirmationHandler({production:source,technical:target,serviceKey:"test-runtime",request});
    const post = (ticket:string) => handle(new Request(target,{method:"POST",headers:{"x-concept21-receipt-peer":peer,
      "x-production-apikey":"sb_publishable_test"},body:JSON.stringify({ticket})}));
    const first=await issue();
    expect(await (await post(first)).json()).toEqual({confirmed:true});
    expect((await post(first)).status).toBe(403);
    expect(await (await post(await issue())).json()).toEqual({confirmed:true});
    const {rows}=await db.query<{notes:string}>("select notes from technical_department_confirmations where delivery_id=$1",[delivery]);
    expect(rows).toHaveLength(1);
    expect(rows[0].notes).toContain(actor);
  });
});
