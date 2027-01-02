import { useState, type ReactNode } from 'react'
import { Info, T } from '../ajuda'
import { OLEOS, mapaOleo, oleosDe, type LinhaOleo, type VeiculoOleo } from '../dominio/oleo'
import type { Oleo, PlanoOleo } from '../dominio/tipos'
import { hoje } from '../dados/api'
import { Maq, rotuloMaq } from '../maquina'
import { Obr, Campo, Janela, junta, Falta, Num, dt, escreve, nu, useApp, useForm } from '../ui'
import { Veiculo } from '../veiculo'

/** Quais óleos foram trocados. Pode marcar mais de um. */
export const EscolheOleos = ({ v, muda }: { v: Oleo[]; muda(x: Oleo[]): void }) => <fieldset className="oleos"><legend>Qual óleo foi trocado?<Obr /></legend>{OLEOS.map(([k, n]) => <label className="check" key={k}>{n}<input type="checkbox" checked={v.includes(k)} onChange={() => muda(OLEOS.map(o => o[0]).filter(o => o === k ? !v.includes(o) : v.includes(o)))} /></label>)}</fieldset>

const COR: Record<LinhaOleo['situacao'], string> = { passou: 'var(--ruim)', perto: 'var(--aviso)', em_dia: 'var(--bom)', sem_registro: 'var(--suave)', sem_intervalo: 'var(--suave)' }
const diz = (l: LinhaOleo, un: string) => l.situacao === 'sem_registro' ? 'Sem registro' : l.situacao === 'sem_intervalo' ? l.rodou != null ? `Há ${nu(l.rodou)} ${un}` : 'Sem intervalo' : l.situacao === 'passou' ? `Passou ${nu(-l.faltam!)} ${un}` : `Faltam ${nu(l.faltam!)} ${un}`

function Plano({ v, fechar }: { v: VeiculoOleo; fechar(): void }) {
  const { d, api, fazer } = useApp(), x = v.c ?? v.m!, un = v.c ? 'km' : 'horas', atual = oleosDe(d, v), ts = d.trocas.filter(t => (v.c ? t.caminhao_id : t.maquina_id) === x.id).sort((a, b) => b.data.localeCompare(a.data))
  const f = useForm(Object.fromEntries(OLEOS.flatMap(([k]) => [[k + 'cada', escreve(x.oleo?.[k]?.cada)], [k + 'ultima', escreve(x.oleo?.[k]?.ultima)], [k + 'em', x.oleo?.[k]?.em ?? '']])) as Record<string, string>)
  return <Janela titulo={`Óleo: ${v.c ? v.c.placa : rotuloMaq(v.m)}`} fechar={fechar} enviar={async () => {
    const c = junta(Object.fromEntries(OLEOS.flatMap(([k, n]): [string, () => unknown][] => [
      [k + 'cada', () => f.v[k + 'cada'].trim() ? Math.round(f.num(k + 'cada', `${n}: trocar a cada`, v.c ? 1000 : 10, 500000)) : null],
      [k + 'ultima', () => f.v[k + 'ultima'].trim() ? Math.round(f.num(k + 'ultima', `${n}: última troca`, 0, 9999999)) : null],
      [k + 'em', () => { const em = f.v[k + 'em'] || null; if (em && em > hoje()) throw new Falta(`f-${k}em`, 'A data não pode ser no futuro.', 'A data da troca não pode ser no futuro.'); return em }],
    ])))
    const p: PlanoOleo = {}
    for (const [k] of OLEOS) {
      const cada = c[k + 'cada'] as number | null, ultima = c[k + 'ultima'] as number | null, em = c[k + 'em'] as string | null
      if (cada || ultima != null || em) p[k] = { cada, ultima, em }
    }
    await fazer(() => api.salvarOleo(v.c ? 'caminhao' : 'maquina', x.id, p), 'Plano de óleo salvo')
  }}><p className="suave p">Agora com {nu(v.c ? v.c.km_atual : v.m!.horimetro, v.c ? 0 : 1)} {un}. As trocas lançadas por quem dirige ou opera entram sozinhas. Preencha a última só se ela foi antes do app.</p>
    {OLEOS.map(([k, n], i) => <section key={k} className="pilha" style={{ gap: 10 }}><div className="linha entre"><h3>{n}</h3><span className="p" style={{ color: COR[atual[i].situacao] }}>{diz(atual[i], un)}</span></div><div className="duas"><Campo r={`Trocar a cada (${un})`}><Num {...f.liga(k + 'cada')} /></Campo><Campo r={`Última troca (${un})`}><Num {...f.liga(k + 'ultima')} /></Campo><Campo r="Data da última"><input type="date" max={hoje()} {...f.liga(k + 'em')} /></Campo></div></section>)}
    <section><h3>Trocas lançadas</h3>{ts.slice(0, 30).map(t => <div className="fila via" key={t.id}><div>{OLEOS.filter(o => t.oleos.includes(o[0])).map(o => o[1].replace('Óleo de ', '')).join(', ')}<p className="suave p">{dt(t.data)}</p></div><span className="num">{t.marca != null ? `${nu(Number(t.marca))} ${un}` : '–'}</span></div>)}{!ts.length && <p className="suave p">Nenhuma ainda.</p>}</section></Janela>
}

/** Cada veículo da frota e os três óleos: o que está vencido, o que está perto e o que nunca foi registrado. */
export function OleoFrota({ abas }: { abas: ReactNode }) {
  const { d } = useApp(), xs = mapaOleo(d), [ed, setEd] = useState<string | null>(null), v = xs.find(x => (x.v.c ?? x.v.m!).id === ed)?.v, conta = (s: LinhaOleo['situacao']) => xs.flatMap(x => x.l).filter(l => l.situacao === s).length, passou = conta('passou'), perto = conta('perto'), sem = conta('sem_registro')
  return <>{abas}<T k="oleo" t="Troca de óleo" /><p>{[passou && `${passou} ${passou === 1 ? 'troca passou' : 'trocas passaram'} do prazo`, perto && `${perto} ${perto === 1 ? 'está perto' : 'estão perto'}`, sem && `${sem} sem registro`].filter(Boolean).join(', ') || 'Tudo em dia.'}{(passou || perto || sem) ? '.' : ''}</p>
    <section className="papel entra mapa-oleo">{xs.map(({ v, l }) => { const x = v.c ?? v.m!, un = v.c ? 'km' : 'h'; return <button type="button" className="fila" key={x.id} onClick={() => setEd(x.id)}>{v.c ? <Veiculo c={v.c} /> : <Maq m={v.m} />}<div className="tres">{l.map(o => <span key={o.oleo}><small className="suave">{o.nome.replace('Óleo de ', '').replace(/^./, c => c.toUpperCase())}</small><b className="num" style={{ color: COR[o.situacao] }}>{diz(o, un)}</b>{o.em && <small className="suave">{dt(o.em)}</small>}</span>)}</div></button> })}{!xs.length && <p className="suave">Nenhum veículo cadastrado.</p>}</section>
    <div className="linha" style={{ gap: 2 }}><p className="suave p">Toque em um veículo para dizer de quanto em quanto troca.</p><Info k="oleo" /></div>{v && <Plano key={ed} v={v} fechar={() => setEd(null)} />}</>
}
