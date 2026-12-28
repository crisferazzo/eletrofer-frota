import type { PGlite } from '@electric-sql/pglite'
import { afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { novoBanco } from './base'

/* Diesel próprio, tipos de óleo e novos custos, direto no banco. */
let db: PGlite, molde: PGlite
const id = (n: number) => `00000000-0000-0000-0000-0000000000${n}`
const [ADM, AT, MOT, OPE, M1, M2, C1, C2, V1, Q1, O1, I1, K] = [10, 11, 12, 13, 21, 22, 31, 32, 41, 51, 52, 53, 61].map(id)
async function como<T = any>(uid: string, sql: string, p: unknown[] = []): Promise<T[]> {
  await db.exec(`begin; set local role authenticated; set local "app.uid" = '${uid}'; set local "request.jwt.claims" = '{"amr":[{"method":"otp","timestamp":1}]}'`)
  try { const r = await db.query<T>(sql, p); await db.exec('commit'); return r.rows.length ? r.rows : Array(r.affectedRows ?? 0).fill({}) } catch (e) { await db.exec('rollback'); throw e }
}
const um = async (sql: string) => (await db.query<any>(sql)).rows[0]
let D4 = ''
const saida = (o = {}) => ({ id: id(70), deposito_id: D4, em: new Date().toISOString(), litros: 200, caminhao_id: C1, km: 1300, bomba: 50200, tanque_cheio: true, ...o })
const abastece = (o = {}, u = MOT) => como(u, 'select abastecer_deposito($1::jsonb)', [JSON.stringify(saida(o))])
const recebe = (o = {}, u = AT) => como(u, 'select receber_diesel($1::jsonb)', [JSON.stringify({ id: id(75), deposito_id: D4, em: new Date().toISOString(), litros: 5000, fornecedor: 'Distribuidora', ...o })])

beforeAll(async () => {
  db = molde = await novoBanco()
  await db.exec(`insert into auth.users values ('${ADM}','chefe@x.com',now()),('${AT}','at@x.com',now()),('${MOT}','m@x.com',now()),('${OPE}','o@x.com',now());
    insert into motoristas (id,nome,opera) values ('${M1}','A',false),('${M2}','B',true);
    insert into acessos (email,papel,motorista_id) values ('chefe@x.com','admin',null),('at@x.com','atendimento',null),('m@x.com','motorista','${M1}'),('o@x.com','motorista','${M2}');
    insert into caminhoes (id,placa,modelo,consumo_kml,km_atual) values ('${C1}','ABC1D23','X',2.5,1000),('${C2}','ABC1234','Y',2.5,1000);
    insert into viagens (id,caminhao_id,motorista_id,origem,destino,data_saida,km_previsto,status,km_inicial) values ('${V1}','${C1}','${M1}','o','d',current_date-1,100,'em_andamento',1000);
    insert into clientes (id,nome,documento) values ('${K}','Cliente','52998224725'); insert into maquinas (id,tipo,modelo,horimetro) values ('${Q1}','retroescavadeira','R',100);
    insert into obras (id,cliente_id,nome,local,inicio,status) values ('${O1}','${K}','Obra','Aqui',current_date-2,'em_andamento'); insert into obra_maquinas values ('${I1}','${O1}','${Q1}','${M2}')`)
  D4 = (await um(`select id from depositos where nome='Depósito 4'`)).id
  for (const u of [ADM, AT, MOT, OPE]) await como(u, 'select * from meu_acesso()')
}, 60000)
beforeEach(async () => { db = await molde.clone() as PGlite }, 60000)
afterEach(() => db.close())

it('nascem os dois depósitos, cada um com o seu diesel', async () => {
  expect((await db.query('select nome, produto, saldo_inicial from depositos order by nome')).rows).toEqual([{ nome: 'Depósito 2', produto: 's500', saldo_inicial: null }, { nome: 'Depósito 4', produto: 's10', saldo_inicial: null }])
})
it('o motorista abastece: liga à viagem, avança o km, avisa, e reenviar não duplica', async () => {
  await abastece({ motorista_id: M2, viagem_id: null }); await abastece({ litros: 999 })
  expect(await um(`select tipo, litros::int l, motorista_id, viagem_id, bomba::int b, criado_por from deposito_movimentos`)).toEqual({ tipo: 'saida', l: 200, motorista_id: M1, viagem_id: V1, b: 50200, criado_por: MOT })
  expect((await um(`select km_atual from caminhoes where id='${C1}'`)).km_atual).toBe(1300); expect((await um(`select count(*)::int n from eventos where tipo='deposito_saida'`)).n).toBe(1)
})
it('sem o número da bomba, sem km, litros absurdos ou veículo de outro: não entra', async () => {
  for (const [o, m] of [[{ bomba: null }, 'número'], [{ bomba: 'NaN' }, 'número'], [{ km: null }, 'km'], [{ litros: 0 }, 'litros'], [{ litros: 'NaN' }, 'litros'], [{ litros: 9000 }, 'litros'], [{ em: 'infinity' }, 'data'], [{ em: '2020-01-01' }, 'data'], [{ caminhao_id: null }, 'veículo'], [{ caminhao_id: C2 }, 'não está com você'], [{ maquina_id: Q1 }, 'veículo'], [{ deposito_id: id(99) }, 'Depósito']] as const) await expect(abastece(o), JSON.stringify(o)).rejects.toThrow(m)
  await expect(como(MOT, `insert into deposito_movimentos (id,deposito_id,tipo,em,litros,caminhao_id,bomba) values ('${id(71)}','${D4}','saida',now(),1,'${C1}',1)`)).rejects.toThrow('row-level security')
})
it('o operador abastece a máquina dele, e o diesel vai para a obra', async () => {
  const o = { caminhao_id: null, km: null, maquina_id: Q1, horimetro: 104.5 }; await expect(abastece(o)).rejects.toThrow('não está com você'); await abastece(o, OPE)
  expect(await um('select obra_maquina_id, horimetro::float h from deposito_movimentos')).toEqual({ obra_maquina_id: I1, h: 104.5 }); expect(Number((await um('select horimetro from maquinas')).horimetro)).toBe(104.5)
})
it('quem abastece só vê o que abasteceu, e ninguém além do administrador mexe depois de gravado', async () => {
  await abastece(); await recebe(); await db.exec(`update depositos set saldo_inicial=1000, saldo_em=now()`)
  expect(await como(MOT, 'select * from deposito_movimentos')).toHaveLength(1); expect(await como(OPE, 'select * from deposito_movimentos')).toHaveLength(0); expect(await como(MOT, 'select * from depositos')).toHaveLength(0)
  expect(Object.keys((await como(MOT, 'select * from meus_depositos()'))[0]).sort()).toEqual(['ativo', 'id', 'nome', 'produto']); expect(await como(AT, 'select * from meus_depositos()')).toHaveLength(0)
  for (const u of [MOT, AT]) for (const q of ['update deposito_movimentos set litros=1', 'delete from deposito_movimentos', 'update depositos set saldo_inicial=0', 'delete from deposito_compras']) expect(await como(u, q), q).toHaveLength(0)
  expect(await como(ADM, `update deposito_movimentos set litros=210 where id='${id(70)}'`)).toHaveLength(1)
})
it('entrada: o atendimento registra os litros; o valor é só do administrador', async () => {
  await recebe(); expect(await um('select tipo, litros::int l, fornecedor from deposito_movimentos')).toEqual({ tipo: 'entrada', l: 5000, fornecedor: 'Distribuidora' }); await expect(recebe({ id: id(76) }, MOT)).rejects.toThrow('Sem acesso')
  await expect(como(AT, `insert into deposito_compras values ('${id(75)}',30000)`)).rejects.toThrow('row-level security'); await como(ADM, `insert into deposito_compras values ('${id(75)}',30000)`); expect(await como(AT, 'select * from deposito_compras')).toHaveLength(0)
  await expect(como(ADM, `insert into deposito_movimentos (id,deposito_id,tipo,em,litros) values ('${id(77)}','${D4}','ajuste',now(),-20)`)).rejects.toThrow('check')
})
it('com o acerto fechado, o diesel não entra mais na viagem', async () => {
  await db.exec(`insert into acertos (viagem_id,motorista_id,frete,comissao_pct,comissao,diarias,gastos,adiantado,recebido,saldo) values ('${V1}','${M1}',0,0,0,0,0,0,0,0)`).catch(() => db.exec(`update viagens set status='concluida', km_final=1200, data_chegada=current_date; insert into acertos (viagem_id,motorista_id,frete,comissao_pct,comissao,diarias,gastos,adiantado,recebido,saldo) values ('${V1}','${M1}',0,0,0,0,0,0,0,0)`))
  await abastece(); expect((await um('select viagem_id from deposito_movimentos')).viagem_id).toBeNull()
})
it('novos custos entram, e troca de óleo diz qual óleo', async () => {
  for (const t of ['arla', 'estacionamento', 'alimentacao', 'limpeza', 'descarga', 'triagem']) await como(MOT, `insert into lancamentos (caminhao_id,motorista_id,viagem_id,tipo,valor) values ('${C1}','${M1}','${V1}','${t}',50)`)
  await como(MOT, `insert into lancamentos (id,caminhao_id,motorista_id,viagem_id,tipo,valor,km,oleos) values ('${id(80)}','${C1}','${M1}','${V1}','mecanica',900,1200,'{motor,caixa}')`)
  for (const o of ['{}', '{freio}', '{motor,NULL}']) await expect(como(ADM, `update lancamentos set oleos='${o}' where id='${id(80)}'`), o).rejects.toThrow('lancamento_oleos'); await expect(como(ADM, `update lancamentos set oleos='{motor}' where tipo='outros' or tipo::text='arla'`)).rejects.toThrow('lancamento_oleos')
  await como(OPE, `insert into obra_gastos (id,obra_maquina_id,motorista_id,tipo,data,valor,horimetro,oleos) values ('${id(81)}','${I1}','${M2}','mecanica',current_date,300,110,'{motor}')`); await como(OPE, `insert into obra_gastos (id,obra_maquina_id,motorista_id,tipo,data,valor) values ('${id(82)}','${I1}','${M2}','limpeza',current_date,30)`)
  const [{ r }] = await como(AT, 'select trocas_de_oleo() r'); expect(r).toHaveLength(2); expect(JSON.stringify(r)).not.toMatch(/valor|900/); expect((await como(MOT, 'select trocas_de_oleo() r'))[0].r).toEqual([])
  await como(MOT, `select corrigir_lancamento('${id(80)}',current_date,900,null,1200,false,null,'motorista',null)`); expect((await um(`select oleos from lancamentos where id='${id(80)}'`)).oleos).toEqual(['motor', 'caixa']) // versão antiga do app não apaga
  await como(MOT, `select corrigir_lancamento('${id(80)}',current_date,900,null,1200,false,null,'motorista',null,'{diferencial}')`); expect((await um(`select oleos from lancamentos where id='${id(80)}'`)).oleos).toEqual(['diferencial'])
})
