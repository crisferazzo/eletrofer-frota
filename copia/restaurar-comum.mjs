import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { Falha } from './comum.mjs'

/** O repositório é público: chave e cópia aberta nunca ficam dentro dele. */
export function foraDoGit(arquivo) {
  for (let p = arquivo; ; p = dirname(p)) { if (existsSync(join(p, '.git'))) throw new Falha('escolha uma pasta fora do repositório, que é público.'); if (dirname(p) === p) return }
}
/** Usa a variável de ambiente ou pergunta sem mostrar o que foi digitado. */
export async function pedir(nome, pergunta) {
  if (process.env[nome]) return process.env[nome].trim()
  if (!process.stdin.isTTY) throw new Falha('falta ' + nome + '.')
  const r = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  return new Promise(ok => { r.question(pergunta + ' (não aparece na tela): ', x => { r.close(); console.log(); ok(x.trim()) }); r._writeToOutput = () => {} })
}
/** Linhas de uma tabela no texto do pg_restore (formato COPY). */
export function linhasCopy(texto) {
  const m = texto.match(/^COPY [^\n]*\(([^)]*)\) FROM stdin;\n([\s\S]*?)^\\\.$/m); if (!m) return []
  const colunas = m[1].split(', ').map(c => c.replaceAll('"', '')), de = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v' }
  return m[2].split('\n').filter(Boolean).map(l => Object.fromEntries(l.split('\t').map((v, i) => [colunas[i], v === '\\N' ? null : v.replace(/\\(.)/g, (_, c) => de[c] ?? c)])))
}
