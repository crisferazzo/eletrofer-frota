import { createClient } from '@supabase/supabase-js'
import type { Dados, Sessao, Pessoa } from '../dominio/tipos'
import { comDeposito } from '../dominio/deposito'
import { MIME } from '../dominio/nota'
import { RECUSOU, hoje, vazio, type Api } from './api'
import { acompanharVersao, assinar, estadoPush, pedirPermissao, prepararSemSinal, querAvisos, soltar } from './aparelho'
import { aplicar, guardar, listar, remover, type Acao, type Item } from './fila'

const url = import.meta.env.VITE_SUPABASE_URL, chave = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const configurado = Boolean(url && chave)
const sb = createClient(url || 'http://localhost', chave || 'x', {
  auth: { flowType: 'pkce' },
  // Sinal fraco: desiste em 15 s e deixa a fila cuidar. Fotos ganham mais tempo.
  global: { fetch: (u, o) => fetch(u, { ...o, signal: o?.signal ?? AbortSignal.timeout(String(u).includes('/storage/') ? 60000 : String(u).includes('/functions/') ? 45000 : 15000) }) },
})

const CACHE = 'frota:dados', QUEM = 'frota:sessao'
const ler = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') } catch { return null } }
const gravar = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* sem espaço: segue sem cache */ } }

type R = { error: { message: string; code?: string } | null; status?: number }
const traduz = (m: string) => /duplicate key.*placa/.test(m) ? 'Já existe um caminhão com essa placa.'
  : /duplicate key.*obra_maquinas/.test(m) ? 'A mesma máquina aparece duas vezes nesta obra.'
  : /duplicate key.*obra_dia_aberto/.test(m) ? 'Esta máquina já tem um dia aberto nesta obra.'
  : /duplicate key.*acessos/.test(m) ? 'Esse e-mail já está em uso por outro cadastro.'
  : /duplicate key.*deposito_nome/.test(m) ? 'Já existe um depósito com esse nome.'
  : /duplicate key.*multas_auto/.test(m) ? 'Já existe uma multa com esse número de auto.'
  : /duplicate key.*feriados/.test(m) ? 'Já existe um feriado nesta data.'
  : /duplicate key.*(prestador|servico|cliente)_nome/.test(m) ? 'Já existe um cadastro com esse nome.'
  : /row-level security/.test(m) ? 'Você não tem permissão para isso.'
  : /Token has expired or is invalid/.test(m) ? 'Código incorreto ou vencido. Peça um novo.'
  : /rate limit|security purposes/.test(m) ? 'Muitos pedidos seguidos. Espere um minuto e tente de novo.'
  : /not authorized/.test(m) ? 'O envio de e-mails ainda não foi liberado para esse endereço. Avise o administrador.' : m
const ok = async (p: PromiseLike<R>) => { const { error } = await p; if (error) throw new Error(traduz(error.message)) }

/** O Supabase devolve no máximo 1000 linhas por consulta: busca em páginas para nunca cortar custos em silêncio. */
async function tudo(tabela: string, ordem: string, desde?: [string, string]) {
  const linhas: any[] = []
  for (let i = 0; ; i += 1000) {
    let q = sb.from(tabela).select('*').order(ordem, { ascending: false })
    if (ordem === 'data' || ordem === 'data_saida') q = q.order('id')
    if (desde) q = q.gte(desde[0], desde[1])
    const { data, error } = await q.range(i, i + 999)
    if (error) throw new Error(traduz(error.message))
    linhas.push(...data)
    if (data.length < 1000) return linhas
  }
}

/** Tabela que ainda não existe no servidor (migração por aplicar): segue sem ela. Outra falha não é escondida. */
const seHouver = (p: Promise<any[]>) => p.catch(e => { if (/find the table|does not exist/i.test(e.message)) return []; throw e })
/** Apaga o gasto e, depois, os arquivos das notas dele: o banco só apaga o registro. */
async function comNotas(coluna: 'lancamento_id' | 'obra_gasto_id' | 'movimento_id' | 'multa_id', id: string, apaga: () => Promise<void>) {
  const { data } = await sb.from('notas_fiscais').select('arquivo').eq(coluna, id)
  await apaga()
  if (data?.length) await sb.storage.from('notas').remove(data.map(x => x.arquivo))
}

/** Sobe a foto. 'depois' | o caminho | nulo: foto recusada não pode impedir o registro de chegar. */
async function sobeFoto(caminho: string | null, foto: Blob | null) {
  if (!foto || !caminho) return caminho
  const { error } = await sb.storage.from('comprovantes').upload(caminho, foto, { contentType: 'image/jpeg' })
  if (!error || /exists|duplicate/i.test(error.message)) return caminho
  const c = Number((error as any).statusCode); return c >= 400 && c < 500 ? null : 'depois'
}
/** 'ok' | 'depois' (sem sinal ou servidor fora) | mensagem de recusa definitiva */
async function enviar(a: Acao): Promise<string> {
  if (!navigator.onLine) return 'depois'
  try {
    if (a.tipo === 'lancar') {
      const { pendente: _, deposito_id: _d, maquina_id: _m, ...l } = a.l
      l.comprovante = await sobeFoto(l.comprovante, a.foto); if (l.comprovante === 'depois') return 'depois'
      if (a.oficina) {
        const o = a.oficina, x = await sb.rpc('resolver_oficina', { p_prestador: o.prestador.id, p_prestador_nome: o.prestador.nome, p_servico: o.servico.id, p_servico_nome: o.servico.nome })
        if (x.error) return classifica(x)
        Object.assign(l, x.data[0]) // o servidor pode já ter esse nome com outro id
      }
      if (a.posto) {
        const p = a.posto, x = await sb.rpc('resolver_posto', { p_id: p.id, p_nome: p.nome, p_lat: p.lat, p_lon: p.lon })
        if (x.error) return classifica(x)
        l.posto_id = x.data
      }
      return classifica(await sb.from('lancamentos').insert(l))
    }
    if (a.tipo === 'comecar') {
      const f = await sobeFoto(a.h.foto_inicial, a.foto); if (f === 'depois') return f
      return classifica(await sb.rpc('comecar_dia', { p_id: a.h.id, p_item: a.h.obra_maquina_id, p_data: a.h.data, p_inicial: a.h.inicial, p_foto: f }))
    }
    if (a.tipo === 'encerrar') {
      const f = await sobeFoto(a.h.foto_final, a.foto); if (f === 'depois') return f
      return classifica(await sb.rpc('encerrar_dia', { p_id: a.h.id, p_final: a.h.final, p_parada: a.h.parada_horas, p_motivo: a.h.parada_motivo, p_obs: a.h.obs, p_foto: f }))
    }
    if (a.tipo === 'assinar') {
      const [x] = a.as, f = await sobeFoto(x.selfie, a.foto); if (f === 'depois') return f
      if (!f) return 'A selfie não foi aceita. Colha a assinatura de novo.'
      return classifica(await sb.rpc('assinar_dias', { p_dias: a.as.map(y => ({ id: y.dia_id, inicial: y.inicial, final: y.final })), p_traco: x.traco, p_selfie: f, p_em: x.assinado_em }))
    }
    if (a.tipo === 'abastecer') {
      const f = await sobeFoto(a.m.foto, a.foto); if (f === 'depois') return f
      return classifica(await sb.rpc('abastecer_deposito', { p: { ...a.m, foto: f } }))
    }
    if (a.tipo === 'gasto_obra') {
      const { pendente: _, deposito_id: _d, ...g } = a.g; g.comprovante = await sobeFoto(g.comprovante, a.foto); if (g.comprovante === 'depois') return 'depois'
      return classifica(await sb.from('obra_gastos').insert(g))
    }
    return classifica(await sb.rpc(a.tipo + '_viagem', { p_id: a.viagem, p_km: a.km, p_data: a.data }))
  } catch { return 'depois' }
}
function classifica({ error, status = 0 }: R): string {
  if (!error || error.code === '23505') return 'ok' // 23505: já tinha chegado
  if (!status || status === 401 || status === 408 || status === 429 || status >= 500) return 'depois'
  return traduz(error.message)
}
async function agir(a: Acao) {
  const antes = (await listar(a.user)).filter(i => !i.erro)
  const r = antes.length ? 'depois' : await enviar(a) // respeita a ordem de quem já está esperando
  if (r === 'ok') return
  if (r !== 'depois') throw new Error(r)
  await guardar({ ...a, criado: Date.now() } as Item)
  if (antes.length) void api.sincronizar()
  // No Android, avisa quando o sinal voltar, mesmo com o app fechado
  void navigator.serviceWorker?.getRegistration().then(x => (x as { sync?: { register(t: string): Promise<void> } } | undefined)?.sync?.register('enviar-fila')).catch(() => {})
}
/** Máquinas e obras. Cada perfil recebe só o que as regras do banco deixam. */
async function lerObras(d: Dados, papel: string) {
  const nada = Promise.resolve([] as any[]), mot = papel === 'motorista'
  const adm = papel === 'admin'
  const [m, mv, o, i, w, h, g, mc, md, as, ra, co, pp] = await Promise.all([tudo('maquinas', 'id'), mot ? nada : tudo('maquina_valores', 'maquina_id'), tudo('obras', 'numero'), tudo('obra_maquinas', 'id'), mot ? nada : tudo('obra_valores', 'obra_maquina_id'), tudo('obra_horas', 'data'), papel === 'atendimento' ? nada : tudo('obra_gastos', 'data'), adm ? tudo('maquina_custos', 'maquina_id') : nada, adm ? tudo('medicoes', 'id') : nada, tudo('obra_assinaturas', 'dia_id'), mot ? nada : tudo('rascunhos', 'id'), mot ? sb.rpc('clientes_das_minhas_obras') : null,
    // Sem a migração 23 a consulta falha: o app segue sem a lista
    mot ? null : sb.from('propostas').select('*').order('criada_em', { ascending: false }).limit(200)])
  const val = new Map(w.map(({ obra_maquina_id, ...x }) => [obra_maquina_id, x]))
  Object.assign(d, { maquinas: m, maquinaValores: mv, obras: o, obraItens: i.map(x => ({ ...x, valores: val.get(x.id) })), obraHoras: h, obraGastos: g, maquinaCustos: mc, medicoes: md, obraAssinaturas: as, rascunhos: ra, ...(pp && { propostas: (pp.data ?? []).map((p: any) => ({ ...p, frete: Number(p.frete) })) }), ...(co && { clientes: (co.data ?? []).map((c: object) => ({ ...c, prazo_dias: null, ativo: true })) }) })
}
const eu = () => ler<Sessao>(QUEM)!.userId
/** O atendimento não recebe custos, gastos, recebimentos nem acertos. Nada fica guardado no aparelho. */
async function carregarAtendimento(d: Dados, desde: string): Promise<Dados> {
  const [dc, pr, se, po, of, tr, ga, ac, de, mo, m, c, a, v, cl, ro, fr, dz, av] = await Promise.all([tudo('documentos', 'caminhao_id'), tudo('prestadores', 'id'), tudo('servicos', 'id'), sb.rpc('postos_da_frota'), sb.rpc('historico_oficina'), sb.rpc('trocas_de_oleo'), sb.rpc('atendimento_gastos'), sb.rpc('acessos_dos_motoristas'), tudo('depositos', 'id'), tudo('deposito_movimentos', 'em'),
    tudo('motoristas', 'id'), tudo('caminhoes', 'id'), tudo('atribuicoes', 'id'), tudo('viagens', 'data_saida', ['data_saida', desde]), tudo('clientes', 'id'),
    sb.from('viagem_rotas').select('viagem_id,nome,km,minutos,tem_pedagio,linha,postos,viagens!inner(status)').in('viagens.status', ['planejada', 'em_andamento']), sb.rpc('atendimento_fretes'), sb.rpc('preco_diesel'), sb.rpc('meus_avisos')])
  if (fr.error) throw new Error(traduz(fr.error.message))
  await lerObras(d, 'atendimento')
  Object.assign(d, { documentos: dc, prestadores: pr, servicos: se, postos: po.data ?? [], oficina: of.data ?? [], trocas: tr.data ?? [], gastosDe: ga.data ?? [], acessos: ac.data ?? [], depositos: de, movimentos: mo, motoristas: m, caminhoes: c, atribuicoes: a, viagens: v, clientes: cl, fretes: fr.data, rotas: (ro.data ?? []).map(({ viagens: _, ...r }) => r) })
  if (dz.data) d.parametros.preco_diesel = Number(dz.data)
  if (av.data) Object.assign(d, { avisos: av.data.avisos, avisosOff: av.data.off ?? [], chavePush: av.data.chave, guiaVisto: av.data.guia !== false })
  return d
}
let enviando: Promise<number> | null = null

export const api: Api = {
  demo: false,
  async sessao() {
    const { data } = await sb.auth.getSession()
    if (!data.session) return navigator.onLine ? null : ler<Sessao>(QUEM)
    const { data: a, error } = await sb.rpc('meu_acesso')
    const antiga = ler<Sessao>(QUEM)
    if (error) { if (antiga?.userId === data.session.user.id) return antiga; throw new Error('Não foi possível conferir seu acesso. Verifique a internet.') }
    if (!a?.length) { localStorage.removeItem(CACHE); localStorage.removeItem(QUEM); return 'sem_acesso' }
    const g = data.session.user.user_metadata ?? {}, foto = String(g.avatar_url ?? g.picture ?? '')
    const s: Sessao = { papel: a[0].papel, motorista_id: a[0].motorista_id, email: data.session.user.email!, userId: data.session.user.id, nome: g.full_name ?? g.name, foto: foto.startsWith('https://') ? foto : undefined }
    if (antiga && (antiga.userId !== s.userId || antiga.papel !== s.papel)) localStorage.removeItem(CACHE)
    gravar(QUEM, s)
    return s
  },
  aoMudarSessao(f) {
    const { data } = sb.auth.onAuthStateChange(e => { if (e === 'SIGNED_IN' || e === 'SIGNED_OUT') setTimeout(f) })
    return () => data.subscription.unsubscribe()
  },
  async entrarGoogle() {
    // Provedor desligado levaria a uma página de erro em inglês, fora do app. Na dúvida (sem resposta), segue.
    const c = await fetch(url + '/auth/v1/settings', { headers: { apikey: chave }, signal: AbortSignal.timeout(6000) }).then(x => x.json()).catch(() => null)
    if (c?.external?.google === false) throw new Error('O acesso com Google ainda não foi ligado. Use "Entrar com e-mail".')
    await ok(sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } }))
  },
  enviarCodigo: email => ok(sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } })),
  validarCodigo: (email, token) => ok(sb.auth.verifyOtp({ email, token, type: 'email' })),
  async sair() {
    // Antes de sair, este aparelho deixa de receber os avisos desta pessoa. Sem sinal, não segura a saída.
    await Promise.race([api.desligarAvisos().catch(() => {}), new Promise(r => setTimeout(r, 3000))])
    localStorage.removeItem(CACHE); localStorage.removeItem(QUEM); await sb.auth.signOut({ scope: 'local' })
  },

  async carregar(s) {
    const fila = await listar(s.userId).catch(() => [])
    try {
      if (!navigator.onLine) throw new Error('Sem internet e sem dados guardados neste aparelho.')
      const d: Dados = vazio()
      const desde = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10)
      const adm = s.papel === 'admin'
      if (s.papel === 'atendimento') return await carregarAtendimento(d, desde)
      const [mo, de, m, c, a, v, l, pr, se, ad, of, av, ro, po] = await Promise.all([tudo('deposito_movimentos', 'em'), adm ? tudo('depositos', 'id') : sb.rpc('meus_depositos').then(x => x.data ?? []), tudo('motoristas', 'id'), tudo('caminhoes', 'id'), tudo('atribuicoes', 'id'), tudo('viagens', 'data_saida', ['data_saida', desde]), tudo('lancamentos', 'data', ['data', desde]), tudo('prestadores', 'id'), tudo('servicos', 'id'), tudo('adiantamentos', 'id'), sb.rpc('historico_oficina'), sb.rpc('meus_avisos'), sb.from('viagem_rotas').select('viagem_id,nome,km,minutos,tem_pedagio,linha,postos,viagens!inner(status)').in('viagens.status', ['planejada', 'em_andamento']), sb.rpc('postos_da_frota')])
      if (of.error) throw new Error(traduz(of.error.message))
      Object.assign(d, { movimentos: mo, depositos: de, motoristas: m, caminhoes: c, atribuicoes: a, viagens: v, lancamentos: l, prestadores: pr, servicos: se, adiantamentos: ad, oficina: of.data })
      if (av.data) Object.assign(d, { avisos: av.data.avisos, avisosOff: av.data.off ?? [], chavePush: av.data.chave, guiaVisto: av.data.guia !== false }) // sem os avisos, o resto do app funciona igual
      d.postos = po.data ?? []
      d.rotas = (ro.data ?? []).map(({ viagens: _, ...r }) => r) // sem o mapa, o resto do app funciona igual
      const obras = lerObras(d, s.papel); obras.catch(() => { /* tratado no await abaixo */ })
      if (adm) {
        const [mu, velhas, nf, fe, co, tr, cl, dc, at, mc, cc, fi, f, ac, p] = await Promise.all([seHouver(tudo('multas', 'id')), sb.from('lancamentos').select('*').lt('data', desde).not('vencimento', 'is', null).is('pago_em', null), seHouver(tudo('notas_fiscais', 'id')), seHouver(tudo('feriados', 'data')), tudo('deposito_compras', 'movimento_id'), sb.rpc('trocas_de_oleo'), tudo('clientes', 'id'), tudo('documentos', 'caminhao_id'), tudo('acertos', 'viagem_id'), tudo('motorista_custos', 'motorista_id'), tudo('caminhao_custos', 'caminhao_id'), tudo('financiamentos', 'caminhao_id'), tudo('viagem_fretes', 'id'), tudo('acessos', 'email'), tudo('parametros', 'id')])
        if (velhas.error) throw new Error(traduz(velhas.error.message))
        d.lancamentos.push(...velhas.data) // conta em aberto aparece por mais antiga que seja: a cobrança da multa pode chegar um ano depois
        Object.assign(d, { multas: mu, notas: nf, feriados: fe, compras: co, trocas: tr.data ?? [], clientes: cl, documentos: dc, acertos: at, motoristaCustos: mc, caminhaoCustos: cc, financiamentos: fi, fretes: f.sort((x, y) => x.ordem - y.ordem), acessos: ac, parametros: p[0] })
      } else {
        const [{ data }, cg, ma] = await Promise.all([sb.rpc('preco_diesel'), sb.rpc('minhas_cargas'), sb.rpc('meus_acertos')])
        if (cg.error) throw new Error(traduz(cg.error.message))
        d.acertos = ma.data ?? []
        if (data) d.parametros.preco_diesel = Number(data)
        d.cargas = cg.data
      }
      await obras
      if (!adm) gravar(CACHE, d) // dados sigilosos do administrador não ficam no aparelho
      return comDeposito(aplicar(d, fila), !adm)
    } catch (e) {
      const c = ler<Dados>(CACHE)
      if (c) return comDeposito(aplicar({ ...vazio(), ...c }, fila), true) // cópia de uma versão anterior pode não ter as listas novas
      throw e
    }
  },
  async equipe() { const { data } = await sb.rpc('equipe'); return (data ?? []).map((p: Pessoa) => ({ ...p, foto: p.foto?.startsWith('https://lh3.googleusercontent.com/') ? p.foto : null })) },
  async salvarMotorista(m, c, email, entra) {
    await ok(sb.from('motoristas').upsert(m))
    if (!c) return ok(sb.rpc('acesso_do_motorista', { p_motorista: m.id, p_email: email, p_ativo: entra }))
    await ok(sb.from('motorista_custos').upsert(c))
    const { data: atual } = await sb.from('acessos').select('email').eq('motorista_id', m.id).maybeSingle()
    if (!email) { if (atual) await ok(sb.from('acessos').delete().eq('motorista_id', m.id)) }
    else if (!atual) await ok(sb.from('acessos').insert({ email, papel: 'motorista', motorista_id: m.id, ativo: entra }))
    else await ok(sb.from('acessos').update(atual.email === email ? { ativo: entra } : { email, ativo: entra, user_id: null }).eq('motorista_id', m.id))
  },
  async salvarMaquina(m, valor_hora, reserva_hora) { await ok(sb.from('maquinas').upsert(m)); await ok(sb.from('maquina_valores').upsert({ maquina_id: m.id, valor_hora })); if (reserva_hora != null) await ok(sb.from('maquina_custos').upsert({ maquina_id: m.id, reserva_hora })) },
  salvarObra: ({ numero: _, ...o }, itens) => ok(sb.rpc('salvar_obra', { p_obra: o, p_itens: itens })),
  salvarDia: ({ pendente: _, medicao_id: _m, ...h }) => ok(sb.from('obra_horas').upsert(h)),
  excluirDia: id => ok(sb.from('obra_horas').delete().eq('id', id)),
  comecarDia: (h, foto) => agir({ tipo: 'comecar', id: 'h' + h.id, user: eu(), h, foto }),
  encerrarDia: (h, foto) => agir({ tipo: 'encerrar', id: 'f' + h.id, user: eu(), h, foto }),
  assinarDias: (as, foto) => agir({ tipo: 'assinar', id: 'a' + as[0].selfie, user: eu(), as, foto }),
  completarCliente: (id, documento, telefone) => ok(sb.rpc('completar_cliente', { p_id: id, p_documento: documento, p_telefone: telefone })),
  lancarObra: (g, foto) => agir({ tipo: 'gasto_obra', id: g.id, user: eu(), g, foto }),
  async excluirGastoObra(id) {
    if ((await listar(eu())).some(i => i.id === id)) return void await remover(id)
    await comNotas('obra_gasto_id', id, async () => {
      const { data, error } = await sb.from('obra_gastos').delete().eq('id', id).select('id')
      if (error) throw new Error(traduz(error.message))
      if (!data.length) throw new Error('Só dá para apagar nas primeiras 24 horas. Fale com o administrador.')
    })
  },
  salvarGastoObra: ({ pendente: _, deposito_id: _d, ...g }) => ok(sb.from('obra_gastos').upsert(g)),
  async anexarNota({ criado_em: _, ...n }, arquivo) {
    if (!navigator.onLine) throw new Error('Para anexar a nota, é preciso ter internet.')
    await ok(sb.storage.from('notas').upload(n.arquivo, arquivo, { contentType: MIME[n.tipo][1] }))
    try { await ok(sb.from('notas_fiscais').insert(n)) } catch (e) { await sb.storage.from('notas').remove([n.arquivo]).catch(() => {}); throw e }
  },
  async excluirNota(n) { await ok(sb.from('notas_fiscais').delete().eq('id', n.id)); await sb.storage.from('notas').remove([n.arquivo]).catch(() => {}) },
  async linkNota(n) { return (await sb.storage.from('notas').createSignedUrl(n.arquivo, 300, n.tipo === 'xml' ? { download: n.nome } : undefined)).data?.signedUrl ?? null },
  salvarMulta: ({ criado_em: _, lancamento_id: _l, ...m }) => ok(sb.from('multas').upsert(m)), // a conta só muda pela cobrança: esta tela pode estar com dados antigos
  excluirMulta: id => comNotas('multa_id', id, () => ok(sb.from('multas').delete().eq('id', id).is('lancamento_id', null))),
  cobrarMulta: (p_id, l) => ok(sb.rpc('cobrar_multa', { p_id, p_lancamento: l.id, p_valor: l.valor, p_vencimento: l.vencimento, p_forma: l.forma, p_dados: l.dados_pagamento ?? null })),
  salvarFeriado: f => ok(sb.from('feriados').upsert(f)),
  excluirFeriado: id => ok(sb.from('feriados').delete().eq('id', id)),
  async salvarCaminhao(c, k, f, docs) {
    await ok(sb.from('caminhoes').upsert(c))
    if (k) await ok(sb.from('caminhao_custos').upsert(k))
    if (k) await ok(f ? sb.from('financiamentos').upsert(f) : sb.from('financiamentos').delete().eq('caminhao_id', c.id))
    if (docs.length) await ok(sb.from('documentos').upsert(docs))
    const sobra = sb.from('documentos').delete().eq('caminhao_id', c.id)
    await ok(docs.length ? sobra.not('tipo', 'in', `(${docs.map(x => x.tipo).join(',')})`) : sobra)
  },
  atribuir: (c, m) => ok(sb.rpc('atribuir_caminhao', { p_caminhao: c, p_motorista: m })),
  async salvarViagem({ numero: _, ...v }, fretes, rota) {
    if (ler<Sessao>(QUEM)?.papel === 'atendimento') { // viagem e fretes em uma função só, que confere o que este perfil pode mudar
      await ok(sb.rpc('atendimento_salvar_viagem', { p_viagem: v, p_fretes: fretes }))
      if (rota) await api.escolherRota(rota)
      return
    }
    await ok(sb.from('viagens').upsert(v))
    // recebido fica de fora: esta tela pode ter sido aberta antes de alguém registrar o pagamento
    if (fretes.length) await ok(sb.from('viagem_fretes').upsert(fretes.map(({ comissao_pct = null, recebido: _r, recebido_em: _e, ...f }) => ({ ...f, comissao_pct }))))
    const sobra = sb.from('viagem_fretes').delete().eq('viagem_id', v.id)
    await ok(fretes.length ? sobra.not('id', 'in', `(${fretes.map(f => f.id).join(',')})`) : sobra)
    if (rota) await api.escolherRota(rota) // por último: mudar o trajeto apaga a rota antiga
  },
  mostrarFrete: (id, visivel_motorista) => ok(sb.from('viagem_fretes').update({ visivel_motorista }).eq('id', id)),
  salvarOleo: (tipo, id, oleo) => ok(sb.from(tipo === 'caminhao' ? 'caminhoes' : 'maquinas').update({ oleo }).eq('id', id)),
  salvarDeposito: x => ok(sb.from('depositos').upsert(x)),
  abastecerDeposito: (m, foto) => agir({ tipo: 'abastecer', id: m.id, user: eu(), m, foto }),
  async receberDiesel(m, compra) { await ok(sb.rpc('receber_diesel', { p: m })); if (compra) await ok(sb.from('deposito_compras').upsert(compra)) },
  salvarMovimento: ({ pendente: _, criado_em: _c, criado_por: _p, ...m }) => ok(sb.from('deposito_movimentos').upsert(m)),
  excluirMovimento: id => comNotas('movimento_id', id, () => ok(sb.from('deposito_movimentos').delete().eq('id', id))),
  salvarCompra: c => ok(sb.from('deposito_compras').upsert(c)),
  async auditoria(f) { const { data, error } = await sb.rpc('auditoria_ler', { p_antes: f.antes, p_quem: f.quem || undefined, p_tabela: f.tabela || undefined, p_de: f.de || undefined, p_ate: f.ate || undefined }); if (error) throw new Error(traduz(error.message)); return data },
  async conferirAuditoria(p_de) { const { data, error } = await sb.rpc('auditoria_conferir', { p_de }); if (error) throw new Error(traduz(error.message)); return data },
  async seloAuditoria(n) { const { data, error } = await sb.rpc('auditoria_selo', n == null ? {} : { p_n: n }); if (error) throw new Error(traduz(error.message)); return data },
  salvarAdiantamento: a => ok(sb.from('adiantamentos').upsert(a)),
  excluirAdiantamento: id => ok(sb.from('adiantamentos').delete().eq('id', id)),
  salvarCliente: c => ok(sb.from('clientes').upsert({ id: c.id, nome: c.nome, telefone: c.telefone, prazo_dias: c.prazo_dias, ativo: c.ativo, documento: c.documento ?? null, endereco: c.endereco ?? null })),
  fecharMedicao: (m, dias) => ok(sb.rpc('fechar_medicao', { p_medicao: m, p_dias: dias })),
  reabrirMedicao: id => ok(sb.rpc('reabrir_medicao', { p_id: id })),
  receberMedicao: (id, recebido, recebido_em) => ok(sb.from('medicoes').update({ recebido, recebido_em }).eq('id', id)),
  salvarProposta: p => ok(sb.from('propostas').upsert(p)),
  excluirProposta: id => ok(sb.from('propostas').delete().eq('id', id)),
  propostaViagem: (id, viagem_id) => ok(sb.from('propostas').update({ viagem_id }).eq('id', id)),
  salvarRascunho: ({ id, tipo, dados }) => ok(sb.from('rascunhos').upsert({ id, tipo, dados })),
  excluirRascunho: id => ok(sb.from('rascunhos').delete().eq('id', id)),
  receberFrete: (id, recebido, recebido_em) => ok(sb.from('viagem_fretes').update({ recebido, recebido_em }).eq('id', id)),
  pagarConta: (id, pago_em) => id.startsWith('compra:') ? ok(sb.from('deposito_compras').update({ pago_em }).eq('movimento_id', id.slice(7))) : id.startsWith('obra:') ? ok(sb.from('obra_gastos').update({ pago_em }).eq('id', id.slice(5))) : ok(sb.from('lancamentos').update({ pago_em }).eq('id', id)),
  conferirGasto: id => ok(sb.from('lancamentos').update({ conferido: true }).eq('id', id)),
  ligarMaquina: (id, maquina) => ok(sb.rpc('ligar_gasto_maquina', { p_id: id, p_maquina: maquina })),
  async corrigirLancamento(l) {
    const i = (await listar(eu())).find(x => x.id === l.id)
    if (i?.tipo === 'lancar') { const { pendente: _, ...n } = l; return void await guardar({ ...i, l: n, erro: undefined }) } // ainda não subiu: troca na fila
    if (!navigator.onLine) throw new Error('Este gasto já foi enviado. Para corrigir, é preciso ter internet.')
    await ok(sb.rpc('corrigir_lancamento', { p_id: l.id, p_data: l.data, p_valor: l.valor, p_litros: l.litros, p_km: l.km, p_tanque_cheio: l.tanque_cheio, p_descricao: l.descricao, p_pago_por: l.pago_por, p_vencimento: l.vencimento, p_oleos: l.tipo === 'mecanica' ? l.oleos ?? [] : null, p_forma: l.forma ?? null, p_dados: l.dados_pagamento ?? '', p_tipo: l.tipo, p_caminhao: l.caminhao_id }))
  },
  fecharAcerto: ({ respondido_em: _r, concorda: _c, motivo: _m, ...a }) => ok(sb.from('acertos').insert(a)),
  reabrirAcerto: v => ok(sb.from('acertos').delete().eq('viagem_id', v)),
  pagarAcerto: (v, pago_em, forma_pagamento) => ok(sb.from('acertos').update({ pago_em, forma_pagamento }).eq('viagem_id', v)),
  async responderAcerto(v, concorda, motivo) {
    if (!navigator.onLine) throw new Error('Para responder ao acerto, é preciso ter internet.')
    await ok(sb.rpc('responder_acerto', { p_viagem: v, p_concorda: concorda, p_motivo: motivo ?? null }))
  },
  salvarSaldo: v => ok(sb.from('parametros').update({ saldo_caixa: v, saldo_em: v == null ? null : hoje() }).eq('id', 1)),
  marcarGuia: () => ok(sb.rpc('marcar_guia')),
  salvarEmpresa: empresa => ok(sb.from('parametros').update({ empresa }).eq('id', 1)),
  salvarParametros: p => ok(sb.from('parametros').update({ dias_operacao_ano: p.dias_operacao_ano, preco_diesel: p.preco_diesel, margem_alvo_pct: p.margem_alvo_pct, ...(p.alerta_pagar && { alerta_pagar: p.alerta_pagar }) }).eq('id', 1)),
  salvarAcesso: a => ok(sb.from('acessos').upsert({ email: a.email, papel: a.papel, motorista_id: a.motorista_id, ativo: a.ativo })),

  salvarPaineis: (email, paineis) => ok(sb.from('acessos').update({ paineis }).eq('email', email)),
  salvarPrestador: p => ok(sb.from('prestadores').upsert({ id: p.id, nome: p.nome, ativo: p.ativo })),
  salvarServico: x => ok(sb.from('servicos').upsert({ id: x.id, nome: x.nome, retorno_dias: x.retorno_dias, ativo: x.ativo, conta_revisao: x.conta_revisao ?? false })),

  lancar: (l, foto, junto) => agir({ tipo: 'lancar', id: l.id, user: eu(), l, foto, ...junto }),
  iniciarViagem: (viagem, km) => agir({ tipo: 'iniciar', id: 'i' + viagem, user: eu(), viagem, km, data: hoje() }),
  concluirViagem: (viagem, km) => agir({ tipo: 'concluir', id: 'c' + viagem, user: eu(), viagem, km, data: hoje() }),
  sincronizar() {
    return enviando ??= (async () => {
      let n = 0
      for (const i of await listar(eu())) {
        if (i.erro) continue
        const { criado: _c, erro: _e, ...a } = i
        const r = await enviar(a as Acao)
        if (r === 'depois') break
        if (r === 'ok') { await remover(i.id); n++ } else { await guardar({ ...i, erro: r }); globalThis.dispatchEvent?.(new Event(RECUSOU)) }
      }
      return n
    })().finally(() => { enviando = null })
  },
  async reenviar(id) {
    await enviando
    for (const i of await listar(eu())) if (i.erro && (!id || i.id === id)) await guardar({ ...i, erro: undefined })
    await api.sincronizar()
  },
  descartar: async id => { await remover(id) },
  async excluirLancamento(id) {
    if ((await listar(eu())).some(i => i.id === id)) return void await remover(id)
    await comNotas('lancamento_id', id, async () => {
      const { data, error } = await sb.from('lancamentos').delete().eq('id', id).select('id')
      if (error) throw new Error(traduz(error.message))
      if (!data.length) throw new Error('Só dá para apagar nas primeiras 24 horas. Fale com o administrador.')
    })
  },
  estadoAvisos: estadoPush,
  async ligarAvisos(chave) {
    await pedirPermissao()
    chave ??= (await sb.rpc('meus_avisos')).data?.chave
    if (!chave) throw new Error('As notificações ainda não foram ativadas no servidor.')
    const a = await assinar(chave)
    const { error } = await sb.rpc('registrar_aparelho', { p_endpoint: a.endpoint, p_p256dh: a.p256dh, p_auth: a.auth })
    if (error) { await soltar(); throw new Error('Não foi possível ligar agora. Verifique a internet e tente de novo.') }
  },
  async desligarAvisos() { const e = await soltar(); if (e) await sb.rpc('remover_aparelho', { p_endpoint: e }) },
  async renovarAvisos(chave) { if (querAvisos() && navigator.onLine) { const a = await assinar(chave); await sb.rpc('registrar_aparelho', { p_endpoint: a.endpoint, p_p256dh: a.p256dh, p_auth: a.auth }) } },
  lerAvisos: () => ok(sb.rpc('ler_avisos')),
  silenciarAvisos: p_grupos => ok(sb.rpc('silenciar_avisos', { p_grupos })),
  async linkComprovante(p) { return (await sb.storage.from('comprovantes').createSignedUrl(p, 300)).data?.signedUrl ?? null },
  async rotas(origem, destino, c) {
    const { data, error } = await sb.functions.invoke('rotas', { body: { origem, destino, caminhao_id: c.id } })
    if (error) { const r = await (error as any).context?.json?.().catch(() => null); throw new Error(r?.erro ?? 'Não foi possível consultar as rotas. Verifique a internet.') }
    return data
  },
  salvarPosto: p => ok(sb.from('postos').upsert({ id: p.id, nome: p.nome, ativo: p.ativo, lat: p.lat, lon: p.lon })),
  async informarTanque(p_caminhao, p_km, p_litros) {
    if (!navigator.onLine) throw new Error('Para informar o diesel, é preciso ter internet.')
    await ok(sb.rpc('informar_tanque', { p_caminhao, p_km, p_litros }))
  },
  async escolherRota(r) {
    if (!navigator.onLine) throw new Error('Para escolher a rota, é preciso ter internet.')
    // Os postos do mapa são um extra: sem eles, a rota vale do mesmo jeito
    const { data } = await sb.functions.invoke('rotas', { body: { acao: 'postos', linha: r.linha } }).catch(() => ({ data: null }))
    await ok(sb.from('viagem_rotas').upsert({ ...r, postos: data?.postos ?? [], em: new Date().toISOString() }))
  },
  async transito(linha, pos, caminhao_id) {
    const { data, error } = await sb.functions.invoke('rotas', { body: { acao: 'alertas', linha, pos, caminhao_id } })
    if (error) { const r = await (error as any).context?.json?.().catch(() => null); throw new Error(r?.erro ?? 'Sem sinal para ver os alertas.') }
    return data.ligado ? data : null
  },
}

if (import.meta.env.PROD) { acompanharVersao(); void prepararSemSinal() }
