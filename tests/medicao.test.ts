import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, expect, it } from 'vitest'
import { novoBanco } from './base'

/* Migração 17: medição, assinatura do cliente e rascunhos. */
let db: PGlite
const id = (n: number) => `00000000-0000-0000-0000-0000000000${n}`
const [ADM, AT, OP, MOT, ADM2, P1, P2, Q1, O1, I1, D1, D2, D3, M1, M2, M3, R1] = [10, 11, 12, 13, 14, 21, 22, 31, 41, 51, 61, 62, 63, 71, 72, 73, 81].map(id)
async function como<T = any>(uid: string | null, sql: string): Promise<T[]> {
  await db.exec(`begin; set local role ${uid ? 'authenticated' : 'anon'}; set local "app.uid" = '${uid ?? ''}'; set local "request.jwt.claims" = '{"amr":[{"method":"otp","timestamp":1}]}'`)
  try { const r = await db.query<T>(sql); await db.exec('commit'); return r.rows } catch (e) { await db.exec('rollback'); throw e }
}
const fecha = (u: string, m: string, numero: number, horas: number, dias: string[], x: object = {}, it: object = {}) => como(u, `select fechar_medicao('${JSON.stringify({ id: m, obra_id: O1, numero, ate: '2026-12-31', itens: [{ obra_maquina_id: I1, horas, complemento: 0, valor_hora: 200, transporte: 0, ...it }], desconto: 0, valor: horas * 200, vencimento: '2027-01-10', recebido: 999, ...x })}', '{${dias}}')`)
const T = 'M10 20L30 40L50 60', assina = (u: string, ds: [string, number, number | null][], t = T, foto = P1 + '/selfie-1.jpg') => como(u, `select assinar_dias('${JSON.stringify(ds.map(([id, inicial, final]) => ({ id, inicial, final })))}','${t}','${foto}',now() - interval '2 hours')`)
beforeAll(async () => {
  db = await novoBanco()
  await db.exec(`insert into auth.users values ('${ADM}','chefe@x.com',now()),('${ADM2}','chefe2@x.com',now()),('${AT}','at@x.com',now()),('${OP}','op@x.com',now()),('${MOT}','m@x.com',now());
    insert into motoristas (id,nome,dirige,opera) values ('${P1}','Op',false,true),('${P2}','Outro',true,true);
    insert into acessos (email,papel,motorista_id) values ('chefe@x.com','admin',null),('chefe2@x.com','admin',null),('at@x.com','atendimento',null),('op@x.com','motorista','${P1}'),('m@x.com','motorista','${P2}');
    insert into maquinas (id,tipo,modelo,horimetro) values ('${Q1}','retroescavadeira','580N',100); insert into maquina_custos values ('${Q1}',35);
    insert into clientes (id,nome,documento) values ('${O1}','Fazenda Sol','11222333000181'); insert into obras (id,nome,local,status,inicio,cliente_id) values ('${O1}','G','L','em_andamento','2026-12-01','${O1}'); insert into obra_maquinas values ('${I1}','${O1}','${Q1}','${P1}'); insert into obra_valores (obra_maquina_id,valor_hora) values ('${I1}',200);
    insert into obra_horas (id,obra_maquina_id,motorista_id,data,inicial,final) values ('${D1}','${I1}','${P1}','2026-12-01',100,108),('${D2}','${I1}','${P1}','2026-12-02',108,115),('${D3}','${I1}','${P1}','2026-12-03',115,null);
    insert into storage.objects (bucket_id,name) values ('comprovantes','${P1}/selfie-1.jpg'),('comprovantes','${P1}/a.jpg'),('comprovantes','${P1}/b.jpg'),('comprovantes','${P2}/selfie-1.jpg')`)
  for (const u of [ADM, ADM2, AT, OP, MOT]) await como(u, 'select * from meu_acesso()')
}, 40000)

it('só o administrador mede e vê medição e reserva', async () => {
  for (const u of [AT, OP, MOT]) { await expect(fecha(u, M1, 1, 8, [D1])).rejects.toThrow('Sem acesso'); for (const t of ['medicoes', 'maquina_custos']) expect(await como(u, `select * from ${t}`), t).toHaveLength(0) }
  await expect(como(null, 'select * from medicoes')).rejects.toThrow(); await expect(como(ADM, `insert into medicoes (id,obra_id,numero,ate,itens,valor,vencimento) values ('${M1}','${O1}',1,'2026-12-31','[]',5,'2027-01-01')`)).rejects.toThrow('permission')
})
it('recusa conta errada, dia aberto, dia de fora e número repetido', async () => {
  await expect(fecha(ADM, M1, 1, 8, [D1], { valor: 1 })).rejects.toThrow('mudou'); await expect(fecha(ADM, M1, 1, 8, [D1, D3])).rejects.toThrow('mudaram'); await expect(fecha(ADM, M1, 1, 8, [M3])).rejects.toThrow('mudaram')
  await expect(fecha(ADM, M1, 2, 8, [D1])).rejects.toThrow('acabou de ser feita'); await expect(fecha(ADM, M1, 1, -8, [D1])).rejects.toThrow('Confira'); await expect(fecha(ADM, M1, 1, 8, [D1], { desconto: 1600, valor: 0 })).rejects.toThrow('valor a cobrar')
  expect(await como(ADM, 'select * from medicoes')).toHaveLength(0)
})
it('mede, trava o dia, reenvio não duplica e o recebido não vem do pedido', async () => {
  await fecha(ADM, M1, 1, 8, [D1], { desconto: 100, valor: 1500 }); await fecha(ADM, M1, 1, 8, [D1], { desconto: 100, valor: 1500 })
  expect(await como(ADM, 'select valor::float v, recebido::float r from medicoes')).toEqual([{ v: 1500, r: 0 }])
  await expect(como(ADM, `update obra_horas set final = 109 where id = '${D1}'`)).rejects.toThrow('já está em uma medição'); await expect(como(ADM, `delete from obra_horas where id = '${D1}'`)).rejects.toThrow('já está em uma medição'); await expect(fecha(ADM, M2, 2, 8, [D1])).rejects.toThrow('mudaram')
  await expect(como(ADM, `update obras set status = 'cancelada'`)).rejects.toThrow('já tem medição'); await como(ADM, `update obra_horas set final = 116 where id = '${D2}'`)
})
it('recebe no máximo o valor; reabre só a última e sem recebimento', async () => {
  await fecha(ADM, M2, 2, 8, [D2]); await expect(como(ADM, `update medicoes set recebido = 1501, recebido_em = '2027-01-01' where id = '${M1}'`)).rejects.toThrow(); await expect(como(ADM, `update medicoes set valor = 1 where id = '${M1}'`)).rejects.toThrow('permission')
  await expect(como(ADM, `select reabrir_medicao('${M1}')`)).rejects.toThrow('mais nova'); await como(ADM, `update medicoes set recebido = 5, recebido_em = '2027-01-01' where id = '${M2}'`); await expect(como(ADM, `select reabrir_medicao('${M2}')`)).rejects.toThrow('recebimento')
  await como(ADM, `update medicoes set recebido = 0, recebido_em = null where id = '${M2}'`); await expect(como(AT, `select reabrir_medicao('${M2}')`)).rejects.toThrow('Sem acesso'); await como(ADM, `select reabrir_medicao('${M2}')`)
  expect(await como(ADM, `select medicao_id from obra_horas where id = '${D2}'`)).toEqual([{ medicao_id: null }]); await como(ADM, `update obra_horas set final = 115 where id = '${D2}'`)
})
it('o cliente assina os dias fechados, inclusive os já medidos; só o operador do dia colhe', async () => {
  await expect(assina(MOT, [[D1, 100, 108]])).rejects.toThrow('não encontrado'); await expect(assina(AT, [[D1, 100, 108]])).rejects.toThrow('não encontrado'); await expect(como(OP, `insert into obra_assinaturas (dia_id,nome,traco,inicial,final,selfie) values ('${D1}','Fulano','${T}',1,2,'x')`)).rejects.toThrow()
  await expect(assina(OP, [])).rejects.toThrow('Confira'); await expect(assina(OP, [[D3, 115, null]])).rejects.toThrow('Encerre'); await expect(assina(OP, [[D1, 100, 109]])).rejects.toThrow('mudaram'); await expect(assina(OP, [[D1, 100, 108]], 'M1 1<script>xxxx')).rejects.toThrow()
  for (const f of ['', P1 + '/selfie-9.jpg', P1 + '/a.jpg', P2 + '/selfie-1.jpg']) await expect(assina(OP, [[D1, 100, 108]], T, f)).rejects.toThrow('Falta a selfie')
  // um dia recusado desfaz todos
  await expect(assina(OP, [[D1, 100, 108], [D2, 108, 999]])).rejects.toThrow('mudaram'); expect(await como(ADM, 'select 1 from obra_assinaturas')).toHaveLength(0)
  await assina(OP, [[D1, 100, 108], [D2, 108, 115]]); await assina(OP, [[D1, 100, 108]], 'M1 1L2 2L3 3')
  expect(await como(AT, "select nome, documento, traco, assinado_em < now() - interval '1 hour' antes from obra_assinaturas")).toEqual([1, 2].map(() => ({ nome: 'Fazenda Sol', documento: '11222333000181', traco: T, antes: true })))
  for (const [u, n] of [[OP, 3], [AT, 1], [MOT, 1], [ADM, 4]] as const) expect(await como(u, 'select name from storage.objects'), u).toHaveLength(n)
  expect(await como(OP, 'select 1 from obra_assinaturas')).toHaveLength(2); expect(await como(MOT, 'select 1 from obra_assinaturas')).toHaveLength(0)
})
it('dia corrigido depois da assinatura pode ser assinado de novo', async () => {
  await como(ADM, `update obra_horas set final = 114 where id = '${D2}'`); await assina(OP, [[D1, 100, 108], [D2, 108, 114]], 'M9 9L20 20L30 30')
  expect(await como(ADM, 'select final::float f, traco from obra_assinaturas order by inicial')).toEqual([{ f: 108, traco: T }, { f: 114, traco: 'M9 9L20 20L30 30' }])
})
it('rascunho é só de quem escreveu; motorista e operador não têm', async () => {
  const poe = (u: string, x = 'a') => como(u, `insert into rascunhos (id,tipo,dados) values ('${R1}','frete','{"f":"${x}"}') on conflict (id) do update set dados = excluded.dados`)
  await poe(ADM); await poe(ADM, 'b'); expect(await como(ADM, `select dados->>'f' f from rascunhos`)).toEqual([{ f: 'b' }]); for (const u of [ADM2, AT, OP]) expect(await como(u, 'select * from rascunhos')).toHaveLength(0)
  await expect(poe(ADM2, 'x')).rejects.toThrow(); await expect(como(OP, `insert into rascunhos (id,tipo,dados) values ('${M3}','obra','{}')`)).rejects.toThrow(); await expect(como(ADM2, `insert into rascunhos (id,tipo,dados,user_id) values ('${M3}','obra','{}','${ADM}')`)).rejects.toThrow()
  await como(ADM2, 'delete from rascunhos'); expect(await como(ADM, 'select 1 from rascunhos')).toHaveLength(1)
})
