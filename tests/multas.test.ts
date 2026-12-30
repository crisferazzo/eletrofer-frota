import type { PGlite } from '@electric-sql/pglite'
import { afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { novoBanco } from './base'

/* Multas direto no banco: quem vê, a cobrança, a conta que acompanha e o que vai para o servidor de avisos. */
let db: PGlite, molde: PGlite
const id = (n: number) => `00000000-0000-0000-0000-0000000000${n}`
const [ADM, AT, MOT, M1, C1, C2, V1, MU, L1] = [10, 11, 12, 21, 31, 32, 41, 71, 61].map(id)
async function como<T = any>(uid: string, sql: string): Promise<T[]> {
  await db.exec(`begin; set local role authenticated; set local "app.uid" = '${uid}'; set local "request.jwt.claims" = '{"amr":[{"method":"otp","timestamp":1}]}'`)
  try { const r = await db.query<T>(sql); await db.exec('commit'); return r.rows.length ? r.rows : Array(r.affectedRows ?? 0).fill({}) } catch (e) { await db.exec('rollback'); throw e }
}
const um = async (sql: string) => (await db.query<any>(sql)).rows[0]
const multa = (u: string, i = MU, col = '', val = '') => como(u, `insert into multas (id,caminhao_id,motorista_id,viagem_id,descricao,data,valor${col}) values ('${i}','${C1}','${M1}','${V1}','Velocidade','2026-12-01',200${val})`)
const cobra = (u: string, l = L1) => como(u, `select cobrar_multa('${MU}','${l}',160,'2027-01-10','boleto',' 123 ')`)
beforeAll(async () => {
  db = molde = await novoBanco()
  await db.exec(`insert into auth.users values ('${ADM}','chefe@x.com',now()),('${AT}','at@x.com',now()),('${MOT}','m@x.com',now()); insert into motoristas (id,nome) values ('${M1}','A');
    insert into acessos (email,papel,motorista_id) values ('chefe@x.com','admin',null),('at@x.com','atendimento',null),('m@x.com','motorista','${M1}');
    insert into caminhoes (id,placa,modelo,consumo_kml,km_atual) values ('${C1}','ABC1D23','X',2.5,1000),('${C2}','ABC1234','Y',2.5,1000);
    insert into viagens (id,caminhao_id,motorista_id,origem,destino,data_saida,km_previsto,status,km_inicial) values ('${V1}','${C1}','${M1}','o','d','2026-12-01',100,'em_andamento',1000)`)
  for (const u of [ADM, AT, MOT]) await como(u, 'select * from meu_acesso()')
}, 60000)
beforeEach(async () => { db = await molde.clone() as PGlite }, 60000)
afterEach(() => db.close())

it('só o administrador vê, registra e cobra', async () => {
  await multa(ADM)
  for (const u of [AT, MOT]) { expect(await como(u, 'select * from multas')).toHaveLength(0); await expect(multa(u, id(72))).rejects.toThrow('row-level security'); await expect(cobra(u)).rejects.toThrow('Só o administrador') }
  expect((await um(`select count(*)::int n from auditoria.registro where tabela='multas'`)).n).toBe(1); expect((await como(ADM, 'select auditoria_conferir() c'))[0].c.desligadas).toEqual([])
})
it('a cobrança cria a conta na data da infração, uma vez só', async () => {
  await multa(ADM); await cobra(ADM)
  expect(await um(`select tipo::text t, data::text d, valor::int v, viagem_id, vencimento::text ve, forma, dados_pagamento dp, pago_por::text pp, descricao de from lancamentos`)).toEqual({ t: 'multa', d: '2026-12-01', v: 160, viagem_id: V1, ve: '2027-01-10', forma: 'boleto', dp: '123', pp: 'empresa', de: 'Multa: Velocidade' })
  await expect(cobra(ADM, id(62))).rejects.toThrow('já tem uma conta'); expect((await um('select count(*)::int n from lancamentos')).n).toBe(1)
  await expect(como(ADM, `update multas set cancelada_em='2026-12-20'`)).rejects.toThrow('multa_cancelada_sem_conta')
})
it('se a conta não pode ser criada, a multa fica como estava', async () => {
  await multa(ADM); await expect(como(ADM, `select cobrar_multa('${MU}','${L1}',160,'2027-01-10','fiado')`)).rejects.toThrow('forma')
  expect((await um('select lancamento_id l from multas')).l).toBeNull(); await como(ADM, `update multas set cancelada_em='2026-12-20'`); await expect(cobra(ADM)).rejects.toThrow('cancelada')
})
it('corrigir a multa corrige a conta, e apagar a conta reabre a multa', async () => {
  await multa(ADM); await cobra(ADM); await como(ADM, `update multas set caminhao_id='${C2}', viagem_id=null, data='2026-12-02'`)
  expect(await um('select caminhao_id c, viagem_id v, data::text d, valor::int x from lancamentos')).toEqual({ c: C2, v: null, d: '2026-12-02', x: 160 })
  await como(ADM, 'delete from lancamentos'); expect((await um('select lancamento_id l from multas')).l).toBeNull(); await cobra(ADM)
})
it('número do auto não se repete no mesmo órgão, e os prazos não vêm antes da infração', async () => {
  await multa(ADM, MU, ',auto,orgao', ",'AB1','PRF'"); await expect(multa(ADM, id(72), ',auto,orgao', ",'ab1','prf'")).rejects.toThrow('multas_auto'); await multa(ADM, id(72), ',auto,orgao', ",'AB1','DER'"); await multa(ADM, id(73)); await multa(ADM, id(74))
  await expect(multa(ADM, id(75), ',indicar_ate', ",'2026-11-30'")).rejects.toThrow('multa_datas'); await expect(multa(ADM, id(75), ',tipo', ",'outro'")).rejects.toThrow('tipo')
})
it('a notificação é anexada à multa e some com ela; as notas dos gastos continuam valendo', async () => {
  await multa(ADM); await cobra(ADM); const nota = (i: number, col: string, val: string) => como(ADM, `insert into notas_fiscais (id,arquivo,nome,tipo,${col}) values ('${id(i)}','x/${i}.pdf','n.pdf','pdf',${val})`)
  await nota(80, 'multa_id', `'${MU}'`); await nota(81, 'lancamento_id', `'${L1}'`); await expect(nota(82, 'multa_id,lancamento_id', `'${MU}','${L1}'`)).rejects.toThrow('notas_fiscais_check'); await expect(nota(82, 'numero', `'1'`)).rejects.toThrow('notas_fiscais_check')
  await como(ADM, 'delete from multas'); expect(await um('select count(*)::int n, max(lancamento_id::text) l from notas_fiscais')).toEqual({ n: 1, l: L1 })
})
it('o servidor de avisos recebe só as multas que ainda esperam algo', async () => {
  await db.exec(`insert into avisos_config (segredo) values ('s') on conflict do nothing; update avisos_config set segredo='s'`)
  await multa(ADM); await cobra(ADM); await multa(ADM, id(72), ',indicar_ate', ",'2027-01-10'"); await multa(ADM, id(73), ',cancelada_em', ",'2026-12-20'")
  expect((await um(`select avisos_ler('s') -> 'dados' -> 'multas' m`)).m).toMatchObject([{ id: id(72), indicar_ate: '2027-01-10', data: '2026-12-01' }])
})
