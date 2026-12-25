import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { beforeAll, expect, it } from 'vitest'

let db: PGlite
const [ADM, A, B, X] = [1, 2, 3, 4].map(n => `00000000-0000-0000-0000-00000000000${n}`)
const [MA, MB, CA, CB, VA, VB] = [11, 12, 21, 22, 31, 32].map(n => `00000000-0000-0000-0000-0000000000${n}`)

async function como<T = any>(uid: string | null, sql: string): Promise<T[]> {
  await db.exec(`begin; set local role ${uid ? 'authenticated' : 'anon'}; set local "app.uid" = '${uid ?? ''}'`)
  try { const r = await db.query<T>(sql); await db.exec('commit'); return r.rows.length ? r.rows : Array(r.affectedRows ?? 0).fill({}) }
  catch (e) { await db.exec('rollback'); throw e }
}
const lanca = (uid: string, m: string, c: string, extra = '') =>
  como(uid, `insert into lancamentos (caminhao_id, motorista_id, tipo, valor ${extra ? ', viagem_id' : ''}) values ('${c}','${m}','pedagio',10 ${extra})`)

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`create role anon; create role authenticated; create schema auth; create schema storage;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    grant usage on schema auth, storage, public to anon, authenticated;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security; grant all on storage.objects to authenticated, anon;
    create function storage.foldername(n text) returns text[] language sql as $$ select string_to_array(n, '/') $$;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;`)
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync('supabase/migrations/' + f, 'utf8'))
  await db.exec(`insert into auth.users values ('${ADM}','Chefe@x.com',now()),('${A}','a@x.com',now()),('${B}','b@x.com',now()),('${X}','naoconfirmado@x.com',null);
    insert into motoristas (id,nome) values ('${MA}','A'),('${MB}','B');
    insert into motorista_custos (motorista_id,salario_mensal) values ('${MA}',3000);
    insert into acessos (email,papel,motorista_id) values ('chefe@x.com','admin',null),('a@x.com','motorista','${MA}'),('b@x.com','motorista','${MB}'),('naoconfirmado@x.com','admin',null);
    insert into caminhoes (id,placa,modelo,consumo_kml,km_atual) values ('${CA}','ABC1D23','X',2.5,1000),('${CB}','ABC1234','Y',2.5,1000);
    insert into atribuicoes (caminhao_id,motorista_id) values ('${CA}','${MA}'),('${CB}','${MB}');
    insert into viagens (id,caminhao_id,motorista_id,origem,destino,data_saida,km_previsto) values ('${VA}','${CA}','${MA}','o','d',current_date,100),('${VB}','${CB}','${MB}','o','d',current_date,100);
    insert into viagem_fretes (viagem_id,valor,forma_pagamento) values ('${VA}',5000,'carta_frete');
    insert into financiamentos values ('${CA}',480000,20,40,'2027-01-10');`)
  for (const u of [ADM, A, B]) await como(u, 'select * from meu_acesso()')
}, 60000)

it('vincula pelo e-mail verificado e ignora não verificado', async () => {
  expect((await como(ADM, 'select * from meu_acesso()'))[0].papel).toBe('admin')
  expect(await como(X, 'select * from meu_acesso()')).toHaveLength(0)
  expect(await como(X, 'select * from caminhoes')).toHaveLength(0)
})
it('anônimo não lê tabelas nem executa funções', async () => {
  for (const t of ['caminhoes', 'viagens', 'acessos', 'parametros', 'viagem_fretes', 'adiantamentos']) await expect(como(null, `select * from ${t}`)).rejects.toThrow()
  await expect(como(null, 'select * from meu_acesso()')).rejects.toThrow()
  await expect(como(null, 'select preco_diesel()')).rejects.toThrow()
})
it('motorista só vê o que é dele e nunca valores sigilosos', async () => {
  for (const t of ['caminhoes', 'viagens', 'motoristas', 'atribuicoes']) expect(await como(A, `select * from ${t}`), t).toHaveLength(1)
  for (const t of ['viagem_fretes', 'motorista_custos', 'caminhao_custos', 'financiamentos', 'parametros', 'acessos']) expect(await como(A, `select * from ${t}`), t).toHaveLength(0)
  await expect(como(A, `insert into financiamentos values ('${CB}',1,0,1,'2027-01-10')`)).rejects.toThrow()
  expect(await como(ADM, 'select * from financiamentos')).toHaveLength(1)
  expect((await como(ADM, 'select * from viagem_fretes'))[0].forma_pagamento).toBe('carta_frete')
  await expect(como(ADM, `update viagem_fretes set forma_pagamento='boleto'`)).rejects.toThrow()
})
it('motorista não vira admin nem altera viagem ou cadastro', async () => {
  expect(await como(A, `update acessos set papel='admin'`)).toHaveLength(0)
  await expect(como(A, `insert into acessos (email,papel) values ('z@x.com','admin')`)).rejects.toThrow()
  expect(await como(A, `update viagens set km_previsto=1`)).toHaveLength(0)
  expect(await como(A, `update caminhoes set km_atual=0`)).toHaveLength(0)
  await expect(como(A, `select atribuir_caminhao('${CB}','${MA}')`)).rejects.toThrow()
})
it('motorista lança só no próprio caminhão e viagem', async () => {
  await lanca(A, MA, CA); await lanca(A, MA, CA, `,'${VA}'`)
  await expect(lanca(A, MA, CB)).rejects.toThrow()
  await expect(lanca(A, MB, CB)).rejects.toThrow()
  await expect(lanca(A, MA, CA, `,'${VB}'`)).rejects.toThrow()
  expect(await como(B, 'select * from lancamentos')).toHaveLength(0)
  expect(await como(ADM, 'select * from lancamentos')).toHaveLength(2)
})
it('apaga o próprio lançamento só em 24h', async () => {
  await db.exec(`update lancamentos set criado_em = now() - interval '2 days' where viagem_id is null`)
  expect(await como(A, 'delete from lancamentos')).toHaveLength(1)
})
it('inicia e conclui a viagem, tolera reenvio, protege a alheia', async () => {
  await expect(como(A, `select iniciar_viagem('${VB}',1)`)).rejects.toThrow()
  await como(A, `select iniciar_viagem('${VA}',1000)`)
  await expect(como(A, `select concluir_viagem('${VA}',900)`)).rejects.toThrow()
  for (let i = 0; i < 2; i++) await como(A, `select concluir_viagem('${VA}',1120)`)
  expect((await como(ADM, `select status, km_final from viagens where id='${VA}'`))[0]).toEqual({ status: 'concluida', km_final: 1120 })
  expect((await como(ADM, `select km_atual from caminhoes where id='${CA}'`))[0].km_atual).toBe(1120)
})
it('hodômetro ignora salto absurdo', async () => {
  for (const km of [1300, 999999]) await como(A, `insert into lancamentos (caminhao_id,motorista_id,tipo,valor,litros,km) values ('${CA}','${MA}','combustivel',10,2,${km})`)
  expect((await como(ADM, `select km_atual from caminhoes where id='${CA}'`))[0].km_atual).toBe(1300)
})
it('comprovante só na própria pasta', async () => {
  await como(A, `insert into storage.objects (bucket_id,name) values ('comprovantes','${MA}/1.jpg')`)
  await expect(como(A, `insert into storage.objects (bucket_id,name) values ('comprovantes','${MB}/1.jpg')`)).rejects.toThrow()
  expect(await como(B, 'select * from storage.objects')).toHaveLength(0)
})
it('mecânico incluído pelo motorista fica na base, sem duplicar, e o histórico não mostra valores', async () => {
  const [P1, P2, S1] = [41, 42, 51].map(n => `00000000-0000-0000-0000-0000000000${n}`), res = (u: string | null, p: string, nome: string, s = 'carburador') => como(u, `select * from resolver_oficina('${p}','${nome}','${S1}','${s}')`)
  const [a] = await res(A, P1, ' Oficina  do Zé '), [b] = await res(B, P2, 'oficina do zé')
  expect(a.prestador_id).toBe(P1); expect(b).toEqual(a) // mesmo nome: usa o primeiro cadastro, e o serviço que já existia
  expect((await como(B, 'select nome from prestadores'))).toEqual([{ nome: 'Oficina do Zé' }])
  await como(A, `insert into lancamentos (caminhao_id,motorista_id,tipo,valor,prestador_id,servico_id) values ('${CA}','${MA}','mecanica',777,'${P1}','${a.servico_id}')`)
  await expect(como(A, `insert into lancamentos (caminhao_id,motorista_id,tipo,valor,prestador_id) values ('${CA}','${MA}','pedagio',5,'${P1}')`)).rejects.toThrow()
  const h = (await como(B, 'select historico_oficina() h'))[0].h
  expect(h).toHaveLength(1); expect(h[0]).toMatchObject({ caminhao_id: CA, prestador_id: P1 }); expect(JSON.stringify(h)).not.toContain('777')
  await expect(res(null, P2, 'Outro')).rejects.toThrow(); await expect(res(X, P2, 'Outro')).rejects.toThrow()
  expect((await como(X, 'select historico_oficina() h'))[0].h).toEqual([])
  await expect(como(A, `insert into prestadores (nome) values ('Direto')`)).rejects.toThrow(); expect(await como(A, `update prestadores set nome='Zero'`)).toHaveLength(0)
  expect(await como(A, `update servicos set retorno_dias=1`)).toHaveLength(0); expect(await como(ADM, `update prestadores set ativo=false where id='${P1}'`)).toHaveLength(1)
})
it('valor do frete: oculto por padrão, liberado frete a frete, e só para o motorista da viagem', async () => {
  const cargas = async (u: string) => (await como(u, 'select minhas_cargas() c'))[0].c
  await como(ADM, `insert into viagem_fretes (viagem_id,trecho,peso_t,valor_t,valor,vale_pedagio,ordem) values ('${VA}','PG → Paranaguá',45.740,163,7455.62,321,1)`)
  let c = await cargas(A); expect(c).toHaveLength(2); expect(c[1]).toMatchObject({ trecho: 'PG → Paranaguá', peso_t: 45.74, valor: null, valor_t: null, vale_pedagio: null, forma_pagamento: null })
  for (const x of ['5000', '7455', '163', '321', 'carta_frete']) expect(JSON.stringify(c)).not.toContain(x)
  expect(await como(A, 'update viagem_fretes set visivel_motorista = true')).toHaveLength(0) // não se libera sozinho
  expect(await como(ADM, `update viagem_fretes set visivel_motorista = true where trecho is not null`)).toHaveLength(1)
  c = await cargas(A); expect(c[0].valor).toBeNull(); expect(c[1]).toMatchObject({ valor: 7455.62, valor_t: 163, vale_pedagio: 321 })
  expect(JSON.stringify(c)).not.toContain('5000'); expect(await como(A, 'select * from viagem_fretes')).toHaveLength(0)
  expect(await cargas(B)).toEqual([]); expect(await cargas(X)).toEqual([]); await expect(como(null, 'select minhas_cargas()')).rejects.toThrow()
  await como(ADM, `update viagem_fretes set visivel_motorista = false`); expect((await cargas(A))[1].valor).toBeNull()
  await expect(como(ADM, `insert into viagem_fretes (viagem_id,peso_t,valor_t,valor) values ('${VA}',10,100,900)`)).rejects.toThrow()
})
it('adiantamento: o motorista vê o dele e não altera', async () => {
  await como(ADM, `insert into adiantamentos (viagem_id,valor,forma_pagamento) values ('${VA}',500,'pix')`)
  expect(await como(A, 'select * from adiantamentos')).toHaveLength(1); expect(await como(B, 'select * from adiantamentos')).toHaveLength(0)
  await expect(como(A, `insert into adiantamentos (viagem_id,valor) values ('${VA}',1)`)).rejects.toThrow()
  expect(await como(A, 'update adiantamentos set valor=1')).toHaveLength(0); expect(await como(A, 'delete from adiantamentos')).toHaveLength(0)
})
it('gasto: quem pagou e vencimento só em conta da empresa', async () => {
  const g = (x: string) => como(A, `insert into lancamentos (caminhao_id,motorista_id,tipo,valor,pago_por,vencimento) values ('${CA}','${MA}','outros',10,${x})`)
  await g(`'empresa','2027-01-10'`); await g(`'motorista',null`)
  await expect(g(`'motorista','2027-01-10'`)).rejects.toThrow(); await expect(g(`'outro',null`)).rejects.toThrow()
})
it('cada administrador escolhe os próprios painéis', async () => {
  expect((await como(ADM, `select paineis from acessos where email='chefe@x.com'`))[0].paineis).toEqual(['saldo', 'decisoes'])
  expect(await como(ADM, `update acessos set paineis='{mapa}' where email='chefe@x.com'`)).toHaveLength(1)
  for (const p of ['{}', '{outro}']) await expect(como(ADM, `update acessos set paineis='${p}' where email='chefe@x.com'`)).rejects.toThrow()
  expect(await como(A, `update acessos set paineis='{mapa}'`)).toHaveLength(0)
})
it('troca de motorista encerra os vínculos anteriores; acesso desativado perde tudo', async () => {
  await como(ADM, `select atribuir_caminhao('${CA}','${MB}')`)
  expect(await como(ADM, `select * from atribuicoes where fim is null`)).toHaveLength(1)
  await como(ADM, `update acessos set ativo=false where email='b@x.com'`)
  expect(await como(B, 'select * from viagens')).toHaveLength(0)
})
