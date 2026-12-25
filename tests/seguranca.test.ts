import type { PGlite } from '@electric-sql/pglite'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { doDia } from '../src/dominio/avisos'
import { codifica } from '../src/dominio/rota'
import { novoBanco } from './base'

/* Ataques da auditoria de 25/12/2026. Sempre um usuário com login chamando a API direto, sem as telas do app. */
let db: PGlite, molde: PGlite // cada teste recebe uma cópia do molde
const [ADM, A, B, N] = [1, 2, 3, 4].map(n => `00000000-0000-0000-0000-00000000000${n}`)
const [MA, MB, CA, CB, VA, VC, P, G, G2] = [11, 12, 21, 22, 31, 33, 41, 51, 52].map(n => `00000000-0000-0000-0000-0000000000${n}`)
async function como<T = any>(uid: string, sql: string, metodo = 'otp'): Promise<T[]> {
  await db.exec(`begin; set local role authenticated; set local "app.uid" = '${uid}'; set local "request.jwt.claims" = '{"amr":[{"method":"${metodo}","timestamp":1}]}'`)
  try { const r = await db.query<T>(sql); await db.exec('commit'); return r.rows.length ? r.rows : Array(r.affectedRows ?? 0).fill({}) } catch (e) { await db.exec('rollback'); throw e }
}
const gasto = (id: string, o: Record<string, string> = {}, uid = A) => {
  const x = { id: `'${id}'`, caminhao_id: `'${CA}'`, motorista_id: `'${MA}'`, viagem_id: `'${VA}'`, tipo: `'outros'`, valor: '10', ...o }
  return como(uid, `insert into lancamentos (${Object.keys(x)}) values (${Object.values(x)})`)
}
const corrige = (id: string, valor = '999', data = 'current_date', uid = A) => como(uid, `select corrigir_lancamento('${id}',${data},${valor},null,null,false,null,'motorista',null)`)
const um = async (sql: string) => (await db.query<any>(sql)).rows[0]

beforeAll(async () => {
  db = molde = await novoBanco()
  await db.exec(`insert into auth.users values ('${ADM}','chefe@x.com',now()),('${A}','a@x.com',now()),('${B}','b@x.com',now()),('${N}','novo@x.com',now());
    insert into motoristas (id,nome) values ('${MA}','A'),('${MB}','B');
    insert into acessos (email,papel,motorista_id) values ('chefe@x.com','admin',null),('novo@x.com','admin',null),('a@x.com','motorista','${MA}'),('b@x.com','motorista','${MB}');
    insert into caminhoes (id,placa,modelo,consumo_kml,km_atual,tanque_litros) values ('${CA}','ABC1D23','X',2.5,1000,500),('${CB}','ABC1234','Y',2.5,1000,500);
    insert into atribuicoes (caminhao_id,motorista_id,inicio) values ('${CA}','${MA}',current_date-30),('${CB}','${MB}',current_date-30);
    insert into viagens (id,caminhao_id,motorista_id,origem,destino,data_saida,km_previsto) values ('${VA}','${CA}','${MA}','o','d',current_date,100),('${VC}','${CA}','${MA}','o','d',current_date,100);`)
  for (const u of [ADM, A, B]) await como(u, 'select * from meu_acesso()')
}, 60000)
beforeEach(async () => { db = await molde.clone() as PGlite }, 60000)
afterEach(() => db.close())

it('sessão aberta com senha não é ninguém, nem para vincular a conta', async () => {
  expect(await como(N, 'select * from meu_acesso()', 'password')).toHaveLength(0); expect((await um(`select user_id from acessos where email='novo@x.com'`)).user_id).toBeNull()
  expect(await como(ADM, 'select * from acessos', 'password')).toHaveLength(0); expect(await como(A, 'select * from viagens', 'password')).toHaveLength(0)
  for (const m of ['otp', 'oauth', 'magiclink', 'email/signup']) expect(await como(ADM, 'select * from acessos', m), m).toHaveLength(4)
  expect((await como(N, 'select * from meu_acesso()'))[0].papel).toBe('admin')
})
it('trocar o e-mail da conta derruba o vínculo', async () => {
  await db.exec(`update auth.users set email='outro@y.com' where id='${ADM}'`)
  expect(await como(ADM, 'select * from acessos')).toHaveLength(0); expect(await como(ADM, 'select * from meu_acesso()')).toHaveLength(0)
})
it('cadastro de conta: só quem o administrador liberou', async () => {
  const h = async (e: string) => (await um(`select so_cadastrados('{"user":{"email":"${e}"}}') r`)).r
  expect(await h('A@x.com')).toEqual({}); expect((await h('estranho@x.com')).error.http_code).toBe(403); expect((await um(`select so_cadastrados('{"user":{}}') r`)).r.error.http_code).toBe(403)
  await expect(como(A, `select so_cadastrados('{}')`)).rejects.toThrow('permission denied')
})
it('a janela de 24 horas usa a hora do servidor', async () => {
  await gasto(G, { criado_em: `'2099-01-01'` }); expect((await um(`select criado_em <= now() ok from lancamentos where id='${G}'`)).ok).toBe(true)
  await db.exec(`update lancamentos set criado_em = now() - interval '2 days' where id='${G}'`)
  await expect(corrige(G)).rejects.toThrow('24 horas'); expect(await como(A, `delete from lancamentos where id='${G}'`)).toHaveLength(0)
})
it('conta paga ou conferida não vira gasto do motorista', async () => {
  for (const [id, x] of [[G, 'pago_em=current_date'], [G2, 'conferido=true']]) {
    await gasto(id, { pago_por: `'empresa'`, vencimento: 'current_date' }); await como(ADM, `update lancamentos set ${x} where id='${id}'`)
    await expect(corrige(id)).rejects.toThrow('pago ou conferido'); expect(await como(A, `delete from lancamentos where id='${id}'`)).toHaveLength(0)
    await corrige(id, '12', 'current_date', ADM)
  }
})
it('gasto de acerto fechado não some; sem acerto, o motorista ainda apaga o dele', async () => {
  await gasto(G); await gasto(G2, { viagem_id: `'${VC}'` })
  await como(ADM, `insert into acertos (viagem_id,motorista_id,frete,comissao_pct,comissao,diarias,gastos,adiantado,recebido,saldo) values ('${VA}','${MA}',0,0,0,0,10,0,0,10)`)
  expect(await como(A, 'delete from lancamentos')).toHaveLength(1); expect((await db.query<any>('select id from lancamentos')).rows).toEqual([{ id: G }])
})
it('NaN, infinity e data futura não entram', async () => {
  await expect(gasto(G, { valor: `'NaN'` })).rejects.toThrow('valor_real'); await expect(gasto(G, { tipo: `'combustivel'`, litros: `'NaN'` })).rejects.toThrow('litros_real')
  for (const x of [`'infinity'`, `'2099-01-01'`]) await expect(gasto(G, { data: x })).rejects.toThrow('futuro')
  await expect(gasto(G, { data: `'-infinity'` })).rejects.toThrow('datas_reais')
  await gasto(G); await expect(corrige(G, `'NaN'`)).rejects.toThrow('valor_real'); await expect(corrige(G, '10', `'2099-01-01'`)).rejects.toThrow('futuro')
  for (const x of [`'infinity'`, 'current_date+90', 'current_date-90', 'null']) await expect(como(A, `select iniciar_viagem('${VA}',1000,${x})`)).rejects.toThrow('data')
})
it('km e datas da viagem precisam fazer sentido', async () => {
  await expect(como(A, `select iniciar_viagem('${VA}',null)`)).rejects.toThrow('km'); await como(A, `select iniciar_viagem('${VA}',1000)`)
  await expect(como(A, `select concluir_viagem('${VA}',null)`)).rejects.toThrow('km'); await expect(como(A, `select concluir_viagem('${VA}',1100,current_date+90)`)).rejects.toThrow('data'); await expect(como(A, `select concluir_viagem('${VA}',900000)`)).rejects.toThrow('km')
  await como(A, `select concluir_viagem('${VA}',1100)`); expect((await um(`select status from viagens where id='${VA}'`)).status).toBe('concluida')
})
it('comprovante só da própria pasta', async () => {
  await expect(gasto(G, { comprovante: `'${MB}/1.jpg'` })).rejects.toThrow('row-level'); await gasto(G, { comprovante: `'${MA}/1.jpg'` })
})
it('rota: conteúdo estranho ou grande demais não entra', async () => {
  const poe = (postos: string, linha = 'abcd') => como(A, `insert into viagem_rotas (viagem_id,nome,km,minutos,linha,postos) values ('${VC}','x',10,10,$q$${linha}$q$,${postos})`)
  for (const x of ['[null]', '[1]', '[["a",1]]', '[["a","b",1]]', '[[1,2,3]]', '[{"a":1}]', '[["a",1,2],null]']) await expect(poe(`'${x}'`), x).rejects.toThrow('rota_postos_formato')
  await expect(poe(`(select jsonb_agg('["",0,0]'::jsonb) from generate_series(1,301))`)).rejects.toThrow('rota_postos_limite')
  const linha = (n: number) => codifica(Array.from({ length: n }, (_, k) => [-20 - k * .01, -45 + Math.sin(k)]))
  await expect(poe(`'[]'`, linha(1700))).rejects.toThrow('rota_linha_limite'); await poe(`'[["Posto São João",-24.5,-48]]'`, linha(1500))
})
it('um dado ruim não derruba os outros avisos do dia', async () => {
  const seg = (await um('select segredo from avisos_config')).segredo, h = (await um('select current_date::text d')).d, d = (await um(`select avisos_ler('${seg}') z`)).z.dados
  const antes = doDia(d, h).length, calado = vi.spyOn(console, 'error').mockImplementation(() => {}); expect(antes).toBeGreaterThan(1)
  d.viagens.unshift({ ...d.viagens[0], id: 'ruim', status: 'em_andamento', data_saida: 'infinity' }); d.financiamentos.push({ caminhao_id: CA, proximo_vencimento: null })
  expect(doDia(d, h)).toHaveLength(antes); expect(calado).toHaveBeenCalled(); calado.mockRestore()
})
it('o km do caminhão não sobe aos saltos', async () => {
  const km = async () => (await um(`select km_atual k from caminhoes where id='${CA}'`)).k, le = (k: number, u = A) => como(u, `select informar_tanque('${CA}',${k},10)`)
  await le(9000); await expect(le(18000)).rejects.toThrow('subiu demais'); await gasto(G, { km: '18500' }); expect(await km()).toBe(9000)
  await le(10900); expect(await km()).toBe(10900); await db.exec(`update caminhoes set km_base_em = now() - interval '8 days'`); await le(20000); expect(await km()).toBe(20000)
  await como(ADM, `update caminhoes set km_atual=50000 where id='${CA}'`); await le(51000); expect(await km()).toBe(51000)
})
it('só mexe no marcador quem está com o caminhão', async () => {
  await como(ADM, `update viagens set status='cancelada'`); await como(ADM, `select atribuir_caminhao('${CA}','${MB}')`)
  await expect(como(A, `select informar_tanque('${CA}',1100,10)`)).rejects.toThrow('não encontrado'); await como(B, `select informar_tanque('${CA}',1100,10)`)
})
it('limites de uso por pessoa', async () => {
  const usa = async (u: string, a: string) => (await como(u, `select usar_rotas('${a}') r`))[0].r
  expect(await usa(A, 'rotas')).toBe(true); await db.exec(`update privado.usos set n = 80`); expect(await usa(A, 'rotas')).toBe(false); expect(await usa(A, 'postos')).toBe(true); expect(await usa(B, 'rotas')).toBe(true); expect(await usa(A, 'outra')).toBe(false)
  await expect(usa(N, 'rotas')).rejects.toThrow('Sem acesso'); await expect(como(A, 'select * from privado.usos')).rejects.toThrow('permission denied'); await expect(como(A, `select privado.conta_uso('x',1)`)).rejects.toThrow('permission denied')
  await como(A, `select resolver_posto('${P}','Posto A')`); await db.exec(`update privado.usos set n = 60 where acao='cadastro'`); await expect(como(A, `select resolver_posto('${G}','Posto B')`)).rejects.toThrow('Muitos'); await como(ADM, `insert into postos (nome) values ('Do chefe')`)
  await gasto(G); await db.exec(`update privado.usos set n = 200 where acao='gasto'`); await expect(gasto(G2)).rejects.toThrow('Muitos')
})
it('no máximo 10 celulares por pessoa, sempre os últimos', async () => {
  for (let i = 0; i < 12; i++) await como(A, `select registrar_aparelho('https://fcm.googleapis.com/${i}','${'p'.repeat(87)}','${'a'.repeat(22)}')`)
  const l = (await db.query<any>('select endpoint from aparelhos')).rows.map(x => x.endpoint.split('/').at(-1)); expect(l).toHaveLength(10); expect(l).toContain('11'); expect(l).not.toContain('0')
})
it('ninguém esvazia tabelas', async () => {
  const { rows } = await db.query<any>(`select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and (has_table_privilege('authenticated',c.oid,'truncate') or has_table_privilege('anon',c.oid,'truncate') or not c.relrowsecurity)`); expect(rows).toEqual([])
})
