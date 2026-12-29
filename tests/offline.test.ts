import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'
import type { Lancamento } from '../src/dominio/tipos'

// Servidor de mentira: guarda o que chega; "sinal" liga e desliga a internet.
let sinal = true, finge = false, recusa = ''; const chegou: { url: string; corpo: any }[] = []
const memoria = new Map<string, string>()
const R = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } })
const jwt = ['{"alg":"HS256"}', '{"sub":"u1","exp":4102444800}', 'x'].map(x => Buffer.from(x).toString('base64url')).join('.')
vi.stubEnv('VITE_SUPABASE_URL', 'http://falso.test'); vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'k')
vi.stubGlobal('localStorage', { getItem: (k: string) => memoria.get(k) ?? null, setItem: (k: string, v: string) => memoria.set(k, v), removeItem: (k: string) => memoria.delete(k) })
vi.stubGlobal('navigator', { get onLine() { return sinal || finge } })
vi.stubGlobal('fetch', async (u: any, o: any = {}) => {
  if (!sinal) throw new TypeError('Failed to fetch')
  const url = String(u.url ?? u), corpo = typeof o.body === 'string' ? JSON.parse(o.body) : o.body
  if (url.includes('/auth/v1/settings')) return R({ external: { google: false } })
  if (url.includes('/auth/v1/verify')) return R({ access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 999999, expires_at: 4102444800, user: { id: 'u1', email: 'a@x.com', aud: 'authenticated' } })
  if (url.includes('/rpc/meu_acesso')) return R([{ papel: 'motorista', motorista_id: 'm1' }])
  if (url.includes('/rpc/preco_diesel')) return R(6.3)
  if (url.includes('/rpc/historico_oficina') || url.includes('/rpc/meus_acertos') || url.includes('/rpc/clientes_das_minhas_obras')) return R([])
  if (url.includes('/rpc/minhas_cargas')) return R([{ id: 'f1', viagem_id: 'v1', trecho: 'A → B', peso_t: 20, valor: null }])
  if (url.includes('/rpc/meus_avisos')) return R({ chave: null, off: [], avisos: [{ id: 'x1', titulo: 'Nova viagem', corpo: 'c', link: '/', criado_em: '2026-01-01T00:00:00Z', lido_em: null }] })
  if (url.includes('/rpc/resolver_oficina') && !recusa) { chegou.push({ url, corpo }); return R([{ prestador_id: 'p-do-servidor', servico_id: corpo.p_servico }]) }
  if (url.includes('/rpc/resolver_posto')) { chegou.push({ url, corpo }); return R('posto-do-servidor') }
  if (o.method === 'POST') { if (recusa) return R({ code: '42501', message: recusa }, 403); chegou.push({ url, corpo }); return url.includes('/storage/') ? R({ Key: 'x', Id: '1' }) : new Response(null, { status: url.includes('/rpc/') ? 204 : 201 }) }
  if (url.includes('/viagens?')) return R([{ id: 'v1', status: 'planejada', data_saida: '2026-12-01' }])
  return R([])
})
const { api } = await import('../src/dados/supabase')
const l = (id: string, foto = false) => ({ id, caminhao_id: 'c1', motorista_id: 'm1', viagem_id: null, tipo: 'pedagio', data: '2026-12-01', valor: 10, comprovante: foto ? `m1/${id}.jpg` : null }) as Lancamento
let s: any
beforeEach(async () => { sinal = true; recusa = ''; chegou.length = 0; await api.validarCodigo('a@x.com', '123456'); s = await api.sessao(); await api.sincronizar(); chegou.length = 0 })

it('entra com código e carrega o perfil de motorista', async () => {
  expect(s).toMatchObject({ papel: 'motorista', motorista_id: 'm1', userId: 'u1' })
  expect((await api.carregar(s)).parametros.preco_diesel).toBe(6.3)
})
it('sem sinal: guarda, mostra como pendente e envia uma vez, na ordem', async () => {
  await api.carregar(s); sinal = false
  await api.iniciarViagem('v1', 1000); await api.lancar(l('a', true), new Blob(['foto'])); await api.concluirViagem('v1', 1500)
  const d = await api.carregar(s)
  expect(d.lancamentos[0]).toMatchObject({ id: 'a', pendente: true }); expect(d.viagens[0].status).toBe('concluida')
  expect(await api.sincronizar()).toBe(0)
  sinal = true
  expect((await Promise.all([api.sincronizar(), api.sincronizar()]))[0]).toBe(3)
  expect(chegou.filter(x => !/postos_da_frota|meus_depositos/.test(x.url)).map(x => x.url.split('/').slice(5).join('/').split('?')[0])).toEqual(['rpc/iniciar_viagem', 'object/comprovantes/m1/a.jpg', 'lancamentos', 'rpc/concluir_viagem'].map(x => expect.stringContaining(x.split('/').at(-1)!)))
  expect(chegou.find(x => x.url.includes('lancamentos'))!.corpo).not.toHaveProperty('pendente')
  expect(await api.sincronizar()).toBe(0)
})
it('aparelho diz que tem internet, mas o envio falha: guarda na fila', async () => {
  sinal = false; finge = true
  await api.lancar(l('z'), null)
  finge = false; sinal = true
  expect(await api.sincronizar()).toBe(1); expect(chegou).toHaveLength(1)
})
it('recusa do servidor vira erro na hora e não fica reenviando', async () => {
  recusa = 'new row violates row-level security policy'
  await expect(api.lancar(l('b'), null)).rejects.toThrow('permissão')
  recusa = ''; expect(await api.sincronizar()).toBe(0)
})
it('recusado depois de ficar sem sinal: aparece em não enviados, dá para tentar de novo e descartar', async () => {
  await api.carregar(s); sinal = false
  await api.lancar(l('n'), null)
  sinal = true; recusa = 'O preço por litro não faz sentido.'
  expect(await api.sincronizar()).toBe(0)
  let d = await api.carregar(s)
  expect(d.lancamentos).toHaveLength(0); expect(d.recusados).toMatchObject([{ id: 'n', titulo: 'Pedágio, R$ 10,00', erro: 'O preço por litro não faz sentido.' }])
  recusa = ''; await api.reenviar('n'); d = await api.carregar(s)
  expect(d.recusados).toEqual([]); expect(chegou.some(c => c.url.includes('lancamentos'))).toBe(true)
  sinal = false; await api.lancar(l('m'), null); sinal = true; recusa = 'Não.'; await api.sincronizar()
  await api.descartar('m'); expect((await api.carregar(s)).recusados).toEqual([])
})
it('abre sem internet com os últimos dados e limpa tudo ao sair', async () => {
  await api.carregar(s); sinal = false
  const d = await api.carregar(s); expect(d.viagens).toHaveLength(1); expect(d.cargas).toMatchObject([{ id: 'f1', valor: null }])
  await api.sair(); expect([...memoria.keys()].filter(k => k.startsWith('frota:'))).toEqual([])
})

it('mecânico novo sem sinal: entra na lista na hora e usa o id do servidor ao enviar', async () => {
  await api.validarCodigo('a@x.com', '123456'); s = await api.sessao(); await api.carregar(s); sinal = false
  const o = { prestador: { id: 'p-local', nome: 'Oficina do Zé' }, servico: { id: 's1', nome: 'Carburador' } }
  for (const id of ['m1', 'm2']) await api.lancar({ ...l(id), tipo: 'mecanica', prestador_id: 'p-local', servico_id: 's1' }, null, { oficina: o })
  const d = await api.carregar(s)
  expect(d.prestadores).toEqual([{ id: 'p-local', nome: 'Oficina do Zé', ativo: true }]); expect(d.oficina).toHaveLength(2)
  sinal = true; chegou.length = 0; expect(await api.sincronizar()).toBe(2)
  expect(chegou.filter(x => x.url.includes('/lancamentos')).map(x => x.corpo.prestador_id)).toEqual(['p-do-servidor', 'p-do-servidor'])
})
it('Google desligado no Supabase: avisa dentro do app', async () => { await expect(api.entrarGoogle()).rejects.toThrow('ainda não foi ligado') })

it('posto novo sem sinal: o preço já vale no aparelho e o id do servidor vai no envio', async () => {
  await api.validarCodigo('a@x.com', '123456'); s = await api.sessao(); await api.carregar(s); sinal = false
  await api.lancar({ ...l('po1'), tipo: 'combustivel', valor: 580, litros: 100, km: 10 }, null, { posto: { id: 'po-local', nome: 'Posto Alfa', lat: -24, lon: -48 } })
  expect((await api.carregar(s)).postos).toEqual([{ id: 'po-local', nome: 'Posto Alfa', lat: -24, lon: -48, ativo: true, preco: 5.8, em: '2026-12-01', n: 1 }])
  sinal = true; chegou.length = 0; expect(await api.sincronizar()).toBe(1)
  expect(chegou.map(c => c.url.split('/').at(-1)!.split('?')[0])).toEqual(['resolver_posto', 'lancamentos']); expect(chegou[1].corpo.posto_id).toBe('posto-do-servidor')
})
it('assinatura do cliente sem sinal: aparece na hora e sobe quando o sinal volta', async () => {
  await api.carregar(s); sinal = false
  await api.assinarDias([{ dia_id: 'd1', nome: 'Paulo', documento: null, traco: 'M1 1L2 2', inicial: 1, final: 9, termo: 1, selfie: 'm1/selfie-1.jpg', assinado_em: '2026-12-01T10:00:00Z' }], new Blob(['rosto']))
  expect((await api.carregar(s)).obraAssinaturas).toMatchObject([{ dia_id: 'd1', nome: 'Paulo' }]); sinal = true; await api.sincronizar()
  expect(chegou.find(x => x.url.includes('assinar_dias'))!.corpo).toMatchObject({ p_dias: [{ id: 'd1', inicial: 1, final: 9 }], p_selfie: 'm1/selfie-1.jpg', p_em: '2026-12-01T10:00:00Z' })
  const us = chegou.map(x => x.url), i = us.findIndex(u => u.includes('comprovantes/m1/selfie-1.jpg')); expect(i).toBeGreaterThan(-1); expect(us.findIndex(u => u.includes('assinar_dia'))).toBeGreaterThan(i)
})
