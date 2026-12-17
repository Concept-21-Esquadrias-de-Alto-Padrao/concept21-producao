import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { buildDrawingIndex } from "./prod-drawing-source";
import { extractScopeDrawings } from "./scope-drawings";

describe("desenho no cadastro manual", () => {
  let db: PGlite;
  const company = randomUUID(), prod = randomUUID(), other = randomUUID(), actor = randomUUID();
  async function piece(code: string, width: number | null = null, room: string | null = null, prodId = prod) {
    const id = randomUUID();
    await db.query("insert into production_prod_pieces(id,company_id,prod_id,piece_code,width_mm,location) values($1,$2,$3,$4,$5,$6)",
      [id,company,prodId,code,width,room]);
    return id;
  }
  async function status(id: string) {
    const result = await db.query<{status:string; image:string|null}>("select status,image from production_piece_drawing_status where piece_id=$1", [id]);
    return result.rows[0];
  }
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table companies(id uuid primary key);
      create table profiles(id uuid primary key);
      create table production_prods(id uuid primary key);
      create table production_prod_pieces(id uuid primary key,company_id uuid,prod_id uuid,piece_code text,location text,width_mm numeric,height_mm numeric);
    `);
    await db.query("insert into companies values ($1)", [company]);
    await db.query("insert into profiles values ($1)", [actor]);
    await db.query("insert into production_prods values ($1),($2)", [prod, other]);
    for (const name of ["migrations/20261212120900_piece_scope_drawings.sql","patches/prod_manual_drawing_source.sql"]) {
      await db.exec(await readFile(new URL("../../supabase/"+name, import.meta.url), "utf8"));
    }
  }, 15000);
  afterAll(async () => { await db.close(); });
  it("resolve antes e depois do cadastro, deixa divergências para conferência e isola as PRODs", async () => {
    const before = await piece("J01", null, "Sála");
    expect(await status(before)).toEqual({status:"sem_pdf",image:null});
    const pdf = await readFile(new URL("../../public/homologacao/desenhos/itens-da-obra-exemplo.pdf", import.meta.url));
    const parsed = await extractScopeDrawings(pdf);
    expect([parsed.contractNumber,parsed.prodNumber]).toEqual(["99-1217","1"]);
    const index = buildDrawingIndex(parsed.codes,parsed.drawings);
    expect(index.entries.J02.status).toBe("duplicado");
    expect(index.entries.J04.status).toBe("sem_imagem");
    await db.query("insert into production_drawing_sources(prod_id,company_id,file_name,source_hash,entries,images,updated_by) values($1,$2,'teste.pdf',$3,$4,$5,$6)",
      [prod,company,"a".repeat(64),JSON.stringify(index.entries),JSON.stringify(index.images),actor]);
    const got = await status(before);
    expect(got.status).toBe("vinculado");
    expect(got.image).toMatch(/^data:image\/png;base64,/);
    expect((await status(await piece("P02"))).status).toBe("vinculado");
    expect((await status(await piece("P03"))).status).toBe("sem_codigo");
    expect((await status(await piece("J02"))).status).toBe("duplicado");
    expect((await status(await piece("J04"))).status).toBe("sem_imagem");
    expect((await status(await piece("J01", null, null, other))).status).toBe("sem_pdf");
    await db.query("update production_prod_pieces set width_mm=9999 where id=$1",[before]);
    expect(await status(before)).toEqual({status:"divergente",image:null});
    await db.query("update production_prod_pieces set width_mm=null,location='Cozinha' where id=$1",[before]);
    expect((await status(before)).status).toBe("divergente");
    await piece("j 01");
    expect((await status(before)).status).toBe("duplicado");
  });
  it("preserva os desenhos das PRODs antigas e restringe a consulta direta aos dados", async () => {
    const id = await piece("ANT",100,"Sala",other);
    await db.query("update production_prod_pieces set height_mm=200 where id=$1",[id]);
    const img = "data:image/png;base64," + "a".repeat(40);
    await db.query("insert into production_piece_drawings(piece_id,prod_id,company_id,piece_code,dimensions,location,source_hash,source_page,image,created_by) values($1,$2,$3,'ANT','100 x 200','Sala',$4,1,$5,$6)",
      [id,other,company,"b".repeat(64),img,actor]);
    expect(await status(id)).toEqual({status:"vinculado",image:img});
    const { rows } = await db.query("select has_table_privilege('authenticated','production_drawing_sources','select') as source, has_table_privilege('anon','production_piece_drawing_status','select') as image");
    expect(rows[0]).toEqual({source:false,image:false});
  });
});
