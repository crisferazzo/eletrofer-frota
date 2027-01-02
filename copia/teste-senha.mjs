import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { e, no, sql, tmp } from './base-teste.mjs'

test('senha: só a versão embaralhada sai do computador, e ela funciona', async () => {
  const arquivo = join(tmp, 'senha.txt'), senha = (...a) => no('senha.mjs', a, { COPIA_SENHA_ARQUIVO: arquivo })
  assert.equal((await senha('isto não é endereço')).codigo, 1); assert.ok(!existsSync(arquivo))
  const r = await senha(`postgresql://postgres:[YOUR-PASSWORD]@127.0.0.1:${e.porta}/origem`); assert.equal(r.codigo, 0, r.s)
  const url = readFileSync(arquivo, 'utf8').match(/^postgresql:\S+/m)[0], secreta = new URL(url).password
  assert.match(secreta, /^[A-Za-z0-9]{48}$/); assert.ok(!r.s.includes(secreta), 'a senha apareceu na tela')
  assert.equal((await senha('conferir')).codigo, 1) // ainda não foi ao banco
  await sql('origem', r.s.match(/^alter role copia password '.*';$/m)[0], 'postgres')
  const c = await senha('conferir'); assert.equal(c.codigo, 0, c.s); assert.ok(!c.s.includes(secreta))
  assert.equal((await senha(`postgresql://postgres:x@127.0.0.1:${e.porta}/origem`)).codigo, 1); assert.ok(readFileSync(arquivo, 'utf8').includes(secreta), 'trocou a senha guardada')
  // No Supabase o usuário leva o nome do projeto depois do ponto, e ele precisa continuar lá.
  const outro = join(tmp, 'senha2.txt'); assert.equal((await no('senha.mjs', ['postgresql://postgres.abcdef:[YOUR-PASSWORD]@aws-0-x.pooler.supabase.com:5432/postgres'], { COPIA_SENHA_ARQUIVO: outro })).codigo, 0)
  assert.match(readFileSync(outro, 'utf8'), /^postgresql:\/\/copia\.abcdef:[A-Za-z0-9]{48}@aws-0-x\.pooler\.supabase\.com:5432\/postgres$/m)
})
