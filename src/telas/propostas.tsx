import { useState } from 'react'
import { hoje } from '../dados/api'
import { cidade, diasAte } from '../dominio/dinheiro'
import type { PropostaSalva } from '../dominio/tipos'
import { Icone, Janela, dt, escreve, rs, rs2, useApp } from '../ui'
import { PropostaJ } from './simular'
import { FormViagem } from './viagens'

/** Aberta: ainda não virou viagem, ou a viagem foi cancelada. */
const aberta = (p: PropostaSalva, vs: { id: string; status: string }[]) => !p.viagem_id || vs.find(v => v.id === p.viagem_id)?.status === 'cancelada'

/** Propostas enviadas que ainda não viraram viagem. Somem da lista quando não há nenhuma. */
export function Propostas() {
  const { d, api, fazer } = useApp(), h = hoje(), [ab, setAb] = useState<string | null>(null), [tela, setTela] = useState<{ p: PropostaSalva; o: 'reenviar' | 'viagem' } | null>(null), [certeza, setCerteza] = useState(false), [n, setN] = useState(4)
  const xs = d.propostas.filter(p => aberta(p, d.viagens)), p = xs.find(x => x.id === ab)
  const cliente = (x: PropostaSalva) => d.clientes.find(c => c.id === x.cliente_id)
  const prazo = (x: PropostaSalva) => x.valida_ate < h ? <span style={{ color: 'var(--ruim)' }}>venceu em {dt(x.valida_ate)}</span> : <>vale até {dt(x.valida_ate)}</>
  const abre = (o: 'reenviar' | 'viagem') => { setTela({ p: p!, o }); setAb(null) }
  const t = tela?.p, c = t && cliente(t), item = c ? { id: c.id, nome: c.nome } : null, cam = d.caminhoes.find(x => x.id === t?.caminhao_id && x.ativo), mot = d.atribuicoes.find(a => a.caminhao_id === cam?.id && !a.fim)?.motorista_id
  return <>{xs.length > 0 && <section className="papel entra apoio"><h2>Propostas em aberto</h2>
    {xs.slice(0, n).map(x => <button type="button" className="fila via" key={x.id} onClick={() => { setAb(x.id); setCerteza(false) }}><div><h3>{cliente(x)?.nome ?? cidade(x.destino)}</h3><p className="suave p">{cidade(x.origem)} a {cidade(x.destino)}, {prazo(x)}</p></div><b className="num dir">{rs(x.frete)}</b></button>)}
    {xs.length > n && <button type="button" className="bt" onClick={() => setN(n + 10)}>Mostrar mais</button>}</section>}
    {p && <Janela titulo="Proposta" fechar={() => setAb(null)}>
      <table><tbody><tr><td>Cliente</td><td className="dir">{cliente(p)?.nome ?? 'Não informado'}</td></tr><tr><td>Trajeto</td><td className="dir">{cidade(p.origem)} a {cidade(p.destino)}</td></tr>{p.dados.carga && <tr><td>Carga</td><td className="dir">{p.dados.carga}</td></tr>}<tr><td>Frete</td><td className="dir num">{rs2(p.frete)}</td></tr><tr><td>Validade</td><td className="dir">{prazo(p)}</td></tr></tbody></table>
      {p.dados.piso_falta > 0 && <p className="nota forte">O valor estava {rs2(p.dados.piso_falta)} abaixo do piso da ANTT.</p>}
      <button type="button" className="bt forte g" onClick={() => abre('viagem')}><Icone n="viagem" />Virar viagem</button>
      <div className="acoes-l"><button type="button" className="bt" onClick={() => abre('reenviar')}><Icone n="enviar" />Ver e reenviar</button><button type="button" className="bt txt" style={{ color: 'var(--ruim)' }} onClick={() => certeza ? void fazer(() => api.excluirProposta(p.id), 'Proposta apagada').then(() => setAb(null), () => { /* o aviso já apareceu */ }) : setCerteza(true)}>{certeza ? 'Apagar mesmo?' : 'Apagar'}</button></div></Janela>}
    {t && tela.o === 'reenviar' && <PropostaJ p={{ cliente: item, origem: t.origem, destino: t.destino, carga: t.dados.carga, dias: t.dados.dias, frete: t.frete, vale: t.dados.vale }} envio={{ id: t.id, caminhao: t.caminhao_id, km: t.dados.km, vazio: t.dados.vazio, pedagio: t.dados.pedagio, pisoFalta: t.dados.piso_falta, antes: { ...t.dados, validade: t.valida_ate < h ? 7 : Math.max(1, diasAte(h, t.valida_ate)) } }} aviso={t.valida_ate < h ? 'Esta proposta venceu. Confira o valor antes de reenviar.' : ''} fechar={() => setTela(null)} />}
    {t && tela.o === 'viagem' && <FormViagem cliente={item} base={{ proposta: t.id, ...(cam ? { caminhao: cam.id, ...(mot ? { motorista: mot } : {}) } : {}), origem: t.origem, destino: t.destino, carga: t.dados.carga, frete: escreve(t.frete), vale: t.dados.vale ? escreve(t.dados.vale) : '', ...(t.dados.km ? { km: escreve(t.dados.km), vazio: escreve(t.dados.vazio), dias: escreve(t.dados.dias || 1) } : {}), ...(t.dados.pedagio ? { pedagio: escreve(t.dados.pedagio) } : {}), ...(t.dados.saida >= h ? { data: t.dados.saida } : {}) }} fechar={() => setTela(null)} />}</>
}
