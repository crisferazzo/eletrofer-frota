// Cópia de segurança diária: banco e arquivos do Supabase, criptografados, para o R2. Roteiro no README.
// O registro do GitHub é público: nada de nome, quantidade, endereço ou dado na tela.
import { conexaoDe, consultar, emParalelo, fechar, Falha, nomeNoR2, pg, r2DoAmbiente, rodar, tentar } from './comum.mjs'

const NOSSOS = ['public', 'privado', 'auditoria']
/** Do que é do Supabase, só o que o app precisa para voltar. Sessões e códigos de acesso ficam de fora. */
const DO_SUPABASE = ['auth.users', 'auth.identities', 'storage.buckets', 'storage.objects']
const AVISA_EM = 9e9 // o R2 é grátis até 10 GB
const DIA = 864e5

rodar(async () => {
  const falta = ['COPIA_BANCO_URL', 'COPIA_CHAVE_PUBLICA', 'R2_CONTA', 'R2_CHAVE_ID', 'R2_CHAVE_SECRETA'].filter(n => !process.env[n])
  if (falta.length) throw new Falha('falta cadastrar no GitHub: ' + falta.join(', '))
  const publica = process.env.COPIA_CHAVE_PUBLICA.trim()
  if (!/^age1[a-z0-9]+$/.test(publica)) throw new Falha('COPIA_CHAVE_PUBLICA precisa ser a chave pública, que começa com age1.')
  const conexao = conexaoDe(process.env.COPIA_BANCO_URL), r2 = r2DoAmbiente(process.env)

  // Banco: uma foto só, com tudo do mesmo instante
  const alheias = JSON.parse(await consultar(conexao, `select coalesce(json_agg(format('%I.%I', schemaname, tablename)), '[]') from pg_tables where schemaname in ('auth', 'storage') and schemaname || '.' || tablename <> all (array['${DO_SUPABASE.join("','")}'])`))
  const banco = await pg('pg_dump', ['--format=custom', '--compress=9', ...[...NOSSOS, 'auth', 'storage'].map(e => '--schema=' + e), ...alheias.map(t => '--exclude-table-data=' + t)], { conexao })
  const indice = (await pg('pg_restore', ['--list'], { entrada: banco })).toString()
  for (const t of ['public viagens', 'public lancamentos', 'auditoria registro', 'auth users', 'storage objects']) if (!indice.includes(` TABLE DATA ${t} `)) throw new Falha('a cópia do banco saiu incompleta e não foi enviada.')
  const fechado = await fechar(banco, publica), agora = new Date().toISOString()
  await r2.guardar(`diarias/${agora.slice(0, 16).replace(':', 'h')}.dump.age`, fechado)
  const mes = `mensais/${agora.slice(0, 7)}.dump.age`
  if (!(await r2.listar(mes)).length) await r2.guardar(mes, fechado)
  console.log('Banco: copiado.')

  // Arquivos: só os que ainda não estão lá. Cada versão entra uma vez, com nome que não diz de quem é.
  const [{ url, chave, segredo }] = JSON.parse(await consultar(conexao, `select json_agg(x) from (select c.url, c.chave_publica_projeto chave, p.segredo from public.avisos_config c, privado.copia p) x`))
  const noApp = async () => JSON.parse(await consultar(conexao, `select coalesce(json_agg(json_build_object('id', id, 'versao', o ->> 'version', 'balde', bucket_id, 'nome', name)), '[]')
    from (select id, bucket_id, name, to_jsonb(x) o from storage.objects x) y where coalesce(o ->> 'is_delete_marker', 'false') = 'false' and o ->> 'archived_at' is null`))
  const guardados = await r2.listar(), la = new Set(guardados.map(x => x.nome))
  const copiar = async lista => {
    const lotes = []
    for (const b of new Set(lista.map(o => o.balde))) { const l = lista.filter(o => o.balde === b); while (l.length) lotes.push(l.splice(0, 50)) }
    for (const lote of lotes) {
      const r = await tentar(() => fetch(url.replace(/\/avisos$/, '/copia'), { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: chave, 'x-segredo': segredo }, body: JSON.stringify({ balde: lote[0].balde, nomes: lote.map(o => o.nome) }), signal: AbortSignal.timeout(60_000) }))
      if (!r.ok) throw new Falha(`a função copia respondeu ${r.status}.`)
      const { enderecos } = await r.json()
      await emParalelo(lote.map((o, i) => [o, enderecos[i]]), 6, async ([o, e]) => {
        if (!e) return // apagado agora há pouco; se não foi, a conferência abaixo acusa
        const a = await tentar(async () => { const x = await fetch(e, { signal: AbortSignal.timeout(120_000) }); if (x.status >= 500) throw new Error('Storage ' + x.status); return x.ok ? new Uint8Array(await x.arrayBuffer()) : null })
        if (a) { await r2.guardar(nomeNoR2(o), await fechar(a, publica)); la.add(nomeNoR2(o)) }
      })
    }
  }
  const faltam = l => l.filter(o => !la.has(nomeNoR2(o)))
  let app = await noApp()
  for (let i = 0; i < 2 && faltam(app).length; i++) { await copiar(faltam(app)); app = await noApp() } // a segunda volta pega o que mudou durante a primeira
  const atuais = new Set(app.map(nomeNoR2))
  // App vazio de repente, com muitos arquivos na cópia: parece defeito, e não alguém apagando. Poucos podem ter sido apagados mesmo.
  const semMarca = guardados.filter(g => g.nome.startsWith('arquivos/') && !la.has(g.nome.replace('arquivos/', 'apagados/'))).length
  if (!atuais.size && semMarca > 20) throw new Falha('o app não tem nenhum arquivo, mas a cópia tem. Nada foi mexido; confira o Supabase.')
  if (faltam(app).length) throw new Falha('um ou mais arquivos não puderam ser copiados.')

  // Apagado no app: fica mais 365 dias na cópia e sai. A marca guarda desde quando.
  const marcas = new Map(guardados.filter(g => g.nome.startsWith('apagados/')).map(g => [g.nome, g]))
  for (const x of guardados.filter(g => g.nome.startsWith('arquivos/'))) {
    const marca = marcas.get(x.nome.replace('arquivos/', 'apagados/'))
    if (atuais.has(x.nome)) { if (marca) await r2.apagar(marca.nome) }
    else if (!marca) await r2.guardar(x.nome.replace('arquivos/', 'apagados/'), new Uint8Array())
    else if (Date.now() - marca.em > 365 * DIA && await r2.apagar(x.nome)) await r2.apagar(marca.nome)
  }
  console.log('Arquivos: em dia.')

  if ((await r2.listar()).reduce((s, x) => s + x.bytes, 0) > AVISA_EM) throw new Falha('a cópia foi feita, mas o R2 está perto de 10 GB, o limite grátis. Veja "Cópia de segurança" no README.')
  await consultar(conexao, 'select privado.copia_feita()')
  console.log('Cópia completa.')
})
