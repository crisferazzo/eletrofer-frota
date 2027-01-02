// Base dos testes: um Postgres temporário neste computador, com dados fictícios, um R2 e um Supabase de mentira. Cada arquivo teste-*.mjs tem o seu.
// npm test (precisa do PostgreSQL 17 ou mais novo; em outra pasta, informe PG_BIN)
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before } from 'node:test'
import { fileURLToPath } from 'node:url'
import { generateX25519Identity, identityToRecipient } from 'age-encryption'
import { pg, texto } from './comum.mjs'

export const aqui = fileURLToPath(new URL('.', import.meta.url)), raiz = join(aqui, '..'), tmp = mkdtempSync(join(tmpdir(), 'copia-teste-')), dados = join(tmp, 'pg')
export const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, SENHA = 'senha:de/teste@1'
/** Muda durante o teste. mentir: resumo errado que o R2 de mentira devolve. */
export const e = { porta: 0, api: '', publica: '', segredo: '', baixados: 0, mentir: null }, balde = new Map(), subidos = new Map()
export const dono = banco => ({ PGHOST: '127.0.0.1', PGPORT: String(e.porta), PGUSER: 'supabase_admin', PGDATABASE: banco, PGSSLMODE: 'disable' })
export const sql = async (banco, q, usuario = 'supabase_admin') => (await texto('psql', ['-XAtq', '-v', 'ON_ERROR_STOP=1', '-f', '-'], { conexao: { ...dono(banco), PGUSER: usuario }, entrada: q })).trim()
export const no = (arquivo, args, env) => new Promise(ok => { const p = spawn(process.execPath, [join(aqui, arquivo), ...args], { env: { ...process.env, GITHUB_ACTIONS: '', ...env } }); let s = ''; p.stdout.on('data', x => s += x); p.stderr.on('data', x => s += x); p.on('close', codigo => ok({ codigo, s })) })
const r2env = () => ({ R2_CONTA: 'conta', R2_CHAVE_ID: 'chave', R2_CHAVE_SECRETA: 'segredo-r2', R2_ENDERECO: e.api + '/r2' })
export const copiar = (o = {}) => no('copiar.mjs', [], { ...r2env(), COPIA_BANCO_URL: `postgresql://copia:${encodeURIComponent(SENHA)}@127.0.0.1:${e.porta}/origem`, COPIA_CHAVE_PUBLICA: e.publica, ...o })
export const restaurar = (args, o = {}) => no('restaurar.mjs', args, { ...r2env(), COPIA_CHAVE_ARQUIVO: join(tmp, 'chave.txt'), COPIA_PASTA: join(tmp, 'aberta'), DESTINO_BANCO_URL: `postgresql://postgres@127.0.0.1:${e.porta}/destino`, DESTINO_URL: e.api, DESTINO_CHAVE: 'chave-destino', ...o })
export const feita = () => sql('origem', 'select feita_em from privado.copia')
export const arquivos = { [`${id(11)}/nota ção.jpg`]: 'comprovante fictício', [`${id(11)}/selfie-1.jpg`]: 'selfie fictícia' }

const servidor = createServer(async (q, r) => {
  const partes = []; for await (const x of q) partes.push(x); const corpo = Buffer.concat(partes), u = new URL(q.url, 'http://x'), fim = (c, b = '', h = {}) => { r.writeHead(c, h); r.end(b) }
  if (u.pathname === '/functions/v1/copia') {
    if (q.headers['x-segredo'] !== e.segredo) return fim(401, '{}')
    const { nomes } = JSON.parse(corpo); return fim(200, JSON.stringify({ enderecos: nomes.map(n => n in arquivos ? `${e.api}/baixar/${encodeURIComponent(n)}` : null) }))
  }
  if (u.pathname.startsWith('/baixar/')) { e.baixados++; return fim(200, arquivos[decodeURIComponent(u.pathname.slice(8))]) }
  if (u.pathname.startsWith('/storage/v1/object/')) { if (q.headers.apikey !== 'chave-destino') return fim(403); subidos.set(decodeURIComponent(u.pathname.slice(19)), [corpo.toString(), q.headers['content-type']]); return fim(200, '{}') }
  const nome = decodeURIComponent(u.pathname.replace(/^\/r2\/eletrofer-copias\/?/, ''))
  if (!/^AWS4-HMAC-SHA256 Credential=chave\//.test(q.headers.authorization ?? '')) return fim(403)
  if (q.method === 'GET' && !nome) { // páginas de 2, para provar que a lista inteira é lida
    const t = [...balde].filter(([k]) => k.startsWith(u.searchParams.get('prefix'))).sort(([a], [b]) => a < b ? -1 : 1), i = Number(u.searchParams.get('continuation-token') ?? 0)
    return fim(200, `<R>${t.slice(i, i + 2).map(([k, v]) => `<Contents><Key>${k}</Key><LastModified>${v.em.toISOString()}</LastModified><Size>${v.tamanho ?? v.b.length}</Size></Contents>`).join('')}<IsTruncated>${i + 2 < t.length}</IsTruncated><NextContinuationToken>${i + 2}</NextContinuationToken></R>`)
  }
  if (q.method === 'GET') return balde.has(nome) ? fim(200, balde.get(nome).b) : fim(404)
  if (q.method === 'PUT') { balde.set(nome, { b: corpo, em: new Date() }); return fim(200, '', { etag: `"${e.mentir ?? createHash('md5').update(corpo).digest('hex')}"` }) }
  if (q.method === 'DELETE') { if (balde.get(nome)?.preso) return fim(409); balde.delete(nome); return fim(204) }
  fim(405)
})

before(async () => {
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok)); e.api = 'http://127.0.0.1:' + servidor.address().port
  e.porta = await new Promise(ok => { const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)) }) })
  await pg('initdb', ['-D', dados, '-U', 'supabase_admin', '-A', 'trust', '-E', 'UTF8', '--locale=C', '--no-sync'])
  writeFileSync(join(dados, 'pg_hba.conf'), 'host all copia 127.0.0.1/32 scram-sha-256\nhost all all 127.0.0.1/32 trust\n')
  writeFileSync(join(dados, 'postgresql.auto.conf'), `listen_addresses = '127.0.0.1'\nport = ${e.porta}\nfsync = off\nunix_socket_directories = ''\n`)
  await new Promise((ok, nao) => { const p = spawn(process.env.PG_BIN ? join(process.env.PG_BIN, 'pg_ctl') : existsSync('C:/Program Files/PostgreSQL/18/bin/pg_ctl.exe') ? 'C:/Program Files/PostgreSQL/18/bin/pg_ctl.exe' : '/usr/lib/postgresql/18/bin/pg_ctl', ['-D', dados, '-w', '-l', join(tmp, 'log'), 'start'], { stdio: 'ignore' }); p.on('error', nao); p.on('close', c => c ? nao(new Error('pg_ctl ' + c)) : ok()) })
  const privada = await generateX25519Identity(); e.publica = await identityToRecipient(privada); writeFileSync(join(tmp, 'chave.txt'), '# teste\n' + privada + '\n')
  const base = readFileSync(join(aqui, 'base-local.sql'))
  await sql('postgres', 'create database origem; create database destino'); await sql('origem', base); await sql('destino', base)
  await sql('origem', readFileSync(join(raiz, 'supabase/instalar.sql')), 'postgres')
  await sql('origem', `update public.avisos_config set url = '${e.api}/functions/v1/avisos'; alter role copia password '${SENHA}';
    insert into auth.users (id, email, email_confirmed_at) values ('${id(1)}', 'chefe@exemplo.com', now()); insert into auth.identities (user_id, provider, provider_id) values ('${id(1)}', 'google', 'g1'); insert into auth.sessions (user_id, token) values ('${id(1)}', 'SESSAO-SECRETA');
    insert into motoristas (id, nome, telefone) values ('${id(11)}', E'Motorista Fictício\\tcom "aspas"', '41999990000');
    insert into acessos (email, papel, user_id) values ('chefe@exemplo.com', 'admin', '${id(1)}');
    insert into caminhoes (id, placa, modelo, consumo_kml, km_atual) values ('${id(21)}', 'ABC1D23', 'X', 2.5, 1000); insert into clientes (id, nome) values ('${id(31)}', 'Cliente Fictício');
    insert into viagens (id, caminhao_id, motorista_id, origem, destino, data_saida, km_previsto) values ('${id(41)}', '${id(21)}', '${id(11)}', 'Curitiba, PR', 'Santos, SP', current_date, 400);
    insert into lancamentos (caminhao_id, motorista_id, tipo, valor, forma) values ('${id(21)}', '${id(11)}', 'outros', 50, 'pix');
    update caminhoes set km_atual = 1500 where id = '${id(21)}';`, 'postgres')
  let n = 50; for (const a of Object.keys(arquivos)) await sql('origem', `insert into storage.objects (id, bucket_id, name, version, metadata) values ('${id(++n)}', 'comprovantes', '${a}', 'v1', '{"mimetype": "image/jpeg", "eTag": "\\"x\\""}')`)
  e.segredo = await sql('origem', 'select segredo from privado.copia')
}, { timeout: 90000 })
after(async () => { servidor.closeAllConnections(); servidor.close(); await pg('pg_ctl', ['-D', dados, '-m', 'immediate', '-w', 'stop']).catch(() => {}); rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }) })

