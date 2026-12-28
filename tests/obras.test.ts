import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, expect, it } from 'vitest'
import { novoBanco } from './base'

/* Migração 16: hora-máquina. */
let db: PGlite
const id = (n: number) => `00000000-0000-0000-0000-0000000000${n}`
const [ADM, AT, OP, MOT, FORA, P1, P2, Q1, Q2, O1, I1, I2, D1, D2, D3, G1] = [10, 11, 12, 13, 14, 21, 22, 31, 32, 41, 51, 52, 61, 62, 63, 71].map(id)
async function como<T = any>(uid: string | null, sql: string): Promise<T[]> {
  await db.exec(`begin; set local role ${uid ? 'authenticated' : 'anon'}; set local "app.uid" = '${uid ?? ''}'; set local "request.jwt.claims" = '{"amr":[{"method":"otp","timestamp":1}]}'`)
  try { const r = await db.query<T>(sql); await db.exec('commit'); return r.rows } catch (e) { await db.exec('rollback'); throw e }
}
const obra = (x: object = {}) => JSON.stringify({ id: O1, nome: 'Galpão', local: 'SJP', status: 'planejada', inicio: '2026-12-01', cliente_id: '00000000-0000-0000-0000-000000000091', ...x })
const it1 = (x: object = {}) => ({ id: I1, maquina_id: Q1, motorista_id: P1, valores: { valor_hora: 200, minimo_horas: 40, transporte: 500 }, ...x })
const salva = (u: string, o = obra(), i: object[] = [it1()]) => como(u, `select salvar_obra('${o}', '${JSON.stringify(i)}')`)
const comeca = (u: string, d: string, h: number, i = I1) => como(u, `select comecar_dia('${d}','${i}',current_date,${h},'${P1}/a.jpg')`)
const encerra = (u: string, d: string, h: number, p = 0, m = '') => como(u, `select encerrar_dia('${d}',${h},${p},${m ? `'${m}'` : 'null'})`)
const gasto = (u: string, m: string, g = G1, extra = '', val = '') => como(u, `insert into obra_gastos (id,obra_maquina_id,motorista_id,tipo,data,valor${extra}) values ('${g}','${I1}','${m}','outros',current_date,50${val})`)
beforeAll(async () => {
  db = await novoBanco()
  await db.exec(`insert into auth.users values ('${ADM}','chefe@x.com',now()),('${AT}','at@x.com',now()),('${OP}','op@x.com',now()),('${MOT}','m@x.com',now()),('${FORA}','fora@x.com',now());
    insert into motoristas (id,nome,dirige,opera) values ('${P1}','Op',false,true),('${P2}','Mot',true,false);
    insert into acessos (email,papel,motorista_id) values ('chefe@x.com','admin',null),('at@x.com','atendimento',null),('op@x.com','motorista','${P1}'),('m@x.com','motorista','${P2}');
    insert into clientes (id,nome,documento) values ('00000000-0000-0000-0000-000000000091','Fazenda Sol','11222333000181'); insert into clientes (id,nome) values ('00000000-0000-0000-0000-000000000092','Sem documento');
    insert into maquinas (id,tipo,modelo,horimetro) values ('${Q1}','retroescavadeira','580N',1000),('${Q2}','escavadeira','320',50); insert into maquina_valores values ('${Q1}',200)`)
  for (const u of [ADM, AT, OP, MOT]) await como(u, 'select * from meu_acesso()')
}, 40000)

it('admin e atendimento criam a obra; operador, motorista e estranho não', async () => {
  for (const u of [OP, MOT, FORA]) await expect(salva(u)).rejects.toThrow('Sem acesso')
  await expect(salva(AT, obra({ cliente_id: null }))).rejects.toThrow('CPF ou CNPJ'); await expect(salva(AT, obra({ cliente_id: '00000000-0000-0000-0000-000000000092' }))).rejects.toThrow('CPF ou CNPJ')
  await salva(AT); expect(await como(ADM, 'select nome, status::text from obras')).toEqual([{ nome: 'Galpão', status: 'planejada' }])
  await expect(salva(ADM, obra(), [it1({ motorista_id: P2 })])).rejects.toThrow('operador'); await expect(salva(ADM, obra(), [])).rejects.toThrow('pelo menos uma')
  await expect(como(AT, `update obras set nome = 'x'`).then(() => como(ADM, `select 1 from obras where nome = 'x'`)).then(r => { if (!r.length) throw new Error('nada mudou') })).rejects.toThrow('nada mudou')
})
it('o operador vê a obra e a máquina dele, e nunca os valores', async () => {
  for (const t of ['obras', 'maquinas', 'obra_maquinas']) expect(await como(OP, `select id from ${t}`), t).toHaveLength(1)
  for (const t of ['obra_valores', 'maquina_valores']) expect(await como(OP, `select * from ${t}`), t).toHaveLength(0)
  for (const t of ['obras', 'maquinas', 'obra_maquinas', 'obra_valores', 'obra_horas', 'obra_gastos']) { expect(await como(MOT, `select * from ${t}`), t).toHaveLength(0); await expect(como(null, `select * from ${t}`)).rejects.toThrow() }
  expect(await como(AT, 'select valor_hora::float v from obra_valores')).toEqual([{ v: 200 }])
})
it('começa e encerra o dia: obra em andamento, horímetro avança, reenvio não duplica', async () => {
  await expect(comeca(MOT, D1, 1000)).rejects.toThrow('Sem acesso')
  await comeca(OP, D1, 1000.5); await comeca(OP, D1, 1000.5)
  await expect(comeca(OP, D2, 1001)).rejects.toThrow('ainda está aberto'); await expect(encerra(OP, D1, 999)).rejects.toThrow('menor'); await expect(encerra(OP, D1, 1100)).rejects.toThrow('24 horas'); await expect(encerra(MOT, D1, 1008)).rejects.toThrow('não encontrado')
  await expect(salva(ADM, obra({ status: 'concluida' }))).rejects.toThrow('dia aberto')
  await encerra(OP, D1, 1008.3, 1.5, 'chuva'); await encerra(OP, D1, 1010)
  expect(await como(ADM, `select final::float f, parada_horas::float p, foto_inicial from obra_horas`)).toEqual([{ f: 1008.3, p: 1.5, foto_inicial: P1 + '/a.jpg' }])
  expect(await como(ADM, `select status::text s, (select horimetro::float from maquinas where id = '${Q1}') h from obras`)).toEqual([{ s: 'em_andamento', h: 1008.3 }])
  await expect(comeca(OP, D2, 1005)).rejects.toThrow('1008,3')
})
it('o operador não mexe direto nas horas; o administrador corrige', async () => {
  await como(OP, `update obra_horas set final = 1020`); await como(OP, 'delete from obra_horas'); expect(await como(ADM, 'select final::float f from obra_horas')).toEqual([{ f: 1008.3 }])
  await expect(como(OP, `insert into obra_horas (id,obra_maquina_id,motorista_id,data,inicial,final) values ('${D3}','${I1}','${P1}',current_date,1,20)`)).rejects.toThrow()
  await como(ADM, `update obra_horas set final = 1009`); expect(await como(ADM, `select horimetro::float h from maquinas where id = '${Q1}'`)).toEqual([{ h: 1009 }])
})
it('gastos: só na máquina dele, com a hora do servidor; atendimento não vê', async () => {
  await expect(gasto(MOT, P2)).rejects.toThrow(); await expect(gasto(OP, P2)).rejects.toThrow(); await gasto(OP, P1, G1, ',criado_em', `,now() + interval '9 days'`)
  expect(await como(ADM, `select criado_em <= now() ok, criado_por from obra_gastos`)).toEqual([{ ok: true, criado_por: OP }]); expect(await como(AT, 'select * from obra_gastos')).toHaveLength(0)
  await expect(gasto(OP, P1, D3, ',comprovante', `,'${P2}/x.jpg'`)).rejects.toThrow()
  await db.exec(`update obra_gastos set criado_em = now() - interval '25 hours'`); await como(OP, 'delete from obra_gastos'); expect(await como(ADM, 'select * from obra_gastos')).toHaveLength(1)
})
it('máquina com registros não sai nem é trocada; obra com horas não é cancelada; terminada, só o admin muda', async () => {
  await expect(salva(ADM, obra(), [it1({ id: I2, maquina_id: Q2 })])).rejects.toThrow('não pode sair'); await expect(salva(ADM, obra(), [it1({ maquina_id: Q2 })])).rejects.toThrow('já tem horas')
  await expect(salva(ADM, obra({ status: 'cancelada' }))).rejects.toThrow('Conclua'); await salva(ADM, obra(), [it1(), it1({ id: I2, maquina_id: Q2 })]); expect(await como(ADM, 'select status::text s from obras')).toEqual([{ s: 'em_andamento' }])
  await expect(salva(ADM, obra({ status: 'concluida' }))).rejects.toThrow('falta a assinatura com selfie do cliente em 1 dia')
  await db.exec(`insert into storage.objects (bucket_id,name) values ('comprovantes','${P1}/selfie-1.jpg')`); const hs = await como(ADM, 'select id, inicial, final from obra_horas'); await como(OP, `select assinar_dias('${JSON.stringify(hs)}','M10 20L30 40L50 60','${P1}/selfie-1.jpg')`)
  await salva(ADM, obra({ status: 'concluida' })); expect(await como(ADM, 'select encerrada_em is not null e, (select count(*)::int from obra_maquinas) n from obras')).toEqual([{ e: true, n: 1 }])
  await expect(salva(AT, obra({ status: 'em_andamento' }))).rejects.toThrow('já terminou'); await expect(comeca(OP, D2, 1010)).rejects.toThrow('terminou'); await expect(gasto(OP, P1, D3)).rejects.toThrow()
})
it('cadastro antigo continua motorista; ninguém fica sem função', async () => {
  expect(await como(ADM, `insert into motoristas (nome) values ('Antigo') returning dirige, opera`)).toEqual([{ dirige: true, opera: false }]); await expect(como(ADM, `update motoristas set dirige = false where nome = 'Antigo'`)).rejects.toThrow()
})
it('cliente: o atendimento completa só o que falta; o operador vê só o das obras dele', async () => {
  const doc = async () => (await como(ADM, "select documento d from clientes where nome = 'Sem documento'"))[0].d
  await expect(como(OP, "select completar_cliente('00000000-0000-0000-0000-000000000092','52998224725')")).rejects.toThrow('Sem acesso'); await como(AT, "select completar_cliente('00000000-0000-0000-0000-000000000092','52998224725','41')"); await como(AT, "select completar_cliente('00000000-0000-0000-0000-000000000092','11222333000181')"); expect(await doc()).toBe('52998224725')
  expect(await como(OP, 'select nome from clientes_das_minhas_obras()')).toEqual([{ nome: 'Fazenda Sol' }]); for (const u of [MOT, FORA, AT]) expect(await como(u, 'select * from clientes_das_minhas_obras()')).toHaveLength(0)
  await expect(como(null, 'select * from clientes_das_minhas_obras()')).rejects.toThrow(); expect(await como(OP, 'select * from clientes')).toHaveLength(0)
})
it('cliente com obra aberta não fica sem documento, e obra sem horas não conclui', async () => {
  const o = '00000000-0000-0000-0000-000000000042', i = it1({ id: '00000000-0000-0000-0000-000000000053', maquina_id: Q2 }); await salva(ADM, obra({ id: o }), [i])
  await expect(como(ADM, "update clientes set documento = null where id = '00000000-0000-0000-0000-000000000091'")).rejects.toThrow('obra aberta'); await expect(salva(ADM, obra({ id: o, status: 'concluida' }), [i])).rejects.toThrow('não tem horas'); await salva(ADM, obra({ id: o, status: 'cancelada' }), [i])
})
