import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, expect, it } from 'vitest'
import { novoBanco } from './base'

/* Migração 15: motorista com vários caminhões, CLT ou PJ, equipe com nome e foto. */
let db: PGlite
const id = (n: number) => `00000000-0000-0000-0000-0000000000${n}`
const [ADM, AT, MOT, M1, M2, C1, C2, C3, V, MOT2] = [10, 11, 12, 21, 22, 31, 32, 33, 41, 13].map(id)
async function como<T = any>(uid: string | null, sql: string): Promise<T[]> {
  await db.exec(`begin; set local role ${uid ? 'authenticated' : 'anon'}; set local "app.uid" = '${uid ?? ''}'; set local "request.jwt.claims" = '{"amr":[{"method":"otp","timestamp":1}]}'`)
  try { const r = await db.query<T>(sql); await db.exec('commit'); return r.rows } catch (e) { await db.exec('rollback'); throw e }
}
beforeAll(async () => {
  db = await novoBanco()
  await db.exec(`insert into auth.users values ('${ADM}','chefe@x.com',now(),'{"full_name":"Marina Duarte","avatar_url":"https://lh3.googleusercontent.com/a"}'),('${AT}','at@x.com',now(),null),('${MOT}','m@x.com',now(),null);
    insert into motoristas (id,nome) values ('${M1}','A'),('${M2}','B');
    insert into acessos (email,papel,motorista_id) values ('chefe@x.com','admin',null),('nunca@x.com','admin',null),('at@x.com','atendimento',null),('m@x.com','motorista','${M1}');
    insert into caminhoes (id,placa,modelo,consumo_kml,km_atual) values ('${C1}','ABC1D23','X',2.5,1000),('${C2}','ABC1234','Y',2.5,1000),('${C3}','ABC1235','Z',2.5,1000);
    insert into viagens (id,caminhao_id,motorista_id,origem,destino,data_saida,km_previsto,status) values ('${V}','${C3}','${M1}','o','d',current_date,100,'planejada')`)
  // Quem já entrou no app tem o acesso ligado à conta
  for (const u of [ADM, AT, MOT]) await como(u, 'select * from meu_acesso()')
}, 40000)
const vigentes = async () => (await db.query<{ c: string; m: string }>(`select caminhao_id c, motorista_id m from atribuicoes where fim is null order by 1`)).rows.map(r => [r.c, r.m])

it('o mesmo motorista fica com dois caminhões; o caminhão troca de motorista sem mexer no outro', async () => {
  await como(ADM, `select atribuir_caminhao('${C1}','${M1}')`); await como(ADM, `select atribuir_caminhao('${C2}','${M1}')`)
  expect(await vigentes()).toEqual([[C1, M1], [C2, M1]])
  await como(ADM, `select atribuir_caminhao('${C1}','${M2}')`); expect(await vigentes()).toEqual([[C1, M2], [C2, M1]])
  await expect(como(MOT, `select atribuir_caminhao('${C1}','${M1}')`)).rejects.toThrow()
})
it('dirige o caminhão da viagem dele mesmo sem ser o habitual, e só ele', async () => {
  await db.exec(`insert into auth.users values ('${MOT2}','b@x.com',now()); insert into acessos (email,papel,motorista_id) values ('b@x.com','motorista','${M2}')`); await como(MOT2, 'select * from meu_acesso()')
  const gasto = (u: string, m: string, c: string) => como(u, `insert into lancamentos (caminhao_id,motorista_id,tipo,valor,data) values ('${c}','${m}','outros',10,current_date)`)
  await gasto(MOT, M1, C3); await gasto(MOT, M1, C2); await gasto(MOT2, M2, C1); await expect(gasto(MOT2, M2, C3)).rejects.toThrow();
})
it('PJ não aceita encargos', async () => {
  const poe = (r: string, e: number) => como(ADM, `insert into motorista_custos (motorista_id,salario_mensal,encargos_pct,regime) values ('${M1}',3000,${e},'${r}') on conflict (motorista_id) do update set encargos_pct = excluded.encargos_pct, regime = excluded.regime`)
  await poe('clt', 68); await poe('pj', 0); await expect(poe('pj', 68)).rejects.toThrow(); await expect(poe('mei', 0)).rejects.toThrow()
})
it('equipe: nome e foto só para o administrador, sem motoristas', async () => {
  const e = (await como(ADM, 'select equipe() r'))[0].r as { email: string; nome: string; foto: string; entrou: boolean }[]
  expect(e.map(x => x.email).sort()).toEqual(['at@x.com', 'chefe@x.com', 'nunca@x.com'])
  expect(e.find(x => x.email === 'chefe@x.com')).toMatchObject({ nome: 'Marina Duarte', foto: 'https://lh3.googleusercontent.com/a', entrou: true }); expect(e.find(x => x.email === 'nunca@x.com')!.entrou).toBe(false)
  for (const u of [AT, MOT]) expect(await como(u, 'select equipe() r').then(r => r[0].r ?? [], () => [])).toEqual([])
  await expect(como(null, 'select equipe()')).rejects.toThrow()
})
it('o botão da notificação chega à lista e ao celular', async () => {
  await db.exec('begin; set local role service_role'); await db.query(`select avisos_gravar($1::jsonb, '{}')`, [JSON.stringify([{ email: 'chefe@x.com', chave: 'conta:x:2026-12-28:0', grupo: 'dinheiro', titulo: 't', corpo: 'c', link: '/pagar?p=x', urgente: true, horas: 5, acao: 'Marcar como paga' }])])
  const p = (await db.query<any>('select avisos_pegar() r')).rows[0].r; await db.exec('commit')
  expect(p[0]).toMatchObject({ acao: 'Marcar como paga', link: '/pagar?p=x' }); expect((await como(ADM, 'select meus_avisos() r'))[0].r.avisos[0].chave).toBe('conta:x:2026-12-28:0')
})
