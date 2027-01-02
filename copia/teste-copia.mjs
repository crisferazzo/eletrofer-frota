import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SENHA, arquivos, balde, copiar, dono, e, feita, id, sql } from './base-teste.mjs'
import { texto } from './comum.mjs'

test('o usuário da cópia lê tudo e não muda nada', async () => {
  const proibido = ['update public.caminhoes set km_atual = 1', 'delete from public.viagens', 'delete from storage.objects', "insert into auth.users (id) values (gen_random_uuid())", 'update privado.copia set feita_em = now()', 'create table public.x ()', 'select privado.vigiar_copia()', "select public.copia_confere('x')", 'select public.avisos_pegar()']
  const tenta = proibido.map(q => `do $t$ begin execute $q$${q}$q$; raise notice 'x'; perform set_config('teste.passou', current_setting('teste.passou') || $q$${q};$q$, false); exception when insufficient_privilege then null; end $t$;`).join('\n')
  assert.equal((await texto('psql', ['-XAtq', '-v', 'ON_ERROR_STOP=1', '-f', '-'], { conexao: { ...dono('origem'), PGUSER: 'copia', PGPASSWORD: SENHA }, entrada: `set teste.passou = ''; ${tenta} select count(*) || '|' || current_setting('teste.passou') from public.viagens;` })).trim(), '1|')
})
test('copia banco e arquivos, tudo criptografado e sem nada no registro', async () => {
  const { codigo, s } = await copiar({ GITHUB_ACTIONS: 'true', COPIA_DETALHE: '1' })
  assert.equal(codigo, 0, s); assert.equal(s, 'Banco: copiado.\nArquivos: em dia.\nCópia completa.\n'); assert.notEqual(await feita(), '')
  const nomes = [...balde.keys()].sort(); assert.equal(nomes.length, 4)
  assert.deepEqual(nomes.slice(0, 2), [`arquivos/${id(51)}-v1.age`, `arquivos/${id(52)}-v1.age`]); assert.match(nomes[2], /^diarias\/\d{4}-\d\d-\d\dT\d\dh\d\d\.dump\.age$/); assert.match(nomes[3], /^mensais\/\d{4}-\d\d\.dump\.age$/)
  for (const { b } of balde.values()) { assert.match(b.toString('latin1'), /^age-encryption\.org\/v1\n/); assert.ok(!/fict|PGDMP/.test(b.toString('latin1'))) }
})
test('no dia seguinte baixa só o que é novo', async () => {
  const antes = e.baixados; arquivos['nova.jpg'] = 'nova'; await sql('origem', `insert into storage.objects (id, bucket_id, name, version) values ('${id(53)}', 'comprovantes', 'nova.jpg', 'v1')`)
  assert.equal((await copiar()).codigo, 0); assert.equal(e.baixados - antes, 1); assert.equal([...balde.keys()].filter(k => k.startsWith('mensais/')).length, 1)
})
test('arquivo apagado no app sai da cópia só depois de 365 dias e do fim da trava', async () => {
  const a = `arquivos/${id(53)}-v1.age`, m = a.replace('arquivos', 'apagados')
  await sql('origem', `delete from storage.objects where id = '${id(53)}'`); delete arquivos['nova.jpg']
  await copiar(); assert.ok(balde.has(a) && balde.has(m))
  balde.get(m).em = new Date(Date.now() - 366 * 864e5); balde.get(a).preso = true; assert.equal((await copiar()).codigo, 0); assert.ok(balde.has(a) && balde.has(m))
  balde.get(a).preso = false; await copiar(); assert.ok(!balde.has(a) && !balde.has(m))
})
