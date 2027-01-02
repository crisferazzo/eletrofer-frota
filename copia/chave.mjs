// Cria o par de chaves da cópia. A privada vai para um arquivo seu; só a pública aparece na tela.
import { existsSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { generateX25519Identity, identityToRecipient } from 'age-encryption'
import { Falha, rodar } from './comum.mjs'
import { foraDoGit } from './restaurar-comum.mjs'

rodar(async () => {
  const arquivo = resolve(process.argv[2] ?? join(homedir(), 'chave-copia-eletrofer.txt'))
  foraDoGit(arquivo)
  if (existsSync(arquivo)) throw new Falha('já existe uma chave em ' + arquivo + '. Trocar a chave não abre as cópias antigas: guarde a atual e escolha outro nome.')
  const privada = await generateX25519Identity(), publica = await identityToRecipient(privada)
  writeFileSync(arquivo, `# Chave que abre as cópias de segurança do Eletrofer Frota. Sem ela, as cópias não abrem.\n# Guarde em dois lugares seguros. Nunca envie por mensagem nem coloque no GitHub.\n# Chave pública: ${publica}\n${privada}\n`, { flag: 'wx', mode: 0o600 })
  console.log(`Chave privada guardada em: ${arquivo}\n\nCadastre no GitHub, como variável COPIA_CHAVE_PUBLICA:\n${publica}`)
})
