import { useState } from 'react'
import { Info } from '../ajuda'
import { semCustoMotorista } from '../dominio/custos'
import { simularObra } from '../dominio/simular-obra'
import { Maq, rotuloMaq } from '../maquina'
import { Campo, Num, Selo, Valor, escreve, ler, nu, rs, rs2, useApp, useForm } from '../ui'
import { FormObra } from './obras'

const CUSTOS = [['diesel', 'Diesel'], ['operador', 'Operador'], ['desgaste', 'Manutenção e desgaste'], ['transporte', 'Levar e buscar a máquina'], ['outros', 'Outros gastos']] as const
/** Quanto cobrar pela hora de uma máquina, antes de aceitar a obra. */
export function SimularObra() {
  const { d } = useApp(), ms = d.maquinas.filter(m => m.ativo && !m.rascunho), ops = d.motoristas.filter(m => m.ativo && m.opera), valorDe = (id: string) => { const v = Number(d.maquinaValores.find(x => x.maquina_id === id)?.valor_hora ?? 0); return v ? escreve(v) : '' }
  const f = useForm({ maquina: ms[0]?.id ?? '', operador: ops[0]?.id ?? '', horas: '40', dias: '5', valor: ms[0] ? valorDe(ms[0].id) : '', minimo: '', transporte: '', custoT: '', outros: '' }), [cliente, setCliente] = useState(false), [criar, setCriar] = useState(false), z = (k: keyof typeof f.v) => Math.max(0, ler(f.v[k]) || 0), m = ms.find(x => x.id === f.v.maquina)
  if (!m) return <p className="papel suave">Cadastre uma máquina em Máquinas para simular.</p>
  const r = simularObra({ maquina: m, operador: d.motoristaCustos.find(c => c.motorista_id === f.v.operador) ?? semCustoMotorista(), reserva: Number(d.maquinaCustos.find(x => x.maquina_id === m.id)?.reserva_hora ?? 0), parametros: d.parametros, horas: z('horas'), dias: z('dias'), valorHora: z('valor'), minimo: z('minimo'), transporte: z('transporte'), custoTransporte: z('custoT'), outros: z('outros'), dieselCliente: cliente })
  return <div className="grade sim"><section className="papel pilha">
    <div className="linha entre"><div><p className="suave">{r.lucro < 0 ? 'Prejuízo de' : 'Sobra'}</p><p className="num" style={{ fontSize: 48, fontWeight: 700, color: r.lucro < 0 ? 'var(--ruim)' : undefined }}>{r.veredito ? <Valor n={Math.abs(r.lucro)} /> : '–'}</p></div>{r.veredito ? <Selo v={r.veredito} previsto /> : <span className="selo neutro">Informe horas e valor</span>}</div>
    <div className="linha entre"><div><p className="suave p">Hora mínima, sem lucro</p><b className="num" style={{ fontSize: 26 }}>{rs2(r.horaMinima)}</b></div><div><p className="suave p">Para margem de {nu(d.parametros.margem_alvo_pct)}%</p><b className="num" style={{ fontSize: 26 }}>{rs2(r.horaAlvo)}</b></div></div>
    <table><tbody><tr><td>{nu(r.cobradas, 1)} horas cobradas{z('transporte') > 0 && ' e transporte'}</td><td className="dir num"><b>{rs(r.receita)}</b></td></tr>{CUSTOS.map(([k, n]) => r.custos[k] > 0 && <tr key={k}><td>{n}</td><td className="dir num">−{rs(r.custos[k])}</td></tr>)}<tr><td><b>{r.lucro < 0 ? 'Falta' : 'Sobra'}</b></td><td className="dir num"><b>{rs(Math.abs(r.lucro))}</b></td></tr></tbody></table>
    {(r.faltaConsumo || r.faltaReserva) && <p className="nota">Falta no cadastro da máquina: {[r.faltaConsumo && 'litros por hora', r.faltaReserva && 'reserva por hora'].filter(Boolean).join(' e ')}. Sem isso, o lucro parece maior do que é.</p>}
    <div className="acoes-l"><button type="button" className="bt forte" onClick={() => setCriar(true)}>Criar obra</button></div></section>
    <section className="papel pilha"><div className="linha"><Maq m={m} /><div style={{ flex: '1 1 200px' }}><Campo r="Máquina"><select value={f.v.maquina} onChange={e => f.setV(a => ({ ...a, maquina: e.target.value, valor: valorDe(e.target.value) || a.valor }))}>{ms.map(x => <option key={x.id} value={x.id}>{rotuloMaq(x)}</option>)}</select></Campo></div></div>
      <Campo r="Operador"><select {...f.liga('operador')}><option value="">Sem operador (custo zero)</option>{ops.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></Campo>
      <div className="duas"><Campo r="Valor da hora"><Num {...f.liga('valor')} rs /></Campo><Campo r="Horas de trabalho"><Num {...f.liga('horas')} /></Campo><Campo r="Dias na obra"><Num {...f.liga('dias')} /></Campo><Campo r="Mínimo de horas" i={<Info k="minimo_horas" />}><Num {...f.liga('minimo')} placeholder="Sem mínimo" /></Campo>
        <Campo r="Transporte cobrado"><Num {...f.liga('transporte')} rs /></Campo><Campo r="Custo do transporte" dica="Prancha, diesel e pedágio."><Num {...f.liga('custoT')} rs /></Campo><Campo r="Outros gastos"><Num {...f.liga('outros')} rs /></Campo></div>
      <label className="check">O cliente fornece o diesel<input type="checkbox" checked={cliente} onChange={e => setCliente(e.target.checked)} /></label></section>
    <button type="button" className="barra-sim" onClick={e => e.currentTarget.parentElement!.firstElementChild!.scrollIntoView({ behavior: 'smooth', block: 'start' })}><span>{r.veredito ? <>{r.lucro < 0 ? 'Prejuízo' : 'Sobra'} <b className="num">{rs(Math.abs(r.lucro))}</b></> : 'Informe horas e valor'}</span><span className="dir">hora mínima <b className="num">{rs2(r.horaMinima)}</b></span></button>
    {criar && <FormObra base={{ maquina: m.id, operador: f.v.operador, valor: f.v.valor, minimo: f.v.minimo, transporte: f.v.transporte, diesel: cliente }} fechar={() => setCriar(false)} />}</div>
}
