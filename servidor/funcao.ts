import { createClient } from '@supabase/supabase-js'
import { rodar } from './avisos'

declare const Deno: { env: { get(k: string): string | undefined }; serve(f: (r: Request) => Promise<Response>): void }

const SITE = 'https://crisferazzo.github.io/eletrofer-frota/'
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })
const chave = () => { try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '').default as string } catch { return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')! } }

Deno.serve(async req => {
  try {
    if (req.method !== 'POST') return json({ erro: 'Use POST.' }, 405)
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, chave(), { auth: { persistSession: false } })
    const rpc = async (nome: string, args?: object) => { const { data, error } = await sb.rpc(nome, args); if (error) throw new Error(`${nome}: ${error.message}`); return data }
    const { dia, tarde, pagar } = await req.json().catch(() => ({}))
    const r = await rodar(rpc, req.headers.get('x-segredo'), dia === true ? 'dia' : tarde === true ? 'tarde' : pagar === true ? 'pagar' : null, SITE)
    return r ? json(r) : json({ erro: 'Não autorizado.' }, 401)
  } catch (e) { console.error(e); return json({ erro: 'Falha ao processar os avisos.' }, 500) }
})
