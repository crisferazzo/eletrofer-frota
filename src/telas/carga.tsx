import { useMemo, useState } from 'react'
import { listaCargas } from '../dominio/cargas'
import { Campo, Icone, useApp } from '../ui'

/** Tipo de carga: a lista começa pelo que a empresa mais leva. Dá para digitar outra; na próxima viagem ela já aparece. */
export function TipoCarga({ v, muda }: { v: string; muda(x: string): void }) {
  const { d } = useApp(), [digita, setDigita] = useState(false), { usadas, outras } = useMemo(() => listaCargas(d.viagens), [d.viagens]), fora = v && !usadas.includes(v) && !outras.includes(v)
  return <Campo r="Tipo de carga (opcional)">{digita
    ? <div className="com-x"><input id="f-carga" value={v} maxLength={80} placeholder="Digite a carga" autoComplete="off" autoFocus onChange={e => muda(e.target.value)} /><button type="button" aria-label="Voltar para a lista" onClick={e => { e.preventDefault(); muda(''); setDigita(false) }}><Icone n="x" /></button></div>
    : <select id="f-carga" value={v} onChange={e => { if (e.target.value === '+') { muda(''); setDigita(true) } else muda(e.target.value) }}><option value="">Não informada</option>{fora && <option>{v}</option>}{usadas.length > 0 && <optgroup label="Mais usadas">{usadas.map(x => <option key={x}>{x}</option>)}</optgroup>}<optgroup label={usadas.length ? 'Outras cargas' : 'Cargas'}>{outras.map(x => <option key={x}>{x}</option>)}</optgroup><option value="+">Digitar outra…</option></select>}</Campo>
}
