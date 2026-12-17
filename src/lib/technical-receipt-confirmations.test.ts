import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hasRecordedConfirmation, type TechnicalOrder } from "./technical-receipt";

describe("confirmação de ordem técnica", () => {
  let db: PGlite;
  const company = "00000000-0000-4000-8000-000000000001";
  const args = ["local-fixture", company, "QA", "1"];
  async function read() {
    const {rows} = await db.query<{orders: TechnicalOrder[]}>("select public.technical_receipt_exchange($1,$2,$3,$4) as orders", args);
    return rows[0].orders[0];
  }
  async function acknowledge(order: TechnicalOrder) {
    const {rows} = await db.query<{ack: {confirmed: boolean}}>("select public.technical_receipt_exchange($1,$2,$3,$4,$5,$6,$7) as ack",
      [...args, order.deliveryId, order.version, company]);
    return rows[0].ack.confirmed;
  }
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create role anon; create role authenticated;
      create table companies(id uuid primary key);
      create table production_contracts(id uuid primary key, company_id uuid, contract_number text);
      create table technical_prod_batches(id uuid primary key, company_id uuid, contract_id uuid, batch_number text,
        approved_snapshot jsonb, approved_at timestamptz, current_revision int, deleted_at timestamptz, status text);
      create table technical_department_deliveries(id uuid primary key, company_id uuid, prod_batch_id uuid, status text,
        department text, delivery_type text, delivered_at timestamptz, created_at timestamptz, updated_at timestamptz);
      create table technical_department_confirmations(id uuid primary key default gen_random_uuid(), company_id uuid,
        delivery_id uuid, status text, notes text, confirmed_at timestamptz default now(), created_at timestamptz default now());
      create table technical_fabrication_imports(id uuid primary key, prod_batch_id uuid);
      insert into companies values ('${company}');
      insert into production_contracts values ('${company}','${company}','QA');
      insert into technical_prod_batches values ('${company}','${company}','${company}','QA_PROD1',
        '{"pieces":[{"piece_id":"${company}","piece":{"code":"P1","quantity":1,"measured_width_mm":800,"measured_height_mm":500}}]}',
        now(),1,null,'aprovado');
      insert into technical_department_deliveries values ('${company}','${company}','${company}','entregue','producao','ordem_producao',now(),now(),now());
    `);
    await db.exec(await readFile("integrations/technical-receipt/technical.sql","utf8"));
    await db.query("insert into technical_receipt_private.peers values ($1,$1,sha256(convert_to($2,'UTF8')))",[company,args[0]]);
  }, 30000);
  afterAll(async () => { await db?.close(); });

  it("a leitura da ficha considera o último repasse de ordem para a Produção", async () => {
    await db.transaction(async tx => {
      const lookup = async () => (await tx.query<{orders: TechnicalOrder[]}>(
        "select public.technical_receipt_exchange($1,$2,$3,$4) as orders", args)).rows[0].orders;
      await tx.exec("update technical_department_deliveries set department='suprimentos', delivery_type='lista_materiais'");
      expect(await lookup()).toEqual([]);
      await tx.query(`insert into technical_department_deliveries(id,company_id,prod_batch_id,status,department,delivery_type,created_at,delivered_at)
        values(gen_random_uuid(),$1,$1,'entregue','producao','ordem_producao',now(),now())`, [company]);
      expect(await lookup()).toMatchObject([{contract:"QA",prod:"1",deliveryStatus:"entregue"}]);
      await tx.query(`insert into technical_department_deliveries(id,company_id,prod_batch_id,status,department,delivery_type,created_at)
        values(gen_random_uuid(),$1,$1,'devolvido','producao','ordem_producao',now()+interval '1 hour')`, [company]);
      expect(await lookup()).toEqual([]);
      expect((await tx.query("select id from technical_department_confirmations")).rows).toEqual([]);
      await tx.rollback();
    });
  });

  it("consulta uma entrega pendente, confirma uma vez e reconhece a confirmação sem escrever no Técnico", async () => {
    const initial = await read();
    expect(initial.confirmationRecorded).toBe(false);
    expect((await db.query("select id from technical_department_confirmations")).rows).toHaveLength(0);
    expect(await acknowledge(initial)).toBe(true);
    const order = await read();
    expect(order.version).toBe(initial.version);
    expect(order.confirmationRecorded).toBe(true);
    const receipt = {source:order.source, order_id:order.orderId, delivery_id:order.deliveryId, version:order.version};
    expect(hasRecordedConfirmation(receipt,[order])).toBe(true);
    for (const field of ["source","order_id","delivery_id","version"] as const) {
      expect(hasRecordedConfirmation({...receipt,[field]:"diferente"},[order])).toBe(false);
    }
    expect(hasRecordedConfirmation(receipt,[{...order,verified:false}])).toBe(false);
    expect(hasRecordedConfirmation(receipt,[{...order,confirmationRecorded:undefined}])).toBe(false);
    await db.exec(`create function forbid_test_write() returns trigger language plpgsql as $$ begin raise exception 'escrita inesperada'; end $$;
      create trigger no_update before update on technical_department_deliveries for each statement execute function forbid_test_write();
      create trigger no_insert before insert on technical_department_confirmations for each statement execute function forbid_test_write();`);
    try {
      expect(await acknowledge(order)).toBe(true);
      expect(await acknowledge(order)).toBe(true);
      expect((await db.query("select id from technical_department_confirmations")).rows).toHaveLength(1);
    } finally {
      await db.exec("drop trigger no_update on technical_department_deliveries; drop trigger no_insert on technical_department_confirmations;");
    }
  });

  it("rejeita status sem comprovante e uma confirmação sucedida por devolução", async () => {
    await db.exec("update technical_department_deliveries set status='confirmado'; delete from technical_department_confirmations;");
    const missing = await read();
    expect(missing.confirmationRecorded).toBe(false);
    expect(await acknowledge(missing)).toBe(false);
    expect((await db.query("select id from technical_department_confirmations")).rows).toHaveLength(0);
    await db.query(`insert into technical_department_confirmations(company_id,delivery_id,status,confirmed_at)
      values ($1,$1,'confirmado',now()-interval '1 hour'),($1,$1,'devolvido',now())`, [company]);
    const returned = await read();
    expect(returned.confirmationRecorded).toBe(false);
    expect(await acknowledge(returned)).toBe(false);
    expect((await db.query("select id from technical_department_confirmations")).rows).toHaveLength(2);
  });
});
