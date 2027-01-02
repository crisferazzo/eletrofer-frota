import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SENHA, arquivos, balde, copiar, e, feita, id, sql } from './base-teste.mjs'

test('falhas: avisa, não conta como feita e não mostra segredo', async () => {
  assert.equal((await copiar()).codigo, 0)
  await sql('origem', "update privado.copia set feita_em = '2026-01-01'"); const velha = await feita()
  const falha = async (motivo, o) => { const { codigo, s } = await copiar(o); assert.equal(codigo, 1, s); assert.match(s, motivo); assert.ok(!s.includes(SENHA) && !s.includes('segredo-r2') && !s.includes('127.0.0.1') && !s.includes('.jpg'), s); assert.equal(await feita(), velha) }
  await Promise.all([falha(/falta cadastrar no GitHub: COPIA_CHAVE_PUBLICA/, { COPIA_CHAVE_PUBLICA: '' }),
    falha(/precisa ser a chave pública/, { COPIA_CHAVE_PUBLICA: 'AGE-SECRET-KEY-1ABC' }),
    falha(/terminou com erro/, { COPIA_BANCO_URL: `postgresql://copia:errada@127.0.0.1:${e.porta}/origem` }),
    falha(/o R2 recusou o acesso/, { R2_CHAVE_ID: 'outra' })])
  e.mentir = 'x'; await falha(/diferente do enviado/); e.mentir = null
  await sql('origem', `insert into storage.objects (id, bucket_id, name, version) values ('${id(54)}', 'comprovantes', 'sumiu.jpg', 'v1')`); await falha(/não puderam ser copiados/); await sql('origem', `delete from storage.objects where id = '${id(54)}'`)
  const s0 = e.segredo; e.segredo = 'outro'; arquivos['n2.jpg'] = 'n2'; await sql('origem', `insert into storage.objects (id, bucket_id, name, version) values ('${id(55)}', 'comprovantes', 'n2.jpg', 'v1')`); await falha(/função copia respondeu 401/); e.segredo = s0
  const k = [...balde.keys()].find(x => x.startsWith('arquivos/')); balde.get(k).tamanho = 9.5e9; await falha(/perto de 10 GB/); delete balde.get(k).tamanho
  assert.equal((await copiar()).codigo, 0); assert.notEqual(await feita(), velha)
})
test('app sem arquivos: copia todo dia, e só estranha se muitos sumirem de uma vez', async () => {
  await sql('origem', 'delete from storage.objects'); balde.clear()
  for (let i = 0; i < 2; i++) { const r = await copiar(); assert.equal(r.codigo, 0, r.s) } // na segunda, o R2 já tem a cópia do banco
  const poe = n => { for (let i = 0; i < n; i++) balde.set(`arquivos/x-${i}.age`, { b: Buffer.from('x'), em: new Date() }) }
  poe(3); assert.equal((await copiar()).codigo, 0); assert.ok(balde.has('apagados/x-2.age')) // apagou os poucos que tinha: normal
  poe(30); const r = await copiar(); assert.equal(r.codigo, 1); assert.match(r.s, /não tem nenhum arquivo/); assert.ok(!balde.has('apagados/x-29.age'))
})
