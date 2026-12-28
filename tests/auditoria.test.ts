import type { PGlite } from '@electric-sql/pglite'
import { afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { novoBanco } from './base'

/* O registro de auditoria: grava tudo, ninguém altera, e mexida feita por fora aparece. */
let db: PGlite, molde: PGlite
const id = (n: number) => `00000000-0000-0000-0000-0000000000${n}`
const [ADM, AT, MOT, M1, C1, K] = [10, 11, 12, 21, 31, 61].map(id)
async function como<T = any>(uid: string, sql: string, papel = 'authenticated'): Promise<T[]> {
  await db.exec(`begin; set local role ${papel}; set local "app.uid" = '${uid}'; set local "request.jwt.claims" = '{"amr":[{"method":"otp","timestamp":1}]}'`)
  try { const r = await db.query<T>(sql); await db.exec('commit'); return r.rows } catch (e) { await db.exec('rollback'); throw e }
}
const log = async (w: string) => (await db.query<any>(`select * from auditoria.registro where ${w} order by id`)).rows
const confere = async () => (await como(ADM, 'select auditoria_conferir() r'))[0].r

beforeAll(async () => {
  db = molde = await novoBanco()
  await db.exec(`insert into auth.users values ('${ADM}','chefe@x.com',now()),('${AT}','at@x.com',now()),('${MOT}','m@x.com',now());
    insert into motoristas (id,nome,telefone) values ('${M1}','João da Silva','41999990000');
    insert into acessos (email,papel,motorista_id) values ('chefe@x.com','admin',null),('at@x.com','atendimento',null),('m@x.com','motorista','${M1}');
    insert into caminhoes (id,placa,modelo,consumo_kml,km_atual) values ('${C1}','ABC1D23','X',2.5,1000); insert into clientes (id,nome,documento) values ('${K}','Cliente Exemplo','52998224725')`)
  for (const u of [ADM, AT, MOT]) await como(u, 'select * from meu_acesso()')
}, 60000)
beforeEach(async () => { db = await molde.clone() as PGlite }, 60000)
afterEach(() => db.close())

it('toda tabela do app está vigiada, e uma nova sem vigia é denunciada', async () => {
  expect(await confere()).toMatchObject({ quebra: null, soltos: 0, desligadas: [] })
  await db.exec('create table public.nova (id int primary key)'); expect((await confere()).desligadas).toEqual(['nova'])
  await db.exec('alter table public.viagens disable trigger zz_auditoria'); expect((await confere()).desligadas.sort()).toEqual(['nova', 'viagens'])
})
it('guarda quem fez, quando, o antes e o depois', async () => {
  await como(ADM, `update caminhoes set modelo='Y', km_atual=1200 where id='${C1}'`)
  const [r] = (await log(`tabela='caminhoes' and operacao='alterou'`)).slice(-1)
  expect(r).toMatchObject({ quem: ADM, papel: 'admin', origem: 'app', chave: C1, antes: { modelo: 'X', km_atual: 1000 }, depois: { modelo: 'Y', km_atual: 1200 } }); expect(Date.now() - +r.em).toBeLessThan(60000)
  await como(AT, `insert into postos (nome) values ('Posto P')`); expect((await log(`tabela='postos' and papel='atendimento'`)).at(-1).depois.nome).toBe('Posto P')
  await como(ADM, 'delete from postos'); expect((await log(`tabela='postos' and operacao='apagou'`)).at(-1).antes.nome).toBe('Posto P')
  await db.exec(`update caminhoes set modelo='Z'`); expect((await log(`tabela='caminhoes'`)).at(-1)).toMatchObject({ quem: null, origem: 'postgres' }) // direto no banco também aparece
  const n = (await log('true')).length; await db.exec(`update caminhoes set modelo='Z'`); expect(await log('true')).toHaveLength(n) // nada mudou
})
it('registra a entrada uma vez por dia e o que foi recusado não entra', async () => {
  await como(MOT, 'select * from meu_acesso()'); expect(await log(`operacao='entrou' and quem='${MOT}'`)).toHaveLength(1)
  const n = (await log('true')).length; await expect(como(MOT, `insert into clientes (nome) values ('x')`)).rejects.toThrow(); expect(await log('true')).toHaveLength(n)
})
it('dados pessoais não ficam em texto claro', async () => {
  const t = JSON.stringify(await log('true')); for (const x of ['41999990000', '52998224725', 'chefe@x.com', 'm@x.com', 'da Silva']) expect(t, x).not.toContain(x); expect(t).toContain('João d.')
})
it('ninguém altera, apaga nem esvazia, nem o dono do banco pelos caminhos normais', async () => {
  for (const q of ['update auditoria.registro set quem=null', 'delete from auditoria.registro', 'delete from auditoria.elo', `insert into auditoria.registro (origem,tabela,operacao) values ('x','x','incluiu')`, 'select * from auditoria.registro', 'truncate auditoria.registro', `select auditoria.selo('', null)`]) {
    for (const u of [ADM, AT, MOT]) await expect(como(u, q), q).rejects.toThrow('permission denied'); await expect(como(ADM, q, 'service_role'), q).rejects.toThrow('permission denied')
  }
  for (const q of ['update auditoria.registro set quem=null', 'delete from auditoria.registro', 'update auditoria.elo set n=n', 'delete from auditoria.elo', 'truncate auditoria.registro, auditoria.elo']) await expect(db.exec(q), q).rejects.toThrow('não pode ser alterado')
  await expect(db.exec(`set session_replication_role = replica; delete from auditoria.elo`)).rejects.toThrow('não pode ser alterado')
})
it('quem desliga a proteção com a senha do banco quebra a corrente', async () => {
  await como(ADM, `update caminhoes set modelo='Y'`); await como(ADM, `update caminhoes set modelo='W'`); const antes = await confere(); expect(antes).toMatchObject({ quebra: null, soltos: 0 }); expect(antes.ate).toBe(antes.total)
  const alvo = (await log(`tabela='caminhoes' and operacao='alterou'`))[0], n = (await db.query<any>(`select n::int from auditoria.elo where registro_id=${alvo.id}`)).rows[0].n
  await db.exec(`alter table auditoria.registro disable trigger all`)
  await db.exec(`begin; update auditoria.registro set depois='{"modelo":"falso"}' where id=${alvo.id}`); expect((await db.query<any>(`select 1`)).rows).toHaveLength(1); await db.exec('commit'); expect((await confere()).quebra).toBe(n)
  await db.exec(`delete from auditoria.registro where id=${alvo.id}`); expect((await confere()).quebra).toBe(n)
  await db.exec(`insert into auditoria.registro (origem,tabela,operacao) values ('x','x','incluiu')`); expect((await confere()).soltos).toBe(1)
})
it('refazer a corrente inteira muda o selo que os aparelhos guardaram', async () => {
  const [{ r: visto }] = await como(ADM, 'select auditoria_selo() r'); expect((await como(ADM, `select auditoria_selo(${visto.n}) r`))[0].r).toEqual(visto)
  await db.exec(`alter table auditoria.registro disable trigger all; alter table auditoria.elo disable trigger all; update auditoria.registro set papel='outro' where id=3; delete from auditoria.elo;
    do $$ declare x auditoria.registro; h text := ''; k int := 0; begin for x in select * from auditoria.registro order by id loop k := k + 1; h := auditoria.selo(h, x); insert into auditoria.elo values (k, x.id, h); end loop; end $$;`)
  expect((await confere()).quebra).toBeNull(); expect((await como(ADM, `select auditoria_selo(${visto.n}) r`))[0].r.selo).not.toBe(visto.selo)
})
it('o fuso da conexão não muda o selo; a conferência continua de onde parou', async () => {
  await db.exec(`set timezone = 'Asia/Tokyo'`); await como(ADM, `update caminhoes set modelo='Q'`); await db.exec(`set timezone = 'America/Sao_Paulo'`); const r = await confere(); expect(r.quebra).toBeNull()
  expect((await como(ADM, `select auditoria_conferir(${r.total - 2}) r`))[0].r).toMatchObject({ ate: r.total, selo: r.selo, quebra: null })
})
it('só o administrador lê, com filtros e em páginas', async () => {
  for (const u of [AT, MOT]) { await expect(como(u, 'select auditoria_ler() r')).rejects.toThrow('Sem acesso'); await expect(como(u, 'select auditoria_conferir() r')).rejects.toThrow('Sem acesso'); expect((await como(u, 'select auditoria_selo() r'))).toEqual([{ r: null }]) }
  const [{ r }] = await como(ADM, `select auditoria_ler(p_tabela => 'motoristas') r`); expect(r.every((x: any) => x.tabela === 'motoristas')).toBe(true)
  const [{ r: e }] = await como(ADM, `select auditoria_ler(p_quem => '${MOT}') r`); expect(e[0]).toMatchObject({ operacao: 'entrou', nome: 'João da Silva' })
  const [{ r: t }] = await como(ADM, 'select auditoria_ler() r'), [{ r: p }] = await como(ADM, `select auditoria_ler(${t.at(-1).id}) r`); expect(p.every((x: any) => x.id < t.at(-1).id)).toBe(true); expect((await como(ADM, `select auditoria_ler(p_ate => current_date - 3) r`))[0].r).toEqual([])
})
it('se o registro falhar, a mudança não vale', async () => {
  await db.exec('drop table auditoria.elo cascade'); await expect(como(ADM, `update caminhoes set modelo='Y'`)).rejects.toThrow(); expect((await db.query<any>('select modelo from caminhoes')).rows[0].modelo).toBe('X')
})
