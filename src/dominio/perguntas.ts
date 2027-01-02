import { agrupar, maisDias, noPeriodo, resumo, parados, type Janela } from './analise'
import { aPagar, consumoReal, type AnaliseViagem } from './custos'
import { contas, atrasoMedio, cidade, porCliente, semAcento } from './dinheiro'
import { TIPOS as NOMES_TIPO } from './gastos'
import type { Dados, TipoLancamento } from './tipos'

/** Entende perguntas em português e responde com os números do app. Roda no aparelho: não custa nada e nenhum dado sai daqui. */
export type Metrica = 'lucro' | 'frete' | 'custo' | 'margem' | 'viagens' | 'km' | 'gasto' | 'consumo' | 'receber' | 'pagar' | 'atraso' | 'parado'
export type Grupo = 'cliente' | 'caminhao' | 'motorista' | 'rota' | 'mes' | 'oficina'
export interface Pedido { metrica: Metrica; grupo: Grupo | null; periodo: Janela & { nome: string }; menor: boolean; tipo: TipoLancamento | null; filtros: { k: Exclude<Grupo, 'mes'>; id: string; nome: string }[] }
export interface Resposta { titulo: string; frase: string; linhas: { nome: string; valor: string; sub?: string; peso: number }[]; nota?: string }

const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const NOMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const ultimoDia = (a: number, m: number) => new Date(Date.UTC(a, m + 1, 0)).getUTCDate(), p2 = (n: number) => String(n).padStart(2, '0')
const mesInteiro = (a: number, m: number) => ({ de: `${a}-${p2(m + 1)}-01`, ate: `${a}-${p2(m + 1)}-${ultimoDia(a, m)}`, nome: `em ${NOMES[m]} de ${a}` })

export function periodoDe(q: string, hoje: string): Janela & { nome: string } {
  const [a, m] = [Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)) - 1], ano = Number(/\b(20\d\d)\b/.exec(q)?.[1]) || null
  const i = MESES.findIndex(x => new RegExp(`\\b${x}\\b`).test(q))
  if (i >= 0) return mesInteiro(ano ?? (/ano passado/.test(q) || i > m ? a - 1 : a), i)
  if (/mes passado|ultimo mes\b/.test(q)) return m ? mesInteiro(a, m - 1) : mesInteiro(a - 1, 11)
  if (/(este|neste|esse|nesse|do|no) mes\b|mes atual/.test(q)) return { ...mesInteiro(a, m), ate: hoje, nome: 'neste mês' }
  const n = /ultim[oa]s (\d+|um|dois|duas|tres|seis|doze) (dia|semana|mes)/.exec(q)
  if (n) { const v = Number(n[1]) || ({ um: 1, dois: 2, duas: 2, tres: 3, seis: 6, doze: 12 } as Record<string, number>)[n[1]], dias = v * { dia: 1, semana: 7, mes: 30 }[n[2] as 'dia']; return { de: maisDias(hoje, 1 - dias), ate: hoje, nome: `nos últimos ${dias} dias` } }
  const dsem = (new Date(hoje + 'T12:00:00Z').getUTCDay() + 6) % 7
  if (/semana passada|ultima semana/.test(q)) return { de: maisDias(hoje, -dsem - 7), ate: maisDias(hoje, -dsem - 1), nome: 'na semana passada' }
  if (/(esta|nesta|essa|nessa|da|na) semana/.test(q)) return { de: maisDias(hoje, -dsem), ate: hoje, nome: 'nesta semana' }
  if (/\bontem\b/.test(q)) return { de: maisDias(hoje, -1), ate: maisDias(hoje, -1), nome: 'ontem' }
  if (/\bhoje\b/.test(q)) return { de: hoje, ate: hoje, nome: 'hoje' }
  if (/ano passado/.test(q)) return { de: `${a - 1}-01-01`, ate: `${a - 1}-12-31`, nome: `em ${a - 1}` }
  if (ano) return { de: `${ano}-01-01`, ate: `${ano}-12-31`, nome: `em ${ano}` }
  if (/(este|neste|esse|nesse|do|no) ano\b/.test(q)) return { de: `${a}-01-01`, ate: hoje, nome: 'neste ano' }
  return { de: maisDias(hoje, -89), ate: hoje, nome: 'nos últimos 90 dias' }
}

const TIPOS: [TipoLancamento, RegExp][] = [['combustivel', /diesel|combustivel|abastec|posto/], ['pedagio', /pedagio/], ['pneus', /pneu/], ['arla', /\barla\b/], ['alimentacao', /alimenta|refeic|almoco|comida/], ['estacionamento', /estacionamento/], ['descarga', /descarga|chapa/], ['triagem', /triagem/], ['limpeza', /limpeza|lavagem/], ['mecanica', /mecanic|oficina|consert|manuten|\breparo/]]
export function entender(texto: string, d: Dados, hoje: string): Pedido | null {
  const q = semAcento(texto).replace(/[?!.,;:]/g, ' ').replace(/\s+/g, ' '), tem = (r: RegExp) => r.test(q)
  if (q.length < 3) return null
  const filtros: Pedido['filtros'] = []
  for (const c of d.caminhoes) if (q.replace(/[\s-]/g, '').includes(c.placa.toLowerCase())) filtros.push({ k: 'caminhao', id: c.id, nome: c.placa })
  // Nome próprio só vale como palavra inteira; o primeiro nome basta se não houver outro igual
  const palavra = (s: string) => s.length > 2 && new RegExp(`(^| )${semAcento(s).replace(/[^a-z0-9 ]/g, '.')}( |$)`).test(q)
  const acha = (k: 'motorista' | 'cliente', xs: { id: string; nome: string }[]) => { const cheio = xs.find(x => palavra(x.nome)), p1 = xs.filter(x => palavra(x.nome.split(' ')[0]) && !/^(metalurgica|construtora|oficina|loja|industria|comercial|transportadora|casa|grupo)$/.test(semAcento(x.nome.split(' ')[0]))), x = cheio ?? (p1.length === 1 ? p1[0] : undefined); if (x) filtros.push({ k, id: x.id, nome: x.nome }) }
  acha('motorista', d.motoristas); acha('cliente', d.clientes)
  const dest = [...new Set(d.viagens.map(v => cidade(v.destino)))].find(palavra)
  if (dest) filtros.push({ k: 'rota', id: semAcento(dest), nome: dest })

  const tipo = TIPOS.find(t => t[1].test(q))?.[0] ?? null
  let metrica: Metrica | null =
    tem(/atras.*(pag|client)|(pag|client).*atras|demora.*pag|pag.*(demora|tarde)/) ? 'atraso'
    : tem(/a receber|me dev|esta devendo|estao devendo|quem deve|devendo|nao pag(ou|aram)|em aberto|falta receber|tenho (pra|para) receber/) ? 'receber'
    : tem(/a pagar|para pagar|pra pagar|contas? (que )?venc|tenho que pagar|preciso pagar/) ? 'pagar'
    : tem(/km\/l|km por litro|consumo|media de (diesel|consumo)|bebe|economic/) ? 'consumo'
    : tem(/parad[oa]/) ? 'parado'
    : tem(/margem/) ? 'margem'
    : tem(/lucr|prejuizo|sobr(ou|a)\b|rend(eu|e)\b|rentav|deu mais dinheiro|resultado|ganh(ei|ou|amos)|compens|vale(u)? a pena|melhor|pior/) ? 'lucro'
    : tem(/fatur|receita|\bfretes?\b(?!.*quant)|receb(i|eu|emos)|cobr(ei|ou|amos)/) && !tipo && !tem(/quantos? fretes?/) ? 'frete'
    : tem(/quant[oa]s? (viage|frete)|viage(m|ns)|viaj/) && !tipo && !tem(/gast|cust/) ? 'viagens'
    : tem(/\bkm\b|quilomet|rod(ou|amos|a)\b/) && !tipo && !tem(/gast|cust/) ? 'km'
    : tipo || tem(/gast(o|ou|amos|ei|a)|despes/) ? 'gasto'
    : tem(/cust(o|ou|a)/) ? 'custo' : null
  if (metrica === 'lucro' && tipo === 'mecanica' && tem(/mecanic|oficina/) && !tem(/lucr/)) metrica = 'gasto'
  if (!metrica) return null
  if (metrica === 'custo' && tipo) metrica = 'gasto'

  let grupo: Grupo | null = tem(/por mes\b|mes a mes|qual (foi o )?mes|cada mes|em que mes/) ? 'mes'
    : tem(/client|quem (me )?(dev|pag|esta dev)|empresa/) ? 'cliente'
    : tem(/caminh|placa|veicul|carreta/) ? 'caminhao'
    : tem(/motorist|quem (mais )?(rod|gast|viaj|dirig)/) ? 'motorista'
    : tem(/rota|destino|cidade|para onde|viagem mais|lugar/) ? 'rota'
    : metrica === 'gasto' && tem(/qual (mecanico|oficina)|(mecanico|oficina)s? (mais|que mais|cobr)|por (oficina|mecanico)/) ? 'oficina' : null
  if (metrica === 'atraso' || metrica === 'receber') grupo ??= 'cliente'
  if (metrica === 'consumo' || metrica === 'parado') grupo = 'caminhao'
  // "quanto o caminhão X lucrou": o nome já é o filtro, não o agrupamento
  if (grupo && filtros.some(f => f.k === grupo) && !tem(/qual|quais|quem|por /)) grupo = null
  const menor = tem(/\bmenos\b|\bmenor|\bpior|prejuizo|mais barat/) && !tem(/menor preju/)
  return { metrica, grupo, periodo: periodoDe(q, hoje), menor: metrica === 'consumo' && tem(/gasta mais|bebe mais|mais gast/) ? true : menor, tipo: metrica === 'gasto' ? tipo : null, filtros }
}

const rs = (n: number) => (Math.round(n) < 0 ? '−' : '') + 'R$ ' + Math.abs(Math.round(n)).toLocaleString('pt-BR'), nu = (n: number, c = 0) => n.toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c })
const NOME: Record<Metrica, string> = { lucro: 'Lucro', frete: 'Frete', custo: 'Custo das viagens', margem: 'Margem', viagens: 'Viagens', km: 'Km rodados', gasto: 'Gastos lançados', consumo: 'Consumo', receber: 'A receber', pagar: 'A pagar', atraso: 'Atraso no pagamento', parado: 'Dias parados' }
const TIPO: Record<string, string> = { ...Object.fromEntries(NOMES_TIPO), combustivel: 'Diesel', mecanica: 'Oficina', outros: 'Outros gastos' }
const GR: Record<Grupo, string> = { cliente: 'por cliente', caminhao: 'por caminhão', motorista: 'por motorista', rota: 'por destino', mes: 'por mês', oficina: 'por oficina' }

export function responder(p: Pedido, d: Dados, hoje: string): Resposta {
  const f = (k: Grupo) => p.filtros.find(x => x.k === k), nomeF = p.filtros.map(x => x.nome).join(', ')
  const placa = (id: string | null) => id === null ? 'Sem caminhão ou máquina' : d.caminhoes.find(c => c.id === id)?.placa ?? '', mot = (id: string | null) => d.motoristas.find(m => m.id === id)?.nome ?? 'Sem motorista'
  const semTempo = ['receber', 'pagar', 'atraso', 'consumo'].includes(p.metrica)
  const titulo = [p.metrica === 'gasto' && p.tipo ? TIPO[p.tipo] : NOME[p.metrica], p.grupo && GR[p.grupo], !semTempo && p.periodo.nome, nomeF && `(${nomeF})`].filter(Boolean).join(' ')
  const vazia = (frase: string): Resposta => ({ titulo, frase, linhas: [] })
  const passaV = (v: { caminhao_id: string | null; motorista_id: string | null; destino?: string }) => (!f('caminhao') || v.caminhao_id === f('caminhao')!.id) && (!f('motorista') || v.motorista_id === f('motorista')!.id) && (!f('rota') || (v.destino != null && semAcento(cidade(v.destino)) === f('rota')!.id))
  type L = { nome: string; v: number; sub?: string }
  const monta = (xs: L[], fmt: (n: number) => string, frase: (topo: L, todos: L[]) => string, nota?: string, cresce = false): Resposta => {
    const o = [...xs].sort((a, b) => cresce !== p.menor ? a.v - b.v : b.v - a.v), mx = Math.max(...o.map(x => Math.abs(x.v)), 1e-9)
    return { titulo, frase: o.length ? frase(o[0], o) : 'Não há dados para responder.', nota, linhas: o.slice(0, 12).map(x => ({ nome: x.nome, valor: fmt(x.v), sub: x.sub, peso: Math.abs(x.v) / mx })) }
  }

  if (p.metrica === 'receber') {
    const xs = contas(d, hoje).filter(r => (r.r ? passaV(r.r.v) : !f('caminhao') && !f('motorista') && !f('rota')) && r.situacao !== 'rodando' && (!f('cliente') || r.cliente?.id === f('cliente')!.id)), t = xs.reduce((s, r) => s + r.aberto, 0), at = xs.filter(r => r.situacao === 'atrasado').reduce((s, r) => s + r.aberto, 0)
    const m = new Map<string, L & { at: number }>(); for (const r of xs) { const n = r.cliente?.nome ?? 'Sem cliente', x = m.get(n) ?? { nome: n, v: 0, at: 0 }; x.v += r.aberto; if (r.situacao === 'atrasado') x.at += r.aberto; x.sub = x.at ? `${rs(x.at)} em atraso` : 'No prazo'; m.set(n, x) }
    return xs.length ? { ...monta([...m.values()], rs, () => `${rs(t)} a receber${at ? `, sendo ${rs(at)} em atraso` : ', tudo no prazo'}.`), nota: 'Só viagens concluídas, medições de obra ou fretes com vencimento marcado.' } : vazia('Nada a receber no momento.')
  }
  if (p.metrica === 'pagar') {
    const xs = aPagar(d).filter(l => passaV({ ...l, destino: f('rota') ? d.viagens.find(v => v.id === l.viagem_id)?.destino : undefined }) || !p.filtros.length), t = xs.reduce((s, l) => s + l.valor, 0), at = xs.filter(l => l.vencimento! < hoje)
    return xs.length ? { titulo, frase: `${rs(t)} em ${xs.length} ${xs.length === 1 ? 'conta' : 'contas'} a prazo${at.length ? `, ${at.length} já ${at.length === 1 ? 'vencida' : 'vencidas'}` : ''}.`, linhas: xs.slice(0, 12).map(l => ({ nome: l.descricao || TIPO[l.tipo], valor: rs(l.valor), sub: `${placa(l.caminhao_id)}, vence ${l.vencimento!.slice(8)}/${l.vencimento!.slice(5, 7)}`, peso: l.valor / Math.max(...xs.map(x => x.valor)) })), nota: 'Parcelas de financiamento e salários aparecem em Dinheiro, Previsão.' } : vazia('Nenhuma conta a prazo em aberto.')
  }
  if (p.metrica === 'atraso') {
    const xs = d.clientes.filter(c => !f('cliente') || c.id === f('cliente')!.id).flatMap(c => { const a = atrasoMedio(d, c.id); return a ? [{ nome: c.nome, v: a.dias, sub: `${a.n} ${a.n === 1 ? 'pagamento' : 'pagamentos'}` }] : [] })
    return xs.length ? monta(xs, n => n ? `${n} ${n === 1 ? 'dia' : 'dias'}` : 'Em dia', x => x.v ? `${x.nome} ${p.menor ? 'atrasa menos' : 'atrasa mais'}: em média ${x.v} ${x.v === 1 ? 'dia' : 'dias'} depois do combinado.` : 'Todos pagam em dia.') : vazia('Ainda não há fretes marcados como recebidos para comparar.')
  }
  if (p.metrica === 'consumo') {
    const xs = d.caminhoes.filter(c => c.ativo && (!f('caminhao') || c.id === f('caminhao')!.id)).flatMap(c => { const r = consumoReal(d.lancamentos.filter(l => l.caminhao_id === c.id)); return r ? [{ nome: c.placa, v: r, sub: `Esperado ${nu(c.consumo_kml, 2)}` }] : [] })
    return xs.length ? monta(xs, n => nu(n, 2) + ' km/l', (x, o) => o.length === 1 ? `O ${x.nome} faz ${nu(x.v, 2)} km por litro.` : `O ${x.nome} é o ${p.menor ? 'que mais gasta diesel' : 'mais econômico'}: ${nu(x.v, 2)} km por litro.`, 'Quanto maior, melhor.') : vazia('Faltam dois abastecimentos com tanque cheio para medir o consumo.')
  }
  if (p.metrica === 'parado') {
    const xs = parados(d, p.periodo).filter(x => !f('caminhao') || x.c.id === f('caminhao')!.id).map(x => ({ nome: x.c.placa, v: x.parado, sub: `Rodou ${x.rodou} de ${nu(x.esperado)} dias. Custou ${rs(x.custo)}` }))
    return xs.length ? monta(xs, n => `${nu(n)} dias`, x => Math.round(x.v) ? `O ${x.nome} ficou ${nu(x.v)} dias parado ${p.periodo.nome}.` : `Nenhum caminhão ficou parado ${p.periodo.nome}.`) : vazia('Nenhum caminhão cadastrado.')
  }
  if (p.metrica === 'gasto') {
    const de = d.viagens, dest = (l: { viagem_id: string | null }) => de.find(v => v.id === l.viagem_id)?.destino
    const ls = d.lancamentos.filter(l => l.data >= p.periodo.de && l.data <= p.periodo.ate && (!p.tipo || l.tipo === p.tipo) && passaV({ ...l, destino: f('rota') || p.grupo === 'rota' ? dest(l) : undefined }))
    if (!ls.length) return vazia(`Nenhum gasto lançado ${p.periodo.nome}.`)
    const t = ls.reduce((s, l) => s + l.valor, 0), g = p.grupo === 'cliente' ? null : p.grupo
    // "Sem caminhão" não é um caminhão: fica fora da comparação, e o valor aparece na nota
    const comparados = g === 'caminhao' ? ls.filter(l => l.caminhao_id !== null) : ls, fora = t - comparados.reduce((s, l) => s + l.valor, 0)
    const ch = (l: typeof ls[number]) => g === 'caminhao' ? placa(l.caminhao_id) : g === 'motorista' ? mot(l.motorista_id) : g === 'rota' ? cidade(dest(l) ?? 'Fora de viagem') : g === 'oficina' ? d.prestadores.find(x => x.id === l.prestador_id)?.nome ?? 'Sem oficina' : g === 'mes' ? mesNome(l.data) : TIPO[l.tipo]
    const m = new Map<string, L & { n: number }>(); for (const l of comparados) { const k = ch(l), x = m.get(k) ?? { nome: k, v: 0, n: 0 }; x.v += l.valor; x.n++; x.sub = `${x.n} ${x.n === 1 ? 'lançamento' : 'lançamentos'}`; m.set(k, x) }
    return monta([...m.values()], rs, x => g ? `${x.nome} gastou ${p.menor ? 'menos' : 'mais'}: ${rs(x.v)} ${p.periodo.nome}.` : `${rs(t)} ${p.periodo.nome}.`, `Total: ${rs(t)}. Soma das notas lançadas.${fora ? ` ${rs(fora)} sem caminhão nem máquina ficaram fora da comparação.` : ''}`)
  }

  let as: AnaliseViagem[] = noPeriodo(d, p.periodo).filter(a => passaV(a.viagem))
  if (!as.length) return vazia(`Nenhuma viagem concluída com frete ${p.periodo.nome}.`)
  const val = (r: { n: number; frete: number; lucro: number; margem: number; total?: number; km?: number }) => ({ lucro: r.lucro, frete: r.frete, custo: r.total ?? r.frete - r.lucro, margem: r.margem * 100, viagens: r.n, km: r.km ?? 0 } as Record<string, number>)[p.metrica]
  const fmt = p.metrica === 'margem' ? (n: number) => nu(n) + '%' : p.metrica === 'viagens' ? (n: number) => `${nu(n)} ${n === 1 ? 'viagem' : 'viagens'}` : p.metrica === 'km' ? (n: number) => nu(n) + ' km' : rs
  const nv = (n: number) => `${n} ${n === 1 ? 'viagem' : 'viagens'}`
  if (p.grupo === 'cliente' || f('cliente')) {
    const cs = porCliente(d, p.periodo, hoje, as).filter(c => f('cliente') ? c.id === f('cliente')!.id : true)
    if (!cs.length) return vazia(`Nenhum frete ${nomeF ? `de ${nomeF} ` : ''}${p.periodo.nome}.`)
    const xs = cs.map(c => ({ nome: c.nome, v: val(c), sub: `${c.n} ${c.n === 1 ? 'frete' : 'fretes'}, margem ${nu(c.margem * 100)}%` }))
    if (p.metrica === 'km') return vazia('Os km são da viagem inteira, que pode ter vários clientes. Pergunte por caminhão, motorista ou destino.')
    const so = cs.length === 1 && cs[0].id === ''
    return monta(xs, fmt, x => so ? 'Os fretes deste período ainda estão sem cliente. Escolha o cliente ao editar a viagem.' : ganhou(x), undefined)
  }
  function ganhou(x: L) { const n = x.v < 0 && p.metrica === 'lucro' ? `prejuízo de ${rs(-x.v)}` : fmt(x.v); return `${x.nome}: ${n} ${p.periodo.nome}.` }
  if (p.grupo) {
    const g = p.grupo, gs = agrupar(as, a => g === 'caminhao' ? placa(a.viagem.caminhao_id) : g === 'motorista' ? mot(a.viagem.motorista_id) : g === 'mes' ? mesNome(a.viagem.data_chegada ?? a.viagem.data_saida) : cidade(a.viagem.destino))
    return monta(gs.map(x => ({ nome: x.k, v: val(x), sub: `${nv(x.n)}, margem ${nu(x.margem * 100)}%` })), fmt, ganhou)
  }
  const r = resumo(as)
  const frase = p.metrica === 'lucro' ? r.lucro < 0 ? `Prejuízo de ${rs(-r.lucro)} ${p.periodo.nome}, em ${nv(r.n)}.` : `Lucro de ${rs(r.lucro)} ${p.periodo.nome}, em ${nv(r.n)}.` : `${fmt(val(r))} ${p.periodo.nome}${p.metrica === 'viagens' ? '' : `, em ${nv(r.n)}`}.`
  return { titulo, frase, linhas: ([['Frete', r.frete, ''], ['Custo', r.total, ''], [r.lucro < 0 ? 'Prejuízo' : 'Lucro', r.lucro, `Margem ${nu(r.margem * 100)}%`]] as const).map(([nome, v, sub]) => ({ nome, valor: rs(v), sub: sub || undefined, peso: Math.abs(v) / Math.max(r.frete, r.total, 1) })) }
}
const mesNome = (s: string) => `${NOMES[Number(s.slice(5, 7)) - 1]} de ${s.slice(0, 4)}`

export const EXEMPLOS = ['Qual cliente deu mais lucro?', 'Quanto gastei de diesel no mês passado?', 'Qual caminhão gasta mais diesel?', 'Quem está me devendo?', 'Qual rota deu prejuízo?', 'Quanto lucrei neste mês?', 'Qual cliente demora mais para pagar?', 'Qual oficina cobrou mais?']
