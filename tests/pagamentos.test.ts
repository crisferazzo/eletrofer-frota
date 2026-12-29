import type { PGlite } from '@electric-sql/pglite'
import { afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { novoBanco } from './base'

/* Forma de pagamento, notas fiscais, gasto de máquina e o alerta do que pagar, direto no banco. */
let db: PGlite, molde: PGlite
const id = (n: number) => `00000000-0000-0000-0000-0000000000${n}`
const [ADM, AT, MOT, OPE, M1, M2, C1, C2, V1, Q1, O1, I1, L1, G1] = [10, 11, 12, 13, 21, 22, 31, 32, 41, 51, 52, 53, 61, 62].map(id)
async function como<T = any>(uid: string, sql: string, p: unknown[] = []): Promise<T[]> {
  await db.exec(`begin; set local role authenticated; set local "app.uid" = '${uid}'; set local "request.jwt.claims" = '{"amr":[{"method":"otp","timestamp":1}]}'`)
  try { const r = await db.query<T>(sql, p); await db.exec('commit'); return r.rows.length ? r.rows : Array(r.affectedRows ?? 0).fill({}) } catch (e) { await db.exec('rollback'); throw e }
}
const um = async (sql: string) => (await db.query<any>(sql)).rows[0]
const gasto = (u: string, o: Record<string, unknown> = {}) => { const x = { id: L1, caminhao_id: C1, motorista_id: u === MOT ? M1 : null, tipo: 'mecanica', data: new Date().toISOString().slice(0, 10), valor: 900, pago_por: 'empresa', ...o }, k = Object.keys(x); return como(u, `insert into lancamentos (${k}) values (${k.map((_, i) => '$' + (i + 1))})`, Object.values(x)) }
const daObra = (u: string, o: Record<string, unknown> = {}) => { const x = { id: G1, obra_maquina_id: I1, motorista_id: u === OPE ? M2 : null, tipo: 'mecanica', data: new Date().toISOString().slice(0, 10), valor: 700, pago_por: 'empresa', ...o }, k = Object.keys(x); return como(u, `insert into obra_gastos (${k}) values (${k.map((_, i) => '$' + (i + 1))})`, Object.values(x)) }

beforeAll(async () => {
  db = molde = await novoBanco()
  await db.exec(`insert into auth.users values ('${ADM}','chefe@x.com',now()),('${AT}','at@x.com',now()),('${MOT}','m@x.com',now()),('${OPE}','o@x.com',now());
    insert into motoristas (id,nome,opera) values ('${M1}','A',false),('${M2}','B',true);
    insert into acessos (email,papel,motorista_id) values ('chefe@x.com','admin',null),('at@x.com','atendimento',null),('m@x.com','motorista','${M1}'),('o@x.com','motorista','${M2}');
    insert into caminhoes (id,placa,modelo,consumo_kml,km_atual) values ('${C1}','ABC1D23','X',2.5,1000),('${C2}','ABC1234','Y',2.5,1000); insert into atribuicoes (caminhao_id,motorista_id) values ('${C1}','${M1}');
    insert into viagens (id,caminhao_id,motorista_id,origem,destino,data_saida,km_previsto,status,km_inicial) values ('${V1}','${C1}','${M1}','o','d',current_date-1,100,'em_andamento',1000);
    insert into clientes (id,nome,documento) values ('${id(71)}','Cliente','52998224725'); insert into maquinas (id,tipo,modelo,horimetro) values ('${Q1}','retroescavadeira','R',100);
    insert into obras (id,cliente_id,nome,local,inicio,status) values ('${O1}','${id(71)}','Obra','Aqui',current_date-2,'em_andamento'); insert into obra_maquinas values ('${I1}','${O1}','${Q1}','${M2}')`)
  for (const u of [ADM, AT, MOT, OPE]) await como(u, 'select * from meu_acesso()')
}, 60000)
beforeEach(async () => { db = await molde.clone() as PGlite }, 60000)
afterEach(() => db.close())

it('o gasto guarda a forma de pagamento, e só as que existem', async () => {
  await gasto(MOT, { forma: 'boleto', dados_pagamento: '34191.79001', vencimento: '2027-01-10' })
  expect(await um('select forma, dados_pagamento from lancamentos')).toEqual({ forma: 'boleto', dados_pagamento: '34191.79001' })
  await expect(gasto(ADM, { id: id(63), forma: 'fiado' })).rejects.toThrow('forma'); await gasto(MOT, { id: id(64), tipo: 'outros' }) // app antigo: sem a forma, entra
})
it('app antigo corrige sem apagar a forma, e o administrador muda tipo e caminhão', async () => {
  await gasto(ADM, { forma: 'cheque', dados_pagamento: '000123', vencimento: '2027-01-10', km: 1200 })
  const velho = `select corrigir_lancamento('${L1}', current_date, 950, null, 1200, false, 'x', 'empresa', '2027-01-12', null)`
  await como(ADM, velho); expect(await um('select valor::int v, forma, dados_pagamento d, tipo::text t from lancamentos')).toEqual({ v: 950, forma: 'cheque', d: '000123', t: 'mecanica' })
  await como(ADM, `select corrigir_lancamento('${L1}', current_date, 4000, null, 1200, false, 'Apólice', 'empresa', '2027-01-12', null, 'boleto', '', 'seguro', '${C2}')`)
  expect(await um('select forma, dados_pagamento d, tipo::text t, caminhao_id c from lancamentos')).toEqual({ forma: 'boleto', d: null, t: 'seguro', c: C2 })
  expect((await um(`select km_atual from caminhoes where id='${C2}'`)).km_atual).toBe(1200)
})
it('o motorista não muda tipo nem caminhão, e gasto de viagem não troca de caminhão', async () => {
  await gasto(MOT, { viagem_id: V1 })
  await como(MOT, `select corrigir_lancamento('${L1}', current_date, 80, null, null, false, null, 'motorista', null, null, 'pix', null, 'seguro', '${C2}')`)
  expect(await um('select tipo::text t, caminhao_id c, forma from lancamentos')).toEqual({ t: 'mecanica', c: C1, forma: 'pix' })
  await expect(como(ADM, `select corrigir_lancamento('${L1}', current_date, 80, null, null, false, null, 'empresa', null, null, null, null, null, '${C2}')`)).rejects.toThrow('de uma viagem')
})
it('seguro, IPVA e multa são do escritório', async () => {
  for (const tipo of ['seguro', 'ipva', 'multa']) { await expect(gasto(MOT, { tipo })).rejects.toThrow('escritório'); await expect(daObra(OPE, { tipo })).rejects.toThrow('escritório') }
  await gasto(ADM, { tipo: 'seguro', vencimento: '2027-01-10' }); expect((await um('select count(*)::int n from lancamentos')).n).toBe(1)
})
it('gasto de máquina: com obra ou direto na máquina, nunca os dois nem nenhum', async () => {
  await daObra(ADM, { obra_maquina_id: null, maquina_id: Q1, tipo: 'seguro', vencimento: '2027-01-10' })
  await expect(daObra(ADM, { id: id(65), maquina_id: Q1 })).rejects.toThrow('obra_gasto_de_quem'); await expect(daObra(ADM, { id: id(65), obra_maquina_id: null })).rejects.toThrow('obra_gasto_de_quem')
  await expect(daObra(ADM, { id: id(65), pago_por: 'motorista', vencimento: '2027-01-10' })).rejects.toThrow('obra_gasto_a_prazo')
  await daObra(OPE, { id: id(66), forma: 'dinheiro' })
  await expect(daObra(OPE, { id: id(67), obra_maquina_id: null, maquina_id: Q1 })).rejects.toThrow('row-level security'); await expect(daObra(OPE, { id: id(67), vencimento: '2027-01-10', pago_em: '2027-01-01' })).rejects.toThrow('row-level security')
  // Troca de óleo no pátio, sem obra, conta para a máquina
  await daObra(ADM, { id: id(68), obra_maquina_id: null, maquina_id: Q1, oleos: ['motor'], horimetro: 120 })
  expect((await como(ADM, 'select trocas_de_oleo() t'))[0].t).toMatchObject([{ maquina_id: Q1, oleos: ['motor'] }])
})
it('nota fiscal: só o administrador vê, anexa e apaga, e some junto com o gasto', async () => {
  await gasto(MOT); const nota = (u: string, i = 80, extra = {}) => { const x = { id: id(i), lancamento_id: L1, arquivo: `${L1}/${i}.pdf`, nome: 'nota.pdf', tipo: 'pdf', ...extra }, k = Object.keys(x); return como(u, `insert into notas_fiscais (${k}) values (${k.map((_, j) => '$' + (j + 1))})`, Object.values(x)) }
  for (const u of [MOT, AT, OPE]) await expect(nota(u)).rejects.toThrow('row-level security')
  await nota(ADM); await nota(ADM, 81, { tipo: 'xml', chave: '1'.repeat(44), valor: 900 })
  await expect(nota(ADM, 82, { obra_gasto_id: G1 })).rejects.toThrow(); await expect(nota(ADM, 82, { tipo: 'exe' })).rejects.toThrow('tipo'); await expect(nota(ADM, 82, { chave: '12' })).rejects.toThrow('chave')
  for (const u of [MOT, AT]) expect(await como(u, 'select * from notas_fiscais')).toHaveLength(0)
  expect((await um(`select count(*)::int n from auditoria.registro where tabela='notas_fiscais'`)).n).toBe(2)
  await como(ADM, `insert into storage.objects (bucket_id,name) values ('notas','x/y.pdf')`); expect(await como(MOT, `select * from storage.objects`)).toHaveLength(0)
  await expect(como(MOT, `insert into storage.objects (bucket_id,name) values ('notas','${M1}/y.pdf')`)).rejects.toThrow('row-level security')
  await como(ADM, `delete from lancamentos where id='${L1}'`); expect((await um('select count(*)::int n from notas_fiscais')).n).toBe(0)
})
it('feriados e hora do alerta: só o administrador muda, e a hora respeita o silêncio da noite', async () => {
  for (const u of [MOT, AT]) { await expect(como(u, `insert into feriados (data,nome) values ('2027-09-08','Padroeira')`)).rejects.toThrow('row-level security'); expect(await como(u, 'select * from feriados')).toHaveLength(0) }
  await como(ADM, `insert into feriados (data,nome) values ('2027-09-08','Padroeira')`); await expect(como(ADM, `insert into feriados (data,nome) values ('2027-09-08','Outro')`)).rejects.toThrow()
  expect((await um('select alerta_pagar::text a from parametros')).a).toBe('07:30:00')
  await como(ADM, `update parametros set alerta_pagar='06:15'`); for (const h of ['05:59', '20:01']) await expect(como(ADM, `update parametros set alerta_pagar='${h}'`)).rejects.toThrow('alerta_pagar')
  expect((await como(ADM, 'select auditoria_conferir() c'))[0].c.desligadas).toEqual([])
})
it('o servidor de avisos recebe toda conta em aberto, por mais antiga, e os feriados', async () => {
  await db.exec(`insert into avisos_config (segredo) values ('s') on conflict do nothing; update avisos_config set segredo='s'`)
  await gasto(ADM, { data: '2025-01-01', vencimento: '2027-01-10' }); await gasto(ADM, { id: id(63), data: '2025-01-01', vencimento: '2025-02-10', pago_em: '2025-02-10' })
  await daObra(ADM, { data: '2026-01-01', vencimento: '2027-01-10' }); await daObra(ADM, { id: id(64), data: '2026-01-01' })
  await como(ADM, `insert into feriados (data,nome) values ('2027-09-08','Padroeira')`)
  const { d } = await um(`select avisos_ler('s') -> 'dados' d`)
  expect(d.lancamentos.map((l: any) => l.id)).toEqual([L1]); expect(d.obraGastos.map((l: any) => l.id)).toEqual([G1]); expect(d.feriados).toMatchObject([{ data: '2027-09-08', anual: true }]); expect(d.parametros.alerta_pagar).toBe('07:30:00')
})
it('o alerta chama o servidor uma vez por dia, só depois da hora marcada', async () => {
  await db.exec(`create schema net; create table chamadas (body jsonb); create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint language sql as $$ insert into public.chamadas values (body); select 1::bigint $$;
    insert into avisos_config (segredo) values ('s') on conflict do nothing; update avisos_config set url='http://x';
    create or replace function privado.eh_noite() returns boolean language sql stable set search_path = '' as $$ select false $$; alter table parametros drop constraint parametros_alerta_pagar_check`)
  const n = async () => (await um('select count(*)::int n from chamadas')).n, sp = `(now() at time zone 'America/Sao_Paulo')`
  if ((await um(`select ${sp}::time < '23:50' ok`)).ok) { await db.exec(`update parametros set alerta_pagar='23:59'; select privado.chamar_pagamentos()`); expect(await n()).toBe(0) }
  await db.exec(`update parametros set alerta_pagar='00:00'; select privado.chamar_pagamentos()`); expect(await n()).toBe(1); expect((await um('select body from chamadas')).body).toEqual({ pagar: true })
  await db.exec('select privado.chamar_pagamentos()'); expect(await n()).toBe(2) // sem a confirmação do servidor, tenta de novo
  await db.exec(`select avisos_pagar_feito(${sp}::date); select privado.chamar_pagamentos()`); expect(await n()).toBe(2)
  await db.exec(`update avisos_config set pagar_em = pagar_em - 1; select privado.chamar_pagamentos()`); expect(await n()).toBe(3)
  await expect(como(MOT, 'select avisos_pagar_feito(current_date)')).rejects.toThrow('permission denied')
})
