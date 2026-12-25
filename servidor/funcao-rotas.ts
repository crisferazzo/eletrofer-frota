import { createClient } from '@supabase/supabase-js'
import { Aviso, calcularRotas, postosDoMapa, verTransito } from './rotas'

declare const Deno: { env: { get(k: string): string | undefined }; serve(f: (r: Request) => Promise<Response>): void }

// As chaves ficam só aqui, em Edge Functions > Secrets: ORS_API_KEY (rotas) e TOMTOM_API_KEY (alertas, opcional).
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const texto = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 2 && x.length < 160

/** Cota por pessoa e por dia, contada no banco: uma conta sozinha não gasta o plano gratuito da frota inteira. */
const podeUsar = async (sb: { rpc(n: string, a: object): PromiseLike<{ data: unknown; error: { message: string } | null }> }, acao: string) => {
  const { data, error } = await sb.rpc('usar_rotas', { p_acao: acao })
  if (error) throw new Error('usar_rotas: ' + error.message)
  if (data !== true) throw new Aviso('Você chegou ao limite de consultas de hoje. Tente de novo amanhã.', 429)
}
const linhaBoa = (x: unknown): x is string => typeof x === 'string' && x.length >= 4 && x.length <= 24000

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    if (req.method !== 'POST') return json({ erro: 'Use POST.' }, 405)
    const x = await req.json().catch(() => ({}))
    // Usa o login de quem chamou: a RLS decide se essa pessoa enxerga o caminhão (e barra contas sem cadastro).
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, req.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false }, global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
    if (x.acao === 'postos') {
      const { data: papel } = await sb.rpc('meu_acesso'), chave = Deno.env.get('ORS_API_KEY')?.trim()
      if (!papel?.length) return json({ erro: 'Sem acesso.' }, 403)
      if (!linhaBoa(x.linha)) return json({ erro: 'Rota inválida.' }, 400)
      if (!chave) return json({ postos: [] })
      await podeUsar(sb, 'postos')
      return json({ postos: await postosDoMapa(x.linha, chave) })
    }
    const { data: c } = await sb.from('caminhoes').select('altura_m,largura_m,comprimento_m,peso_kg').eq('id', String(x.caminhao_id ?? '')).maybeSingle()
    if (!c) return json({ erro: 'Caminhão não encontrado para o seu acesso.' }, 403)
    if (x.acao === 'alertas') {
      const chave = Deno.env.get('TOMTOM_API_KEY')?.trim()
      if (!chave) return json({ ligado: false })
      const pos = Array.isArray(x.pos) && x.pos.length === 2 && x.pos.every(Number.isFinite) ? x.pos as [number, number] : null
      if (!linhaBoa(x.linha)) return json({ erro: 'Rota inválida.' }, 400)
      await podeUsar(sb, 'alertas')
      return json({ ligado: true, ...await verTransito(x.linha, pos, c, chave) })
    }
    const chave = Deno.env.get('ORS_API_KEY')?.trim()
    if (!chave) return json({ erro: 'As rotas ainda não foram ligadas. Falta a chave da openrouteservice.' }, 503)
    if (!texto(x.origem) || !texto(x.destino)) return json({ erro: 'Informe a saída e o destino.' }, 400)
    await podeUsar(sb, 'rotas')
    return json(await calcularRotas(x.origem, x.destino, c, chave))
  } catch (e) {
    if (e instanceof Aviso) return json({ erro: e.message }, e.status)
    console.error(e); return json({ erro: 'Não foi possível calcular as rotas.' }, 500)
  }
})
