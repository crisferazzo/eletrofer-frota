import { createClient } from '@supabase/supabase-js'

declare const Deno: { env: { get(k: string): string | undefined }; serve(f: (r: Request) => Promise<Response>): void }

// Cópia de segurança: dá um endereço de 5 minutos para baixar cada arquivo pedido. Só lê. A chave do Storage,
// que também grava e apaga, não sai daqui: a rotina do GitHub não precisa dela.
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const chave = () => { try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '').default as string } catch { return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')! } }
const nome = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length < 1024

Deno.serve(async req => {
  try {
    if (req.method !== 'POST') return json({ erro: 'Use POST.' }, 405)
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, chave(), { auth: { persistSession: false } })
    const { data: vale, error } = await sb.rpc('copia_confere', { p_segredo: req.headers.get('x-segredo') ?? '' })
    if (error) throw new Error('copia_confere: ' + error.message)
    if (vale !== true) return json({ erro: 'Não autorizado.' }, 401)
    const { balde, nomes } = await req.json().catch(() => ({}))
    if (!nome(balde) || !Array.isArray(nomes) || !nomes.length || nomes.length > 100 || !nomes.every(nome)) return json({ erro: 'Pedido inválido.' }, 400)
    const r = await sb.storage.from(balde).createSignedUrls(nomes, 300)
    if (r.error) throw new Error('createSignedUrls: ' + r.error.message)
    return json({ enderecos: r.data.map(x => x.error ? null : x.signedUrl) }) // na ordem do pedido; nulo: o arquivo não existe mais
  } catch (e) { console.error(e); return json({ erro: 'Falha ao preparar os arquivos.' }, 500) }
})
