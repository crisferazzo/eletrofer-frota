import { aReceber, revisao } from './dinheiro'
import { fretesDe } from './custos'
import { saldoDe } from './deposito'
import { oleosDe } from './oleo'
import { contaDe, pagarHoje } from './pagar'
import type { Dados, Papel } from './tipos'

/** O que falta fazer. link: tela que já abre no ponto certo. falar: motorista a chamar no WhatsApp. */
export interface Acao { rotulo: string; link: string; falar?: string }
export interface Sinal { icone: string; tom: 'bom' | 'ruim' | 'atencao' | 'neutro'; acao?: Acao; feito?: string }

/**
 * Ícone, cor e botão de uma notificação. O tipo sai da chave (ver avisos.ts). O botão olha os dados de agora:
 * se alguém já resolveu, no lugar dele aparece o que foi feito. O servidor usa a mesma conta para o botão da notificação no celular.
 */
export function sinalDe(a: { chave?: string; titulo: string }, d: Dados, papel: Papel, hoje: string): Sinal {
  const [tipo, id = '', x2 = '', x3 = ''] = (a.chave ?? '').replace(/^conta:(compra|obra):/, 'conta:$1.').split(':'), adm = papel === 'admin', mot = papel === 'motorista'
  const v = d.viagens.find(x => x.id === id), l = d.lancamentos.find(x => x.id === id), etapa = (e: string) => e === '-1' ? 'ruim' as const : 'atencao' as const
  const s = (icone: string, tom: Sinal['tom'], r: Pick<Sinal, 'acao' | 'feito'> = {}): Sinal => ({ icone, tom, ...r })
  const faz = (rotulo: string, link: string) => ({ acao: { rotulo, link } }), feito = (t: string) => ({ feito: t })
  switch (tipo) {
    case 'ligado': return s('sino', 'bom')
    case 'nova': return s('rota', 'neutro')
    case 'alterada': return s('repetir', 'atencao')
    case 'cancelada': return s('x', 'ruim')
    case 'inicio': return s('viagem', 'neutro')
    case 'cam': return s('viagem', 'neutro')
    case 'fim': return s('chegada', /não pagou/.test(a.titulo) ? 'ruim' : /limite|falta/.test(a.titulo) ? 'atencao' : 'bom', !adm || v?.status !== 'concluida' ? {}
      : !fretesDe(d, id).length ? faz('Informar frete', `/viagens?v=${id}&editar=1`) : d.acertos.some(x => x.viagem_id === id) ? feito('Acerto fechado') : faz('Fazer acerto', `/acertos?v=${id}`))
    case 'semfrete': return s('dinheiro', 'atencao', !v ? {} : fretesDe(d, id).length ? feito('Frete informado') : faz('Informar frete', `/viagens?v=${id}&editar=1`))
    case 'adiant': case 'frete': return s('dinheiro', 'bom')
    case 'acertopago': return s('acerto', 'bom')
    case 'acerto': { const x = d.acertos.find(y => y.viagem_id === id); return s('acerto', 'atencao', !x ? {} : x.concorda == null ? faz('Conferir acerto', `/gastos?acerto=${id}`) : feito(x.concorda ? 'Você confirmou' : 'Você discordou')) }
    case 'acertoresp': {
      const x = d.acertos.find(y => y.viagem_id === id), nao = /não concordou/.test(a.titulo)
      return s('acerto', nao ? 'ruim' : 'bom', !x || x.concorda == null ? {} : x.pago_em ? feito('Acerto quitado') : faz(x.concorda ? 'Registrar pagamento' : 'Rever acerto', `/acertos?v=${id}`))
    }
    case 'diesel': return s('combustivel', x3 === '1' ? 'ruim' : 'atencao', v?.status === 'em_andamento' || v?.status === 'planejada' ? faz('Ver postos', '/rota') : {})
    case 'caro': case 'consumo': return s('combustivel', 'atencao')
    case 'gasto': return s(!l || l.tipo === 'mecanica' ? 'mecanica' : l.tipo === 'pneus' ? 'pneus' : 'outros', 'neutro', l?.caminhao_id === null ? faz('Escolher veículo', `/pagar?g=${id}`) : {})
    case 'estranho': return s('alerta', 'atencao', !l ? {} : l.conferido ? feito('Conferido') : faz('Conferir gasto', `/pagar?g=${id}`))
    case 'prejuizo': return s('ruim', 'ruim')
    case 'conta': { const k = id.replace('.', ':'), c = contaDe(d, k); return s('conta', etapa(x3), !c ? {} : c.pago_em ? feito('Conta paga') : faz('Marcar como paga', `/pagar?p=${k}`)) }
    case 'multa': { const m = d.multas?.find(x => x.id === id), k = x2 === 'indicar' ? m?.indicacao : m?.defesa; return s('triagem', a.chave!.endsWith(':-1') ? 'ruim' : 'atencao', !m ? {} : k ? feito(k === 'dispensada' ? 'Você decidiu não fazer' : x2 === 'indicar' ? 'Motorista indicado' : 'Defesa enviada') : m.cancelada_em ? feito('Multa cancelada') : m.lancamento_id ? feito('Cobrança registrada') : faz(x2 === 'indicar' ? 'Indicar motorista' : 'Ver a multa', `/multas?m=${id}`)) }
    case 'pagar': return s('conta', 'atencao', id === hoje && !pagarHoje(d, hoje).itens.length ? feito('Tudo pago') : faz('Ver o que pagar', '/pagar?hoje=1'))
    case 'receber': { const f = d.fretes.find(x => x.id === id); return s('dinheiro', 'ruim', !f ? {} : aReceber(d, hoje).some(x => x.f.id === id) ? faz('Registrar recebimento', `/dinheiro?f=${id}`) : feito('Recebido')) }
    case 'parcela': return s('conta', 'atencao')
    case 'revisao': { const c = d.caminhoes.find(x => x.id === id), r = c && revisao(d, c); return s('mecanica', x3 === '0' ? 'ruim' : 'atencao', !r ? {} : r.proxima > Number(x2) ? feito('Revisão feita') : faz('Registrar revisão', `/frota?c=${id}`)) }
    case 'cnh': case 'tox': {
      const m = d.motoristas.find(x => x.id === id), agora = tipo === 'cnh' ? m?.cnh_validade : m?.toxicologico_validade
      return s('documento', etapa(x3), mot || !m ? {} : agora && agora > x2 ? feito('Validade atualizada') : adm ? faz('Atualizar validade', `/motoristas?m=${id}`) : m.telefone ? { acao: { rotulo: 'Avisar motorista', link: '/motoristas', falar: id } } : {})
    }
    case 'saida': return s('data', 'neutro', x3 === '0' ? iniciar() : {})
    case 'naosaiu': return s('relogio', 'atencao', mot ? iniciar() : !v ? {} : v.status !== 'planejada' ? feito(v.status === 'cancelada' ? 'Viagem cancelada' : 'Viagem iniciada') : v.data_saida > x2 ? feito('Viagem remarcada') : faz('Remarcar viagem', `/viagens?v=${id}&editar=1`))
    case 'prazo': return s('relogio', 'ruim', !v ? {} : v.status === 'concluida' ? feito('Viagem concluída') : mot ? faz('Concluir viagem', `/?km=${id}`) : d.motoristas.find(m => m.id === v.motorista_id)?.telefone ? { acao: { rotulo: 'Falar com motorista', link: `/viagens?v=${id}`, falar: v.motorista_id } } : {})
    case 'lancar': return s('outros', 'atencao', v?.status === 'em_andamento' ? faz('Lançar gasto', '/?gasto=1') : {})
    case 'tarde': return s('outros', 'atencao', v?.status === 'em_andamento' ? faz('Lançar gasto', '/?gasto=1') : {})
    case 'confira': return s('outros', /Faltou/.test(a.titulo) ? 'atencao' : 'neutro', d.acertos.some(x => x.viagem_id === id) ? feito('Acerto fechado') : v ? faz('Lançar gasto', '/?gasto=1') : {})
    case 'dia': { const h = d.obraHoras.find(x => x.id === id); return s('relogio', 'atencao', !h ? {} : h.final != null ? feito('Dia encerrado') : faz('Encerrar o dia', d.motoristas.find(m => m.id === h.motorista_id)?.dirige === false ? '/' : '/obra')) }
    case 'semgasto': return s('outros', 'atencao', !v || v.status !== 'em_andamento' ? {} : d.motoristas.find(m => m.id === v.motorista_id)?.telefone ? { acao: { rotulo: 'Falar com motorista', link: `/viagens?v=${id}`, falar: v.motorista_id } } : {})
    case 'retorno': case 'parado': { const c = tipo === 'parado' ? id : v?.caminhao_id; return s('viagem', 'atencao', !c ? {} : d.viagens.some(x => x.caminhao_id === c && (x.status === 'planejada' || (tipo === 'parado' && x.status === 'em_andamento'))) ? feito('Já tem próxima viagem') : faz('Captar frete', '/captar')) }
    case 'tanque': { const x = d.depositos.find(y => y.id === id), n = x && saldoDe(d, x); return s('combustivel', /^Compre/.test(a.titulo) ? 'ruim' : 'atencao', !x || n == null ? {} : n > x.minimo_litros * 1.5 ? feito('Tanque reabastecido') : faz('Ver depósitos', '/depositos')) }
    case 'entrada': return s('combustivel', 'atencao', d.compras.some(c => c.movimento_id === id) ? feito('Valor informado') : d.movimentos.some(m => m.id === id) ? faz('Informar valor', `/depositos?m=${id}`) : {})
    case 'bomba': case 'excesso': return s('alerta', 'ruim', d.movimentos.some(m => m.id === id) ? faz('Conferir', `/depositos?m=${id}`) : {})
    case 'oleo': { const c = d.caminhoes.find(x => x.id === id), m = d.maquinas.find(x => x.id === id), o = c ? oleosDe(d, { c }) : m ? oleosDe(d, { m }) : [], x = o.find(y => y.oleo === x2); return s('mecanica', a.chave!.endsWith(':0') ? 'ruim' : 'atencao', !x ? {} : (x.proxima ?? 0) > Number(x3) ? feito('Troca registrada') : faz('Ver óleo da frota', '/oleo')) }
    case 'acesso': return s('volante', 'neutro', faz('Ver cadastro', `/motoristas`))
    case 'copia': return s('alerta', 'ruim')
    case 'semana': return s('barras', 'neutro')
  }
  // Documento do caminhão: licenciamento, seguro, IPVA, tacógrafo
  const doc = d.documentos.find(x => x.tipo === tipo && x.caminhao_id === id)
  return tipo && id && x2 && d.caminhoes.some(c => c.id === id) ? s('documento', etapa(x3), !adm ? {} : doc && doc.validade > x2 ? feito('Validade atualizada') : faz('Atualizar validade', `/frota?c=${id}`)) : s('sino', 'neutro')

  function iniciar() { return !v ? {} : v.status === 'planejada' ? d.viagens.some(x => x.motorista_id === v.motorista_id && x.status === 'em_andamento') ? {} : faz('Iniciar viagem', `/?km=${id}`) : v.status === 'cancelada' ? feito('Viagem cancelada') : feito('Viagem iniciada') }
}
