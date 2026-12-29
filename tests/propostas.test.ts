import type { PGlite } from '@electric-sql/pglite'
import { afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { novoBanco } from './base'

/* Migração 23: propostas guardadas. Só o escritório lê e escreve. */
let db: PGlite, molde: PGlite
const id = (n: number) => `00000000-0000-0000-0000-0000000000${n}`
const [ADM, AT, MOT, M1, P1, P2] = [10, 11, 12, 21, 71, 72].map(id)
async function como<T = any>(uid: string, sql: string): Promise<T[]> {
  await db.exec(`begin; set local role authenticated; set local "app.uid" = '${uid}'; set local "request.jwt.claims" = '{"amr":[{"method":"otp","timestamp":1}]}'`)
  try { const r = await db.query<T>(sql); await db.exec('commit'); return r.rows.length ? r.rows : Array(r.affectedRows ?? 0).fill({}) } catch (e) { await db.exec('rollback'); throw e }
}
const nova = (p: string, extra = '', valor = '') => `insert into propostas (id,origem,destino,frete,valida_ate${extra}) values ('${p}','Curitiba, PR','Santos, SP',3500,'2027-01-10'${valor})`

beforeAll(async () => {
  db = molde = await novoBanco()
  await db.exec(`insert into motoristas (id,nome) values ('${M1}','Ana Lima');
    insert into acessos (email,papel,motorista_id) values ('chefe@x.com','admin',null),('at@x.com','atendimento',null),('m@x.com','motorista','${M1}');
    insert into auth.users values ('${ADM}','chefe@x.com',now()),('${AT}','at@x.com',now()),('${MOT}','m@x.com',now())`)
  for (const u of [ADM, AT, MOT]) await como(u, 'select * from meu_acesso()')
}, 60000)
beforeEach(async () => { db = await molde.clone() as PGlite }, 60000)
afterEach(() => db.close())

it('administrador e atendimento guardam, mudam e apagam as propostas um do outro', async () => {
  await como(AT, nova(P1)); await como(ADM, nova(P2))
  expect(await como(AT, 'select * from propostas')).toHaveLength(2)
  expect(await como(ADM, `update propostas set frete = 3600 where id = '${P1}'`)).toHaveLength(1)
  expect(await como(AT, `delete from propostas where id = '${P2}'`)).toHaveLength(1)
})
it('salvar de novo atualiza a mesma, como o app faz', async () => {
  const envia = (frete: number) => como(AT, `insert into propostas (id,origem,destino,frete,valida_ate) values ('${P1}','Curitiba, PR','Santos, SP',${frete},'2027-01-10')
    on conflict (id) do update set id = excluded.id, origem = excluded.origem, destino = excluded.destino, frete = excluded.frete, valida_ate = excluded.valida_ate`)
  await envia(3500); await envia(3700)
  expect(await como(AT, 'select frete from propostas')).toEqual([{ frete: '3700.00' }])
})
it('o motorista não vê nem cria', async () => {
  await como(AT, nova(P1))
  expect(await como(MOT, 'select * from propostas')).toHaveLength(0)
  expect(await como(MOT, 'delete from propostas')).toHaveLength(0)
  await expect(como(MOT, nova(P2))).rejects.toThrow()
})
it('ninguém diz que foi outra pessoa quem criou', async () => {
  await expect(como(AT, nova(P1, ',criada_por', `,'${ADM}'`))).rejects.toThrow()
  await como(AT, nova(P1)); await expect(como(ADM, `update propostas set criada_por = '${ADM}'`)).rejects.toThrow()
  expect(await como(ADM, 'select criada_por from propostas')).toEqual([{ criada_por: AT }])
})
it('fica registrada na auditoria, que continua inteira', async () => {
  await como(AT, nova(P1))
  expect((await db.query<any>(`select count(*)::int n from auditoria.registro where tabela = 'propostas'`)).rows[0].n).toBe(1)
  expect((await como(ADM, 'select auditoria_conferir() r'))[0].r).toMatchObject({ quebra: null, soltos: 0, desligadas: [] })
})
