import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Decrypter, Encrypter } from 'age-encryption'
import { AwsClient } from 'aws4fetch'

/** Erro com texto que pode aparecer no registro do GitHub, que é público. Qualquer outro erro sai sem detalhe. */
export class Falha extends Error {}
/** COPIA_DETALHE=1 mostra o erro inteiro. Só no seu computador: o detalhe pode trazer nome de arquivo ou de pessoa. */
export const detalhe = () => process.env.COPIA_DETALHE === '1' && !process.env.GITHUB_ACTIONS
export function rodar(principal) {
  principal().catch(e => {
    console.error('FALHOU: ' + (e instanceof Falha ? e.message : 'erro inesperado (' + (e?.code ?? e?.name ?? 'sem código') + ').'))
    if (detalhe()) console.error(e)
    process.exitCode = 1
  })
}

export async function tentar(f, vezes = 3) {
  for (let i = 1; ; i++) try { return await f() } catch (e) { if (e instanceof Falha || i >= vezes) throw e; await new Promise(r => setTimeout(r, 1000 * i)) }
}
/** Uma tarefa por item, no máximo n ao mesmo tempo. */
export async function emParalelo(itens, n, f) {
  const fila = [...itens]
  await Promise.all(Array.from({ length: n }, async () => { while (fila.length) await f(fila.shift()) }))
}

// Criptografia: formato age (age-encryption.org). Quem tem só a chave pública fecha, mas não abre.
export async function fechar(dados, publica) { const c = new Encrypter(); c.addRecipient(publica); return c.encrypt(dados) }
export async function abrir(dados, privada) { const d = new Decrypter(); d.addIdentity(privada); return d.decrypt(dados) }

// Programas do Postgres ------------------------------------------------------------------------------------------
const programa = nome => {
  const pastas = [process.env.PG_BIN, ...[18, 17].flatMap(v => [`/usr/lib/postgresql/${v}/bin`, `C:/Program Files/PostgreSQL/${v}/bin`])].filter(Boolean)
  for (const p of pastas) for (const fim of ['', '.exe']) if (existsSync(join(p, nome + fim))) return join(p, nome + fim)
  return nome
}
/** Roda e devolve a saída. entrada: texto, bytes ou uma lista deles. O erro do programa não vai para a tela. */
export function pg(nome, args, { conexao = {}, entrada } = {}) {
  return new Promise((ok, nao) => {
    const p = spawn(programa(nome), args, { env: { ...process.env, PGCLIENTENCODING: 'UTF8', PGCONNECT_TIMEOUT: '20', ...conexao }, windowsHide: true })
    const saida = [], erro = []
    p.stdout.on('data', x => saida.push(x)); p.stderr.on('data', x => erro.push(x))
    p.on('error', () => nao(new Falha(`não encontrei o programa ${nome}. Instale o PostgreSQL 17 ou mais novo.`)))
    p.on('close', c => {
      if (c === 0) return ok(Buffer.concat(saida))
      if (detalhe()) console.error(Buffer.concat(erro).toString())
      nao(new Falha(`${nome} terminou com erro ${c}.`))
    })
    p.stdin.on('error', () => {}) // o programa parou antes de ler tudo: o motivo sai no close
    for (const e of [entrada ?? []].flat()) p.stdin.write(e)
    p.stdin.end()
  })
}
/** A senha vai por variável, nunca na linha de comando, que outros programas enxergam. Fora deste computador, só com certificado conferido. */
export function conexaoDe(url) {
  let u; try { u = new URL(url) } catch { throw new Falha('o endereço do banco não é válido. Ele começa com postgresql://') }
  if (!/^postgres(ql)?:$/.test(u.protocol)) throw new Falha('o endereço do banco não é válido. Ele começa com postgresql://')
  const aqui = ['localhost', '127.0.0.1'].includes(u.hostname)
  return { PGHOST: u.hostname, PGPORT: u.port || '5432', PGUSER: decodeURIComponent(u.username), PGPASSWORD: decodeURIComponent(u.password), PGDATABASE: u.pathname.slice(1) || 'postgres',
    PGSSLMODE: aqui ? 'disable' : 'verify-full', PGSSLROOTCERT: fileURLToPath(new URL('supabase-ca.pem', import.meta.url)) }
}
/** Texto de um programa do Postgres. No Windows ele troca cada quebra de linha por duas marcas, até dentro das funções do banco: aqui volta ao original. */
export const texto = async (...a) => (await pg(...a)).toString().replaceAll('\r\n', '\n')
export const consultar = async (conexao, sql) => (await texto('psql', ['-XAtq', '-v', 'ON_ERROR_STOP=1', '-f', '-'], { conexao, entrada: sql })).trim()

// R2 (mesma API do S3) --------------------------------------------------------------------------------------------
const limpo = t => t.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
export function abrirR2({ conta, id, segredo, balde, endereco = `https://${conta}.r2.cloudflarestorage.com` }) {
  const s3 = new AwsClient({ accessKeyId: id, secretAccessKey: segredo, service: 's3', region: 'auto', retries: 4 })
  const pedir = async (caminho, o = {}, aceita = []) => tentar(async () => {
    const r = await s3.fetch(`${endereco}/${balde}${caminho}`, { ...o, signal: AbortSignal.timeout(300_000) })
    if (r.ok || aceita.includes(r.status)) return r
    await r.body?.cancel()
    if (r.status === 401 || r.status === 403) throw new Falha(`o R2 recusou o acesso (${r.status}). Confira as chaves e o balde.`)
    throw (r.status >= 500 ? new Error('R2 ' + r.status) : new Falha(`o R2 respondeu ${r.status}.`))
  })
  return {
    async listar(prefixo = '') {
      const tudo = []; let mais = ''
      do {
        const x = await (await pedir(`?list-type=2&prefix=${encodeURIComponent(prefixo)}${mais && '&continuation-token=' + encodeURIComponent(mais)}`)).text()
        for (const [, c] of x.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) { const de = t => limpo(c.match(new RegExp(`<${t}>([^<]*)`))?.[1] ?? ''); tudo.push({ nome: de('Key'), bytes: Number(de('Size')), em: new Date(de('LastModified')) }) }
        mais = /<IsTruncated>true/.test(x) ? limpo(x.match(/<NextContinuationToken>([^<]*)/)?.[1] ?? '') : ''
      } while (mais)
      return tudo
    },
    /** Só dá por guardado quando o R2 devolve o mesmo resumo dos bytes enviados. */
    async guardar(nome, bytes) {
      const r = await pedir('/' + nome, { method: 'PUT', body: bytes })
      if (r.headers.get('etag')?.replaceAll('"', '') !== createHash('md5').update(bytes).digest('hex')) throw new Falha('o R2 recebeu um arquivo diferente do enviado.')
    },
    async pegar(nome) { const r = await pedir('/' + nome, {}, [404]); if (r.status === 404) { await r.body?.cancel(); return null } return new Uint8Array(await r.arrayBuffer()) },
    /** false: a trava do balde ainda não deixa apagar. */
    async apagar(nome) { const r = await pedir('/' + nome, { method: 'DELETE' }, [409, 404]); await r.body?.cancel(); return r.status !== 409 },
  }
}
export const r2DoAmbiente = x => abrirR2({ conta: x.R2_CONTA, id: x.R2_CHAVE_ID, segredo: x.R2_CHAVE_SECRETA, balde: x.R2_BALDE || 'eletrofer-copias', ...(x.R2_ENDERECO && { endereco: x.R2_ENDERECO }) })
export const nomeNoR2 = o => `arquivos/${o.id}-${String(o.versao ?? '0').replace(/[^\w.-]/g, '_')}.age`
