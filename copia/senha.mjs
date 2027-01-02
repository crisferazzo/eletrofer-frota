// Cria a senha do usuário copia. Ela vai para um arquivo seu; ao Supabase vai só a versão embaralhada (SCRAM), que não
// serve para entrar. É de propósito: o banco grava nos registros dele todo "alter role", com o que estiver escrito.
//   npm run senha -- "ENDEREÇO"   o endereço de Connect > Session pooler, do jeito que aparece
//   npm run senha -- conferir     entra no banco com a senha do arquivo
import { createHash, createHmac, pbkdf2Sync, randomBytes, randomInt } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { Falha, conexaoDe, consultar, rodar } from './comum.mjs'
import { foraDoGit } from './restaurar-comum.mjs'

const arquivo = resolve(process.env.COPIA_SENHA_ARQUIVO ?? join(homedir(), 'senha-copia-eletrofer.txt')), LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
const scram = senha => {
  const sal = randomBytes(16), base = pbkdf2Sync(senha, sal, 4096, 32, 'sha256'), hmac = t => createHmac('sha256', base).update(t).digest()
  return `SCRAM-SHA-256$4096:${sal.toString('base64')}$${createHash('sha256').update(hmac('Client Key')).digest('base64')}:${hmac('Server Key').toString('base64')}`
}

rodar(async () => {
  const pedido = process.argv[2]
  if (pedido === 'conferir') {
    if (!existsSync(arquivo)) throw new Falha('não achei ' + arquivo + '. Crie a senha primeiro.')
    const conexao = conexaoDe(readFileSync(arquivo, 'utf8').match(/^postgres\S+/m)?.[0] ?? '')
    const r = await consultar(conexao, "select current_user, has_table_privilege('public.viagens', 'select'), has_table_privilege('public.viagens', 'insert,update,delete')")
    if (r !== 'copia|t|f') throw new Falha('a senha entrou, mas o usuário não é o esperado (só leitura). Confira a migração 27.')
    return console.log('Tudo certo: o usuário copia entra, lê e não altera nada.')
  }
  const m = pedido?.match(/^postgres(?:ql)?:\/\/[^:@/.]+(\.[a-z0-9]+)?(?::.*)?@([^@/]+)\/(\w+)/)
  if (!m) throw new Falha('informe o endereço de Connect > Session pooler, entre aspas. Ele começa com postgresql://')
  foraDoGit(arquivo)
  if (existsSync(arquivo)) throw new Falha('já existe uma senha em ' + arquivo + '. Para criar outra, apague ou renomeie esse arquivo.')
  const senha = Array.from({ length: 48 }, () => LETRAS[randomInt(LETRAS.length)]).join('')
  writeFileSync(arquivo, `# Endereço do banco com a senha do usuário copia (só leitura). Cadastre no GitHub, como segredo COPIA_BANCO_URL.\n# Nunca envie por mensagem.\npostgresql://copia${m[1] ?? ''}:${senha}@${m[2]}/${m[3]}\n`, { flag: 'wx', mode: 0o600 })
  console.log(`Endereço com a senha guardado em: ${arquivo}\n\nRode no SQL Editor do Supabase (aqui a senha está embaralhada, pode colar):\n\nalter role copia password '${scram(senha)}';\n`)
})
