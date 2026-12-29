import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, expect, it } from 'vitest'
import { novoBanco } from './base'

/* Migração 22: o teto do banco para número impossível, quando quem grava não é o administrador. */
let db: PGlite
const id = (n: number) => `00000000-0000-0000-0000-0000000000${n}`
const [ADM, MOT, OP, M1, P1, C1, V1, Q1, O1, I1, CLI] = [10, 11, 12, 21, 22, 31, 32, 41, 51, 52, 61].map(id)
async function como<T = any>(uid: string, sql: string): Promise<T[]> {
  await db.exec(`begin; set local role authenticated; set local "app.uid" = '${uid}'; set local "request.jwt.claims" = '{"amr":[{"method":"otp","timestamp":1}]}'`)
  try { const r = await db.query<T>(sql); await db.exec('commit'); return r.rows } catch (e) { await db.exec('rollback'); throw e }
}
const gasto = (u: string, tipo: string, valor: number, litros = 'null', km = 'null') =>
  como(u, `insert into lancamentos (caminhao_id, motorista_id, viagem_id, tipo, valor, litros, km) values ('${C1}','${M1}','${V1}','${tipo}',${valor},${litros},${km}) returning id`)

beforeAll(async () => {
  db = await novoBanco()
  await db.exec(`insert into auth.users values ('${ADM}','chefe@x.com',now()),('${MOT}','m@x.com',now()),('${OP}','op@x.com',now());
    insert into motoristas (id,nome,dirige,opera) values ('${M1}','Mot',true,false),('${P1}','Op',false,true);
    insert into acessos (email,papel,motorista_id) values ('chefe@x.com','admin',null),('m@x.com','motorista','${M1}'),('op@x.com','motorista','${P1}');
    insert into caminhoes (id,placa,modelo,consumo_kml,km_atual) values ('${C1}','ABC1D23','X',2.5,323335);
    insert into atribuicoes (caminhao_id,motorista_id) values ('${C1}','${M1}');
    insert into viagens (id,caminhao_id,motorista_id,origem,destino,data_saida,km_previsto) values ('${V1}','${C1}','${M1}','o','d',current_date,600);
    insert into clientes (id,nome,documento) values ('${CLI}','Fazenda','11222333000181');
    insert into maquinas (id,tipo,modelo,horimetro) values ('${Q1}','retroescavadeira','580N',6240.2);
    insert into obras (id,nome,local,inicio,cliente_id) values ('${O1}','Obra','L',current_date,'${CLI}');
    insert into obra_maquinas (id,obra_id,maquina_id,motorista_id) values ('${I1}','${O1}','${Q1}','${P1}')`)
  for (const u of [ADM, MOT, OP]) await como(u, 'select * from meu_acesso()')
}, 40000)

it('começar a viagem com km muito longe do caminhão é recusado', async () => {
  for (const km of [3233350, 32333]) await expect(como(MOT, `select iniciar_viagem('${V1}',${km})`)).rejects.toThrow('Confira o km')
  await como(MOT, `select iniciar_viagem('${V1}',323400)`)
  await como(MOT, `select iniciar_viagem('${V1}',323400)`) // reenvio da fila: nada muda
})
it('gasto: preço por litro impossível e valor absurdo são recusados', async () => {
  await expect(gasto(MOT, 'combustivel', 5000, '3')).rejects.toThrow('por litro')
  await expect(gasto(MOT, 'pedagio', 5000000)).rejects.toThrow('Valor alto')
  const [{ id: g }] = await gasto(MOT, 'combustivel', 610, '100', '323500')
  await expect(como(MOT, `select corrigir_lancamento('${g}', current_date, 5000, 3, 323500, true, null, 'motorista', null)`)).rejects.toThrow('por litro')
  // Gasto antigo, já fora da faixa: trocar só a descrição continua permitido
  await db.exec(`insert into lancamentos (id,caminhao_id,motorista_id,viagem_id,tipo,valor,litros,km,criado_por) values ('${id(91)}','${C1}','${M1}','${V1}','combustivel',5000,3,323500,'${MOT}')`)
  await como(MOT, `select corrigir_lancamento('${id(91)}', current_date, 5000, 3, 323500, false, 'posto', 'motorista', null)`)
  expect(await como(ADM, `select descricao from lancamentos where id = '${id(91)}'`)).toEqual([{ descricao: 'posto' }])
  await gasto(ADM, 'pedagio', 200000) // o administrador passa: é quem resolve a exceção
})
it('horímetro sem a vírgula é recusado no começo do dia', async () => {
  const comeca = (h: number) => como(OP, `select comecar_dia('${id(81)}','${I1}',current_date,${h},null)`)
  await expect(comeca(62405)).rejects.toThrow('vírgula')
  await comeca(6240.5)
})
it('gasto da obra com preço impossível é recusado', async () => {
  const g = (valor: number) => como(OP, `insert into obra_gastos (id,obra_maquina_id,motorista_id,tipo,data,valor,litros) values ('${crypto.randomUUID()}','${I1}','${P1}','combustivel',current_date,${valor},3)`)
  await expect(g(5000)).rejects.toThrow('por litro')
  await g(18)
})
