import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { generateX25519Identity } from 'age-encryption'
import { aqui, arquivos, copiar, dono, id, no, raiz, restaurar, sql, subidos, tmp } from './base-teste.mjs'
import { texto } from './comum.mjs'

test('a cópia volta inteira em um projeto novo: dados, permissões, gatilhos e auditoria', async () => {
  arquivos['n2.jpg'] = 'n2'; await sql('origem', `insert into storage.objects (id, bucket_id, name, version) values ('${id(55)}', 'comprovantes', 'n2.jpg', 'v1')`); assert.equal((await copiar()).codigo, 0)
  const b = await restaurar(['baixar']); assert.equal(b.codigo, 0, b.s)
  const dump = join(tmp, 'aberta', readdirSync(join(tmp, 'aberta'))[0]), r = await restaurar(['banco', dump], { COPIA_DETALHE: '1' }); assert.equal(r.codigo, 0, r.s)
  const tira = async (banco, ...a) => (await texto('pg_dump', ['--schema=public', '--schema=privado', '--schema=auditoria', ...a], { conexao: dono(banco) })).split('\n').filter(l => !/^\\(un)?restrict /.test(l)).join('\n')
  const [x, y] = (await Promise.all(['destino', 'origem'].map(b => tira(b, '--schema-only')))).map(t => t.split('\n').map(l => l.replace(/[()]/g, ''))), i = x.findIndex((l, i) => l !== y[i]) // mostra só o começo da diferença. Sem parênteses: ao recriar "(a e b) e c", o Postgres escreve "a e b e c"
  assert.deepEqual(x.slice(i < 0 ? x.length : i).slice(0, 8), y.slice(i < 0 ? x.length : i).slice(0, 8)) // inclui regras, permissões e gatilhos "always"
  const linhas = async b => (await tira(b, '--data-only', '--exclude-table-data=public.avisos_config', '--exclude-table-data=privado.copia')).split('\n').sort()
  assert.deepEqual(await linhas('destino'), await linhas('origem'))
  for (const q of ['select count(*), min(email) from auth.users', 'select count(*) from auth.identities', 'select string_agg(id, \',\' order by id) from storage.buckets', "select string_agg(policyname || cmd || coalesce(qual, '') || coalesce(with_check, ''), '|' order by policyname) from pg_policies where schemaname = 'storage'"]) assert.equal(await sql('destino', q), await sql('origem', q), q)
  assert.equal(await sql('destino', 'select count(*) from auth.sessions'), '0'); assert.equal(await sql('destino', 'select url is null from public.avisos_config'), 't')
  const selos = JSON.parse(await sql('destino', `begin; set local role authenticated; set local "app.uid" = '${id(1)}'; select public.auditoria_conferir(); commit`)); assert.ok(selos.total > 20); assert.equal(selos.quebra, null); assert.equal(selos.soltos, 0); assert.deepEqual(selos.desligadas, [])
  await sql('destino', `update public.caminhoes set km_atual = 1600 where id = '${id(21)}'`); assert.match(await sql('destino', "select operacao || tabela from auditoria.registro order by id desc limit 1"), /alteroucaminhoes/)
  const de = await restaurar(['banco', dump]); assert.equal(de.codigo, 1); assert.match(de.s, /nada foi gravado/)
})
test('os arquivos voltam para o Storage ou para uma pasta', async () => {
  const dump = join(tmp, 'aberta', readdirSync(join(tmp, 'aberta'))[0]), r = await restaurar(['arquivos', dump]); assert.equal(r.codigo, 0, r.s)
  for (const [n, c] of Object.entries(arquivos)) assert.deepEqual(subidos.get('comprovantes/' + n), [c, n === 'n2.jpg' ? 'application/octet-stream' : 'image/jpeg'])
  const p = join(tmp, 'pasta'), r2 = await restaurar(['arquivos', dump, p]); assert.equal(r2.codigo, 0, r2.s)
  for (const [n, c] of Object.entries(arquivos)) assert.equal(readFileSync(join(p, 'comprovantes', n), 'utf8'), c)
})
test('outra chave não abre, e nada é aberto dentro do repositório', async () => {
  writeFileSync(join(tmp, 'outra.txt'), await generateX25519Identity()); const r = await restaurar(['baixar'], { COPIA_CHAVE_ARQUIVO: join(tmp, 'outra.txt') }); assert.equal(r.codigo, 1); assert.match(r.s, /a chave não abre/)
  const d = await restaurar(['baixar'], { COPIA_PASTA: join(aqui, 'aberta') }); assert.equal(d.codigo, 1); assert.match(d.s, /fora do repositório/); assert.ok(!existsSync(join(aqui, 'aberta')))
  const c = await no('chave.mjs', [join(tmp, 'nova.txt')], {}); assert.equal(c.codigo, 0, c.s); assert.ok(!c.s.includes('AGE-SECRET')); assert.match(readFileSync(join(tmp, 'nova.txt'), 'utf8'), /^AGE-SECRET-KEY-1/m)
  assert.equal((await no('chave.mjs', [join(tmp, 'nova.txt')], {})).codigo, 1)
})
test('todo horário agendado nas migrações volta na restauração', () => {
  const horarios = t => [...t.matchAll(/cron\.schedule\(('[^']+', '[^']+', '[^']+')\)/g)].map(m => m[1]).sort(), dir = join(raiz, 'supabase/migrations')
  assert.deepEqual(horarios(readFileSync(join(aqui, 'depois.sql'), 'utf8')), horarios(readdirSync(dir).map(f => readFileSync(join(dir, f), 'utf8')).join('\n')))
})
