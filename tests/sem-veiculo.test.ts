import type { PGlite } from '@electric-sql/pglite'
import { afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { novoBanco } from './base'

/* Gasto que o escritório lança sem saber de qual caminhão ou máquina é, direto no banco. */
let db: PGlite, molde: PGlite
const id = (n: number) => `00000000-0000-0000-0000-0000000000${n}`
const [ADM, AT, MOT, OPE, M1, M2, C1, C2, V1, Q1, O1, I1, L1] = [10, 11, 12, 13, 21, 22, 31, 32, 41, 51, 52, 53, 61].map(id)
async function como<T = any>(uid: string, sql: string, p: unknown[] = []): Promise<T[]> {
  await db.exec(`begin; set local role authenticated; set local "app.uid" = '${uid}'; set local "request.jwt.claims" = '{"amr":[{"method":"otp","timestamp":1}]}'`)
  try { const r = await db.query<T>(sql, p); await db.exec('commit'); return r.rows.length ? r.rows : Array(r.affectedRows ?? 0).fill({}) } catch (e) { await db.exec('rollback'); throw e }
}
const um = async (sql: string) => (await db.query<any>(sql)).rows[0]
const gasto = (u: string, o: Record<string, unknown> = {}) => { const x = { id: L1, caminhao_id: C1, motorista_id: u === MOT ? M1 : null, tipo: 'mecanica', data: new Date().toISOString().slice(0, 10), valor: 900, pago_por: 'empresa', ...o }, k = Object.keys(x); return como(u, `insert into lancamentos (${k}) values (${k.map((_, i) => '$' + (i + 1))})`, Object.values(x)) }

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

const solto = (u: string, o: Record<string, unknown> = {}) => gasto(u, { caminhao_id: null, motorista_id: null, ...o })
const ligaCaminhao = (u: string, km: number | null = null) => como(u, `select corrigir_lancamento('${L1}', current_date, 900, null, ${km}, false, 'x', 'empresa', null, null, null, null, null, '${C2}')`)
const ligaMaquina = (u: string) => como(u, `select ligar_gasto_maquina('${L1}', '${Q1}')`)

it('o escritório lança sem caminhão, e a conta vai para o alerta do que pagar', async () => {
  await solto(ADM, { vencimento: '2027-01-10', forma: 'pix' })
  expect(await um('select caminhao_id c, count(*) over ()::int n from lancamentos')).toEqual({ c: null, n: 1 })
})
it('o motorista não lança sem caminhão, nem apontando para a própria viagem', async () => {
  await expect(solto(MOT, { motorista_id: M1 })).rejects.toThrow()
  await expect(solto(MOT, { motorista_id: M1, viagem_id: V1 })).rejects.toThrow('lancamento_sem_veiculo')
  await expect(solto(AT)).rejects.toThrow()
})
it('sem caminhão não há km, viagem nem gasto do motorista', async () => {
  for (const x of [{ km: 1200 }, { viagem_id: V1 }, { motorista_id: M1 }, { pago_por: 'motorista' }]) await expect(solto(ADM, x)).rejects.toThrow('lancamento_sem_veiculo')
})
it('ligar a um caminhão depois, com o km, atualiza o km dele', async () => {
  await solto(ADM); await ligaCaminhao(ADM, 1300)
  expect(await um('select caminhao_id c from lancamentos')).toEqual({ c: C2 })
  expect((await um(`select km_atual from caminhoes where id='${C2}'`)).km_atual).toBe(1300)
})
it('ligar a uma máquina leva o pagamento e a nota junto', async () => {
  await solto(ADM, { vencimento: '2027-01-10', forma: 'boleto', dados_pagamento: '34191' })
  await como(ADM, `insert into notas_fiscais (id, lancamento_id, arquivo, nome, tipo) values ('${id(81)}', '${L1}', 'a/b.pdf', 'b.pdf', 'pdf')`)
  await ligaMaquina(ADM)
  expect((await um('select count(*)::int n from lancamentos')).n).toBe(0)
  expect(await um("select maquina_id m, valor::int v, forma, dados_pagamento d, vencimento::text q from obra_gastos")).toEqual({ m: Q1, v: 900, forma: 'boleto', d: '34191', q: '2027-01-10' })
  expect(await um('select obra_gasto_id o, lancamento_id l from notas_fiscais')).toEqual({ o: L1, l: null })
})
it('só o escritório liga a máquina, e só o gasto que está sem veículo', async () => {
  await solto(ADM)
  for (const u of [MOT, OPE, AT]) await expect(ligaMaquina(u)).rejects.toThrow('escritório')
  await ligaCaminhao(ADM); await expect(ligaMaquina(ADM)).rejects.toThrow('não encontrado')
})
it('pedágio não vai para máquina', async () => {
  await solto(ADM, { tipo: 'pedagio' }); await expect(ligaMaquina(ADM)).rejects.toThrow('caminhão')
})
