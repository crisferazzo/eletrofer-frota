import { useState, type ReactNode } from 'react'
import { Info } from '../ajuda'
import { MAQUINAS, nomeMaquina } from '../dominio/maquinas'
import { aberta } from '../dominio/obras'
import type { Dados, Maquina } from '../dominio/tipos'
import { DesenhoMaquina, Maq } from '../maquina'
import { Campo, Icone, Janela, Num, escreve, nu, rs2, useApp, useForm } from '../ui'
import { Tabela, useLargo } from '../web'

const onde = (d: Dados, m: Maquina) => { const os = d.obras.filter(o => aberta(o) && d.obraItens.some(i => i.obra_id === o.id && i.maquina_id === m.id)); return (os.find(o => o.status === 'em_andamento') ?? os[0])?.nome }
const valorDe = (d: Dados, id: string) => Number(d.maquinaValores.find(v => v.maquina_id === id)?.valor_hora ?? 0)

export function FormMaquina({ m, fechar }: { m?: Maquina; fechar(): void }) {
  const { d, api, fazer } = useApp(), [ativo, setAtivo] = useState(m?.ativo ?? true)
  const f = useForm({ tipo: m?.tipo ?? 'retroescavadeira', modelo: m?.modelo ?? '', ident: m?.identificacao ?? '', ano: escreve(m?.ano), horimetro: escreve(m?.horimetro ?? 0), consumo: escreve(m?.consumo_lh), valor: escreve(m ? valorDe(d, m.id) : null) })
  return <Janela titulo={m ? `Editar ${m.modelo}` : 'Nova máquina'} fechar={fechar} enviar={async () => {
    const id = m?.id ?? crypto.randomUUID()
    const n: Maquina = { id, tipo: f.v.tipo, modelo: f.txt('modelo', 'Marca e modelo').slice(0, 80), identificacao: f.v.ident.trim().slice(0, 40) || null, ano: f.v.ano.trim() ? Math.round(f.num('ano', 'Ano', 1950, 2100)) : null, horimetro: Math.round(f.num('horimetro', 'Horímetro atual', 0, 999999) * 10) / 10, consumo_lh: f.v.consumo.trim() ? f.num('consumo', 'Consumo', .1, 900) : null, ativo }
    await fazer(() => api.salvarMaquina(n, f.v.valor.trim() ? f.num('valor', 'Valor da hora', 0, 99999) : 0), 'Máquina salva')
  }}>
    <DesenhoMaquina tipo={f.v.tipo} classe="grande" />
    <Campo r="Tipo de máquina"><select {...f.liga('tipo')}>{Object.entries(MAQUINAS).map(([k, x]) => <option key={k} value={k}>{x.nome}</option>)}</select></Campo>
    <div className="duas"><Campo r="Marca e modelo"><input {...f.liga('modelo')} maxLength={80} placeholder="Ex.: Case 580N" /></Campo><Campo r="Placa, frota ou série (opcional)"><input {...f.liga('ident')} maxLength={40} /></Campo>
      <Campo r="Horímetro atual" i={<Info k="horimetro" />} dica="Depois, segue as leituras do operador."><Num {...f.liga('horimetro')} /></Campo><Campo r="Valor da hora" dica="Já vem preenchido nas obras novas."><Num {...f.liga('valor')} rs /></Campo>
      <Campo r="Diesel por hora (litros, opcional)"><Num {...f.liga('consumo')} /></Campo><Campo r="Ano (opcional)"><Num {...f.liga('ano')} /></Campo></div>
    <label className="check">Máquina em operação<input type="checkbox" checked={ativo} onChange={e => setAtivo(e.target.checked)} /></label>
  </Janela>
}

export function Maquinas({ abas }: { abas: ReactNode }) {
  const { d } = useApp(), largo = useLargo(), [ed, setEd] = useState<Maquina | 'nova' | null>(null), ms = [...d.maquinas].sort((a, b) => +b.ativo - +a.ativo || nomeMaquina(a.tipo).localeCompare(nomeMaquina(b.tipo), 'pt-BR') || a.modelo.localeCompare(b.modelo, 'pt-BR'))
  return <>{abas}<div className="linha entre"><h1>Máquinas</h1><button className="bt forte" onClick={() => setEd('nova')}><Icone n="mais" />Nova</button></div>
    {largo && ms.length > 0 ? <section className="quadro"><Tabela nome="Máquinas" xs={ms} id={m => m.id} abrir={setEd} vazio="" cols={[
      { t: 'Máquina', v: m => <Maq m={m} /> }, { t: 'Tipo', o: m => nomeMaquina(m.tipo), v: m => <><b>{nomeMaquina(m.tipo)}</b><small>{m.modelo}{m.ano && `, ${m.ano}`}</small></> }, { t: 'Agora', o: m => onde(d, m), v: m => m.ativo ? onde(d, m) ?? <span className="suave">Livre</span> : <span className="suave">Fora de operação</span> },
      { t: 'Horímetro', dir: true, o: m => m.horimetro, v: m => `${nu(m.horimetro, 1)} h` }, { t: 'Valor da hora', dir: true, o: m => valorDe(d, m.id), v: m => valorDe(d, m.id) ? rs2(valorDe(d, m.id)) : '–' }]} /></section>
      : ms.length > 0 && <section className="papel entra">{ms.map(m => <button type="button" className="fila cam" key={m.id} onClick={() => setEd(m)}><Maq m={m} /><div className="meio"><h3>{nomeMaquina(m.tipo)}</h3><p className="suave p">{m.modelo}</p><p className="suave p">{m.ativo ? onde(d, m) ?? 'Livre' : 'Fora de operação'}</p></div><div className="dir"><b className="num">{nu(m.horimetro, 1)} h</b>{valorDe(d, m.id) > 0 && <p className="suave p">{rs2(valorDe(d, m.id))} por hora</p>}</div></button>)}</section>}
    {!ms.length && <p className="papel suave">Nenhuma máquina cadastrada. Inclua a primeira para poder criar obras.</p>}
    {ed && <FormMaquina m={ed === 'nova' ? undefined : ed} fechar={() => setEd(null)} />}</>
}
