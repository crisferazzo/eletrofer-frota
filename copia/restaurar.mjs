// Traz uma cópia de volta. Roteiro completo no README, em "Cópia de segurança".
//   npm run restaurar -- listar
//   npm run restaurar -- baixar [nome da cópia]
//   npm run restaurar -- banco <arquivo.dump>
//   npm run restaurar -- arquivos <arquivo.dump> [pasta]     sem pasta: envia para o Storage do projeto novo
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { abrir, conexaoDe, emParalelo, Falha, nomeNoR2, pg, r2DoAmbiente, rodar, tentar, texto } from './comum.mjs'
import { foraDoGit, linhasCopy, pedir } from './restaurar-comum.mjs'

const r2 = async () => r2DoAmbiente({ ...process.env, R2_CONTA: await pedir('R2_CONTA', 'ID da conta do Cloudflare'), R2_CHAVE_ID: await pedir('R2_CHAVE_ID', 'Access Key ID do R2'), R2_CHAVE_SECRETA: await pedir('R2_CHAVE_SECRETA', 'Secret Access Key do R2') })
const privada = async () => {
  const onde = process.env.COPIA_CHAVE_ARQUIVO || join(homedir(), 'chave-copia-eletrofer.txt')
  let t; try { t = readFileSync(onde, 'utf8') } catch { throw new Falha('não encontrei a chave em ' + onde + '. Se ela está em outro lugar, informe em COPIA_CHAVE_ARQUIVO.') }
  const k = t.match(/^AGE-SECRET-KEY-\S+/m)?.[0]; if (!k) throw new Falha('o arquivo da chave não tem uma linha que começa com AGE-SECRET-KEY-.'); return k
}
const aberto = async (dados, chave) => { try { return await abrir(dados, chave) } catch { throw new Falha('a chave não abre esta cópia, ou o arquivo está danificado.') } }
const lerDump = a => { if (!a) throw new Falha('informe o arquivo .dump baixado.'); return resolve(a) }

const comandos = {
  async listar() { for (const x of await copias(await r2())) console.log(x.nome.replace(/\.dump\.age$/, ''), ' ', (x.bytes / 1e6).toFixed(1), 'MB') },

  async baixar(nome) {
    const b = await r2(), chave = await privada(), lista = await copias(b)
    const x = nome ? lista.find(c => c.nome === nome.replace(/\.dump\.age$/, '') + '.dump.age') : lista.filter(c => c.nome.startsWith('diarias/')).at(-1)
    if (!x) throw new Falha('não encontrei essa cópia. Veja os nomes com "listar".')
    const para = resolve(process.env.COPIA_PASTA || join(homedir(), 'copia-eletrofer'), x.nome.replace('/', '-').replace(/\.age$/, ''))
    foraDoGit(para); mkdirSync(dirname(para), { recursive: true })
    writeFileSync(para, await aberto(await b.pegar(x.nome), chave), { mode: 0o600 })
    console.log('Cópia aberta em: ' + para + '\nEla tem dados pessoais sem proteção. Apague quando terminar.')
  },

  async banco(arquivo) {
    const dump = lerDump(arquivo), conexao = conexaoDe(await pedir('DESTINO_BANCO_URL', 'Endereço do banco de DESTINO, com a senha'))
    const pasta = mkdtempSync(join(tmpdir(), 'copia-')), lista = join(pasta, 'lista')
    try {
      writeFileSync(lista, (await texto('pg_restore', ['--list', dump])).split('\n').filter(volta).sort((a, c) => vez(a) - vez(c)).join('\n'))
      const sql = await texto('pg_restore', ['--no-owner', '--use-list=' + lista, '--file=-', dump]), aqui = f => readFileSync(new URL(f, import.meta.url))
      // Tudo ou nada. Os gatilhos entram depois dos dados: ligados antes, a auditoria anotaria a própria restauração e quebraria os selos.
      await pg('psql', ['-Xq', '-v', 'ON_ERROR_STOP=1', '--single-transaction', '-f', '-'], { conexao, entrada: [aqui('antes.sql'), sql, '\nreset all;\n', aqui('depois.sql')] })
    } catch (e) { throw e instanceof Falha && /^psql/.test(e.message) ? new Falha('nada foi gravado: o destino recusou. Ele precisa ser um projeto novo e vazio. Para ver o motivo, repita com COPIA_DETALHE=1.') : e } finally { rmSync(pasta, { recursive: true, force: true }) }
    console.log('Banco restaurado. Falta: arquivos e os ajustes do roteiro.')
  },

  async arquivos(arquivo, pasta) {
    const objetos = await texto('pg_restore', ['--data-only', '--schema=storage', '--table=objects', '--file=-', lerDump(arquivo)])
    const lista = linhasCopy(objetos).filter(o => o.is_delete_marker !== 't' && !o.archived_at), b = await r2(), chave = await privada(), faltou = []
    const url = pasta ? null : (await pedir('DESTINO_URL', 'Endereço do projeto de DESTINO (https://....supabase.co)')).replace(/\/$/, ''), segredo = pasta ? null : await pedir('DESTINO_CHAVE', 'Chave secreta do projeto de DESTINO')
    if (pasta) foraDoGit(resolve(pasta))
    await emParalelo(lista, 6, async o => {
      const fechado = await b.pegar(nomeNoR2({ id: o.id, versao: o.version })); if (!fechado) return faltou.push(o.name)
      const dados = await aberto(fechado, chave)
      if (pasta) { const raiz = resolve(pasta), para = resolve(raiz, o.bucket_id, o.name); if (!para.startsWith(raiz + sep)) throw new Falha('nome de arquivo inválido na cópia.'); mkdirSync(dirname(para), { recursive: true }); return writeFileSync(para, dados, { mode: 0o600 }) }
      const tipo = JSON.parse(o.metadata ?? '{}')?.mimetype ?? 'application/octet-stream'
      await tentar(async () => {
        const r = await fetch(`${url}/storage/v1/object/${encodeURIComponent(o.bucket_id)}/${o.name.split('/').map(encodeURIComponent).join('/')}`, { method: 'POST', headers: { apikey: segredo, Authorization: 'Bearer ' + segredo, 'Content-Type': tipo, 'x-upsert': 'true' }, body: dados })
        await r.body?.cancel(); if (!r.ok) throw r.status >= 500 ? new Error('Storage ' + r.status) : new Falha(`o Storage do destino respondeu ${r.status}.`)
      })
    })
    console.log(`Arquivos trazidos: ${lista.length - faltou.length} de ${lista.length}.`)
    if (faltou.length) throw new Falha('não estão na cópia: ' + faltou.map(x => basename(x)).join(', '))
  },
}
const copias = async b => (await b.listar()).filter(x => /^(diarias|mensais)\/.*\.dump\.age$/.test(x.nome)).sort((a, c) => a.nome < c.nome ? -1 : 1)

/** Do índice da cópia, o que volta: os esquemas do app inteiros e, do Supabase, as contas, os baldes e as regras dos arquivos. O registro de cada arquivo nasce no envio. */
export function volta(linha) {
  const m = linha.match(/^\d+; \d+ \d+ (.+)$/); if (!m) return false
  const x = m[1]
  if (/^(TABLE DATA (auth (users|identities)|storage buckets)|POLICY storage) /.test(x)) return true
  if (/^(SCHEMA - (privado|auditoria)|(ACL|COMMENT) - SCHEMA (privado|auditoria)) /.test(x)) return true
  if (/^DEFAULT ACL public .* supabase_admin$/.test(x)) return false // é do próprio Supabase, que já o tem no projeto novo
  return /^[A-Z][A-Z ]*? (public|privado|auditoria) /.test(x)
}

/** No destino, auth.identities já aponta para auth.users: as contas entram primeiro. O resto fica na ordem da cópia. */
const vez = l => / TABLE DATA auth users /.test(l) ? 0 : 1

const [comando, ...resto] = process.argv.slice(2)
rodar(async () => { if (!Object.hasOwn(comandos, comando ?? '')) throw new Falha('use: listar, baixar, banco ou arquivos. O roteiro está no README.'); await comandos[comando](...resto) })
