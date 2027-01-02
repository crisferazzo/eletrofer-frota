import { readFileSync, readdirSync } from 'node:fs'
import { expect, it } from 'vitest'
import { bancoVazio } from './base'

/* O banco em uso: já tem as migrações 1 a 18 e dados. As novas entram por cima, sem superusuário, como no Supabase. */
const id = (n: number) => `00000000-0000-0000-0000-0000000000${n}`
const [ADM, MOT, M1, C1, V1, F1, K] = [10, 12, 21, 31, 41, 51, 61].map(id), ms = readdirSync('supabase/migrations').sort()
const TABELAS = ['motoristas', 'motorista_custos', 'caminhoes', 'clientes', 'viagens', 'viagem_fretes', 'lancamentos', 'acertos', 'adiantamentos']

it.each([['uma por vez', false], ['coladas em um arquivo só', true]])('as migrações novas entram sobre dados existentes, %s', async (_n, juntas) => {
  const db = await bancoVazio(), le = (m: string) => readFileSync('supabase/migrations/' + m, 'utf8')
  await db.exec(`create role dono nosuperuser createrole bypassrls; grant all on schema public, auth, storage to dono with grant option; grant all on all tables in schema auth, storage to dono with grant option; grant anon, authenticated, service_role to dono; grant pg_read_all_data to dono with admin option;
    alter schema public owner to dono; alter table storage.objects owner to dono; alter table storage.buckets owner to dono; do $$ begin execute format('grant create on database %I to dono', current_database()); end $$;
    alter default privileges for role dono in schema public grant all on tables to anon, authenticated; alter default privileges for role dono in schema public grant execute on functions to anon, authenticated; set role dono`)
  for (const m of ms.slice(0, 18)) await db.exec(le(m))
  await db.exec(`insert into auth.users values ('${ADM}','a@exemplo.com',now()),('${MOT}','m@exemplo.com',now()); insert into motoristas (id,nome) values ('${M1}','Motorista Exemplo'); insert into motorista_custos (motorista_id,comissao_pct) values ('${M1}',5);
    insert into acessos (email,papel,motorista_id,user_id) values ('a@exemplo.com','admin',null,'${ADM}'),('m@exemplo.com','motorista','${M1}','${MOT}'); insert into caminhoes (id,placa,modelo,consumo_kml,km_atual) values ('${C1}','ABC1D23','X',2.5,1000); insert into clientes (id,nome) values ('${K}','Cliente Exemplo');
    insert into viagens (id,caminhao_id,motorista_id,origem,destino,status,data_saida,data_chegada,km_inicial,km_final,km_previsto) values ('${V1}','${C1}','${M1}','Curitiba, PR','Santos, SP','concluida','2026-12-01','2026-12-02',1000,1800,400);
    insert into atribuicoes (caminhao_id,motorista_id) values ('${C1}','${M1}'); insert into viagem_fretes (id,viagem_id,valor,cliente_id) values ('${F1}','${V1}',2000,'${K}'); insert into lancamentos (caminhao_id,motorista_id,viagem_id,tipo,valor,data) values ('${C1}','${M1}','${V1}','mecanica',300,'2026-12-01'),('${C1}','${M1}','${V1}','outros',50,'2026-12-01');
    insert into acertos (viagem_id,motorista_id,frete,comissao_pct,comissao,diarias,gastos,adiantado,recebido,saldo) values ('${V1}','${M1}',2000,5,100,0,350,0,0,450)`)
  const foto = async () => Object.fromEntries(await Promise.all(TABELAS.map(async t => [t, (await db.query<any>(`select to_jsonb(t) j from ${t} t order by 1::text`)).rows.map(r => r.j)] as const))), antes = await foto()
  const novas = ms.slice(18); if (juntas) await db.exec(novas.map(le).join('\n')); else for (const m of novas) await db.exec(le(m))
  const depois = await foto(); for (const t of TABELAS) expect(depois[t], t).toEqual(antes[t].map((l: object) => expect.objectContaining(l)))
  const como = async (uid: string, sql: string) => { await db.exec(`begin; set local role authenticated; set local "app.uid" = '${uid}'; set local "request.jwt.claims" = '{"amr":[{"method":"otp","timestamp":1}]}'`); try { const r = (await db.query<any>(sql)).rows; await db.exec('commit'); return r } catch (e) { await db.exec('rollback'); throw e } }
  await como(MOT, `insert into lancamentos (caminhao_id,motorista_id,tipo,valor,data) values ('${C1}','${M1}','arla',80,current_date)`)
  expect((await como(ADM, 'select auditoria_conferir() r'))[0].r).toMatchObject({ quebra: null, soltos: 0, desligadas: [] })
  // Pelo banco, o motorista só chega ao valor final
  const [{ r }] = await como(MOT, 'select meus_acertos() r'); expect(r[0].saldo).toBe(450); expect(JSON.stringify(r)).not.toMatch(/comissao|frete|diarias|gastos/)
  for (const t of ['acertos', 'viagem_fretes', 'motorista_custos']) expect(await como(MOT, `select * from ${t}`).catch(() => []), t).toEqual([])
  expect(JSON.stringify(await como(MOT, 'select minhas_cargas() r'))).not.toContain('comissao')
  await db.close()
}, 60000)
