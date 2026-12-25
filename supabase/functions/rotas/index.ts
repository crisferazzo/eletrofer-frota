// Compara rotas no Google Routes API. A chave fica só aqui: supabase secrets set GOOGLE_MAPS_API_KEY=...
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const chave = Deno.env.get('GOOGLE_MAPS_API_KEY')
    if (!chave) return json({ erro: 'A chave do Google Maps ainda não foi configurada.' }, 503)
    // Usa o login de quem chamou: a RLS decide se essa pessoa enxerga o caminhão (e barra contas sem cadastro).
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
    const { origem, destino, caminhao_id } = await req.json()
    if (![origem, destino].every(x => typeof x === 'string' && x.trim().length > 2 && x.length < 200)) return json({ erro: 'Informe origem e destino.' }, 400)
    const { data: c } = await sb.from('caminhoes').select('*').eq('id', caminhao_id).maybeSingle()
    if (!c) return json({ erro: 'Caminhão não encontrado para o seu acesso.' }, 403)

    const chamar = async (corpo: Record<string, unknown>) => {
      const r = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST', signal: AbortSignal.timeout(15000),
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': chave, 'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration,routes.description,routes.travelAdvisory.tollInfo' },
        body: JSON.stringify({ origin: { address: origem }, destination: { address: destino }, languageCode: 'pt-BR', regionCode: 'BR', units: 'METRIC', extraComputations: ['TOLLS'], ...corpo }),
      })
      if (!r.ok) { console.error('Google Routes', r.status, await r.text()); return null }
      return (await r.json()).routes ?? []
    }
    const medidas = c.altura_m && c.largura_m && c.comprimento_m && c.peso_kg
    const mm = (m: number) => String(Math.round(m * 1000))
    const [truck, normal, livre] = await Promise.all([
      // Modo caminhão considera restrições físicas onde o Google tem dados; exige as medidas do veículo.
      medidas ? chamar({ travelMode: 'TRUCK', routingPreference: 'TRAFFIC_AWARE_OPTIMAL', routeModifiers: { vehicleInfo: { emissionType: 'DIESEL', totalAxleCount: c.eixos, totalHeightMm: mm(c.altura_m), totalWidthMm: mm(c.largura_m), totalLengthMm: mm(c.comprimento_m), totalWeightKg: String(c.peso_kg) } } }).catch(() => null) : null,
      chamar({ travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE', computeAlternativeRoutes: true, routeModifiers: { vehicleInfo: { emissionType: 'DIESEL' } } }).catch(() => null),
      chamar({ travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE', routeModifiers: { avoidTolls: true, vehicleInfo: { emissionType: 'DIESEL' } } }).catch(() => null),
    ])
    if (!truck && !normal && !livre) return json({ erro: 'O Google Maps não respondeu. Tente de novo em instantes.' }, 502)

    const ler = (r: any, caminhao: boolean) => {
      const t = r.travelAdvisory?.tollInfo
      const p = t?.estimatedPrice?.find((x: any) => x.currencyCode === 'BRL')
      // O Google informa a tarifa de carro. No Brasil o caminhão paga por eixo, então a estimativa é tarifa x eixos.
      const tarifa = p ? Number(p.units ?? 0) + (p.nanos ?? 0) / 1e9 : null
      return { nome: r.description || 'Rota', km: Math.round(r.distanceMeters / 1000), minutos: Math.round(parseInt(r.duration) / 60), temPedagio: !!t, pedagio: t ? (tarifa == null ? null : Math.round(tarifa * c.eixos * 100) / 100) : 0, caminhao }
    }
    const carro = [...(normal ?? []), ...(livre ?? [])].map((r: any) => ler(r, false))
    const igual = (a: any, b: any) => a.nome === b.nome && Math.abs(a.km - b.km) <= 3
    // A documentação só garante pedágio no modo carro. Na rota de caminhão sem essa informação, usa a rota de carro
    // equivalente; se não houver, o pedágio fica "desconhecido", nunca zero.
    const pesada = (truck ?? []).map((r: any) => {
      const x = ler(r, true)
      if (x.temPedagio && x.pedagio != null) return x
      const par = carro.find(c => igual(c, x))
      return par ? { ...x, temPedagio: par.temPedagio, pedagio: par.pedagio } : { ...x, temPedagio: true, pedagio: null }
    })
    const todas = [...pesada, ...carro]
    const rotas = todas.filter((r, i) => todas.findIndex(x => igual(x, r)) === i)
    return rotas.length ? json({ rotas }) : json({ erro: 'Nenhuma rota encontrada entre esses endereços.' }, 404)
  } catch (e) { console.error(e); return json({ erro: 'Não foi possível calcular as rotas.' }, 500) }
})
