import { useEffect, useRef, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom'
import { Info } from '../ajuda'
import { CaixaAvisos, ConviteAvisos } from '../avisos'
import { Avatar, Cabecalho, TopoWeb } from '../cabecalho'
import { NaoEnviados } from '../nao-enviados'
import { hoje } from '../dados/api'
import { consumoReal, provisaoKm, semCustoCaminhao, semCustoMotorista, situacao } from '../dominio/custos'
import { revisao, vencimentos } from '../dominio/dinheiro'
import { caminhoesDe, habitual } from '../dominio/dupla'
import { DOCUMENTOS, PAINEIS, PAPEIS, PAINEIS_PADRAO, type Acesso, type Caminhao, type Dados, type Documento, type Financiamento, type Motorista, type PainelId, type Pessoa, type Regime } from '../dominio/tipos'
import { Campo, Etapa, Falta, Icone, Janela, junta, Nav, Num, Seg, dt, dtAno, escreve, ler, nu, rs, rs2, useApp, useForm } from '../ui'
import { Auditoria } from './auditoria'
import { Depositos } from './deposito'
import { OleoFrota } from './oleo'
import { Acertos, Clientes, Pagar, Previsao, Receber } from './dinheiro'
import { Postos } from './diesel'
import { Mais, ROTAS_MAIS, VoltaMais } from './mais'
import { Oficinas } from './oficina'
import { CABINES, CARROCERIAS, CORES, nomeCor, type Cabine, type Carroceria } from '../dominio/veiculo'
import { Foto, Gira, Veiculo } from '../veiculo'
import { EscolheIcones } from '../icones3d'
import { docValido, formataDoc, limpaDoc } from '../dominio/ficha'
import { zap } from '../pdf'
import { Contato } from '../contato'
import { useSegurar } from '../segurar'
import { nacionais } from '../dominio/feriados'
import { Custos } from './lancar'
import { Multas } from './multas'
import { Lateral, Tabela, useLargo } from '../web'
import { Painel } from './painel'
import { Simulador } from './simular'
import { funcao, maquinaDe } from '../dominio/obras'
import { Maq } from '../maquina'
import { Maquinas } from './maquinas'
import { Obras } from './obras'
import { Viagens, nomeDe } from './viagens'

const atrasDe = (dias: number) => { const x = new Date(); x.setDate(x.getDate() - dias); return x.toLocaleDateString('sv-SE') }
const cheio = (n: number | null | undefined) => n ? escreve(n) : ''
function FormCaminhao({ c, fechar }: { c?: Caminhao; fechar(): void }) {
  const { d, s, api, fazer } = useApp(), adm = s.papel === 'admin', k = d.caminhaoCustos.find(x => x.caminhao_id === c?.id) ?? semCustoCaminhao(), at = habitual(d, c?.id) ?? ''
  const fi = d.financiamentos.find(x => x.caminhao_id === c?.id), si = fi && situacao(fi, hoje())
  const f = useForm({ placa: c?.placa ?? '', modelo: c?.modelo ?? '', ano: escreve(c?.ano), eixos: escreve(c?.eixos ?? 3), km: escreve(c?.km_atual), consumo: escreve(c?.consumo_kml), altura: escreve(c?.altura_m), largura: escreve(c?.largura_m), comprimento: escreve(c?.comprimento_m), peso: escreve(c?.peso_kg), ipva: cheio(k.ipva_anual), seguro: cheio(k.seguro_anual), outros: cheio(k.outros_anual), pneus: cheio(k.pneus_valor_jogo), vida: escreve(k.pneus_vida_km), manut: cheio(k.manutencao_km), motorista: at, finTotal: escreve(fi?.valor_total), finPagas: cheio(si?.pagas), finFaltam: escreve(si?.restantes), finVence: si?.proximo ?? fi?.proximo_vencimento ?? hoje(), tanque: escreve(c?.tanque_litros), cor: c?.cor ?? CORES[0][0], carroceria: c?.carroceria ?? 'carga_seca', cabine: c?.cabine ?? '', revCada: escreve(c?.revisao_cada_km), revUltima: escreve(c?.revisao_ultima_km), ...Object.fromEntries(DOCUMENTOS.map(([t]) => ['doc_' + t, d.documentos.find(x => x.caminhao_id === c?.id && x.tipo === t)?.validade ?? ''])) } as Record<string, string>)
  const [financiado, setFinanciado] = useState(!!fi), nPar = (ler(f.v.finPagas) || 0) + (ler(f.v.finFaltam) || 0), parc = ler(f.v.finTotal) / nPar
  const [ativo, setAtivo] = useState(c?.ativo ?? true), largo = useLargo()
  const ou0 = (k: keyof typeof f.v & string, nome: string, max?: number) => f.v[k].trim() ? f.num(k, nome, 0, max) : 0
  return <Janela titulo={c ? `Editar ${c.placa}` : 'Novo caminhão'} fechar={fechar} etapas={largo ? undefined : adm ? ['Caminhão', 'Custos', 'Detalhes'] : ['Caminhão', 'Detalhes']} antes={c ? 'principal' : 'atalho'} enviar={async () => {
    const id = c?.id ?? crypto.randomUUID(), placa = f.v.placa.toUpperCase().replace(/[^A-Z0-9]/g, ''), int = (x: number | null) => x == null ? null : Math.round(x)
    const v = junta({
      placa: () => { if (!/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(placa)) throw new Falta('f-placa', 'Use ABC1D23 ou ABC1234.', 'Placa inválida. Use ABC1D23 ou ABC1234.') },
      modelo: () => f.txt('modelo', 'Modelo'), ano: () => f.v.ano.trim() ? f.num('ano', 'Ano', 1960, 2100) : null,
      eixos: () => Math.round(f.num('eixos', 'Eixos', 2, 11)), km: () => Math.round(f.num('km', 'Km atual')), consumo: () => f.num('consumo', 'Média esperada', .5, 20),
      altura: () => f.opc('altura', 'Altura'), largura: () => f.opc('largura', 'Largura'), comprimento: () => f.opc('comprimento', 'Comprimento'), peso: () => int(f.opc('peso', 'Peso')),
      tanque: () => { const t = int(f.opc('tanque', 'Tanque')); if (t && (t < 20 || t > 3000)) throw new Falta('f-tanque', 'Confira quantos litros cabem.', 'Confira quantos litros cabem no tanque.'); return t },
      revCada: () => { const r = int(f.opc('revCada', 'Revisão a cada')); if (r && (r < 1000 || r > 200000)) throw new Falta('f-revCada', 'De 1.000 a 200.000 km.', 'A revisão deve ser a cada 1.000 a 200.000 km.'); return r },
      revUltima: () => f.v.revUltima.trim() ? int(f.num('revUltima', 'Km da última revisão')) : null,
      ipva: () => ou0('ipva', 'IPVA'), seguro: () => ou0('seguro', 'Seguro'), outros: () => ou0('outros', 'Outros fixos'), pneus: () => ou0('pneus', 'Jogo de pneus'),
      vida: () => Math.round(f.num('vida', 'Duração dos pneus', 1000)), manut: () => ou0('manut', 'Reserva de mecânica', 50),
      finTotal: () => financiado ? f.num('finTotal', 'Valor total do financiamento', 1) : 0, finPagas: () => financiado ? Math.round(ou0('finPagas', 'Parcelas já pagas', 240)) : 0,
      finFaltam: () => financiado ? Math.round(f.num('finFaltam', 'Parcelas que faltam', 0, 240)) : 0, finVence: () => financiado ? f.txt('finVence', 'Próximo vencimento') : '',
    })
    const n: Caminhao = { id, placa, modelo: v.modelo, ano: v.ano, eixos: v.eixos, km_atual: v.km, consumo_kml: v.consumo, altura_m: v.altura, largura_m: v.largura, comprimento_m: v.comprimento, peso_kg: v.peso, ativo, cor: f.v.cor, carroceria: f.v.carroceria as Carroceria, cabine: (f.v.cabine || null) as Cabine | null, tanque_litros: v.tanque, revisao_cada_km: v.revCada, revisao_ultima_km: v.revUltima }
    const docs: Documento[] = DOCUMENTOS.flatMap(([tipo]) => f.v['doc_' + tipo] ? [{ caminhao_id: id, tipo, validade: f.v['doc_' + tipo] }] : [])
    const q = { caminhao_id: id, ipva_anual: v.ipva, seguro_anual: v.seguro, outros_anual: v.outros, pneus_valor_jogo: v.pneus, pneus_vida_km: v.vida, manutencao_km: v.manut }
    const nf: Financiamento | null = financiado ? { caminhao_id: id, valor_total: v.finTotal, parcelas_pagas: v.finPagas, parcelas_restantes: v.finFaltam, proximo_vencimento: v.finVence } : null
    if (nf && !(nf.parcelas_pagas + nf.parcelas_restantes >= 1 && nf.parcelas_pagas + nf.parcelas_restantes <= 240)) throw new Falta('f-finFaltam', 'Confira o número de parcelas.', 'Confira o número de parcelas do financiamento.')
    await fazer(async () => { await api.salvarCaminhao(n, adm ? q : null, nf, docs); if (f.v.motorista !== at) await api.atribuir(id, f.v.motorista || null) }, 'Caminhão salvo')
  }}>
    <Etapa n={0}>
    <div className="duas"><Campo obr r="Placa"><input {...f.liga('placa')} autoCapitalize="characters" /></Campo><Campo obr r="Modelo"><input {...f.liga('modelo')} /></Campo><Campo r="Quem costuma dirigir" dica="Só uma sugestão: em cada viagem você escolhe o motorista. A mesma pessoa pode ficar com vários caminhões."><select {...f.liga('motorista')}><option value="">Ninguém fixo</option>{d.motoristas.filter(m => m.ativo && m.dirige !== false).map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}</select></Campo><Campo obr r="Média (km/l)" i={<Info k="consumo" />}><Num {...f.liga('consumo')} /></Campo><Campo r="Ano"><Num {...f.liga('ano')} /></Campo><Campo obr r="Eixos"><Num {...f.liga('eixos')} /></Campo><Campo obr r="Km atual"><Num {...f.liga('km')} /></Campo><Campo r="Litros no tanque" dica="Some os tanques. O app avisa se um abastecimento passar disso."><Num {...f.liga('tanque')} /></Campo></div>
    </Etapa>
    {adm && <Etapa n={1}><h3>Custos</h3><div className="duas"><Campo r="IPVA por ano"><Num {...f.liga('ipva')} rs /></Campo><Campo r="Seguro por ano"><Num {...f.liga('seguro')} rs /></Campo><Campo r="Outros fixos por ano" dica="Licenciamento, rastreador. Não inclua a parcela do financiamento."><Num {...f.liga('outros')} rs /></Campo><Campo r="Reserva de mecânica por km" i={<Info k="reserva" />}><Num {...f.liga('manut')} rs /></Campo><Campo r="Valor do jogo de pneus"><Num {...f.liga('pneus')} rs /></Campo><Campo obr r="Duração dos pneus (km)"><Num {...f.liga('vida')} /></Campo></div>
    <label className="check"><h3>Comprado com financiamento</h3><input id="financiado" type="checkbox" checked={financiado} onChange={e => setFinanciado(e.target.checked)} /></label>
    <div className={'dobra' + (financiado ? ' aberta' : '')} style={{ marginTop: financiado ? 0 : -18 }}><div className="pilha"><Campo obr r="Valor total do financiamento" dica="Some todas as parcelas do contrato, com juros."><Num {...f.liga('finTotal')} rs /></Campo><div className="duas"><Campo r="Parcelas já pagas"><Num {...f.liga('finPagas')} /></Campo><Campo obr r="Parcelas que faltam"><Num {...f.liga('finFaltam')} /></Campo></div><Campo obr r="Próximo vencimento"><input type="date" {...f.liga('finVence')} /></Campo>
      {parc > 0 && isFinite(parc) && <div className="pilha" style={{ gap: 8 }}><p><b>Parcela de {rs2(parc)}</b> por mês. Falta pagar {rs(parc * (ler(f.v.finFaltam) || 0))}.</p><div className="prop fin"><i style={{ width: (ler(f.v.finPagas) || 0) / nPar * 100 + '%' }} /></div><p className="suave p">Confira com o boleto. A cada vencimento o app conta mais uma parcela como paga.</p></div>}</div></div></Etapa>}
    <Etapa n={adm ? 2 : 1}>
    <Gira c={{ placa: f.v.placa, modelo: f.v.modelo, eixos: Math.round(ler(f.v.eixos)) || 2, cor: f.v.cor, carroceria: f.v.carroceria as Carroceria, cabine: (f.v.cabine || null) as Cabine | null }} />
    <fieldset className="cores"><legend>Cor: {nomeCor(f.v.cor)}</legend>{CORES.map(([k, n]) => <button type="button" key={k} aria-label={n} aria-pressed={f.v.cor === k} style={{ background: k }} onClick={() => f.setV(x => ({ ...x, cor: k }))} />)}<label className={CORES.some(x => x[0] === f.v.cor) ? '' : 'sim'} title="Outra cor"><input type="color" aria-label="Outra cor" value={f.v.cor} onChange={e => f.setV(x => ({ ...x, cor: e.target.value }))} /></label></fieldset>
    <div className="duas"><Campo r="Carroceria"><select {...f.liga('carroceria')}>{Object.entries(CARROCERIAS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo><Campo r="Cabine" dica="Automática usa o nome do modelo."><select {...f.liga('cabine')}><option value="">Automática</option>{Object.entries(CABINES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Campo></div>
    <h3>Vencimentos</h3><p className="suave p">O app avisa 30 dias antes, 7 dias antes e quando vencer.</p><div className="duas">{DOCUMENTOS.map(([t, nome]) => <Campo key={t} r={nome}><input type="date" {...f.liga('doc_' + t)} /></Campo>)}</div>
    <div className="duas"><Campo r="Revisão a cada (km)" i={<Info k="revisao" />}><Num {...f.liga('revCada')} /></Campo><Campo r="Km da última revisão"><Num {...f.liga('revUltima')} /></Campo></div>
    <h3>Medidas para a rota</h3><div className="duas"><Campo r="Altura (m)"><Num {...f.liga('altura')} /></Campo><Campo r="Largura (m)"><Num {...f.liga('largura')} /></Campo><Campo r="Comprimento (m)"><Num {...f.liga('comprimento')} /></Campo><Campo r="Peso carregado (kg)"><Num {...f.liga('peso')} /></Campo></div>
    <label className="check">Caminhão em operação<input type="checkbox" checked={ativo} onChange={e => setAtivo(e.target.checked)} /></label>
    </Etapa>
  </Janela>
}

/** Aberto pelo botão de uma notificação: /frota?c=id, /motoristas?m=id. */
function usePedido(k: string, abre: (id: string) => void) {
  const [ps, setPs] = useSearchParams(), id = ps.get(k)
  useEffect(() => { if (!id) return; abre(id); setPs({}, { replace: true }) }, [id]) // eslint-disable-line
}
export function Caminhoes() {
  const { d, s: eu } = useApp(), adm = eu.papel === 'admin', [ed, setEd] = useState<Caminhao | 'novo' | null>(null), de = atrasDe(90)
  usePedido('c', id => { const c = d.caminhoes.find(x => x.id === id); if (c) setEd(c) })
  return <><VoltaMais /><div className="linha entre"><h1>Caminhões</h1><button className="bt forte" onClick={() => setEd('novo')}><Icone n="mais" />Novo</button></div>
    <div className="frota entra">{d.caminhoes.map(c => {
      const ls = d.lancamentos.filter(l => l.caminhao_id === c.id), k = d.caminhaoCustos.find(x => x.caminhao_id === c.id) ?? semCustoCaminhao(), r = consumoReal(ls), at = d.atribuicoes.find(a => a.caminhao_id === c.id && !a.fim), fi = d.financiamentos.find(x => x.caminhao_id === c.id), s = fi && situacao(fi, hoje())
      const km = d.viagens.filter(v => v.caminhao_id === c.id && v.status === 'concluida' && (v.data_chegada ?? v.data_saida) >= de).reduce((x, v) => x + (v.km_final ?? 0) - (v.km_inicial ?? 0), 0), prev = km * provisaoKm(k), real = ls.filter(l => (l.tipo === 'mecanica' || l.tipo === 'pneus') && l.data >= de).reduce((x, l) => x + l.valor, 0)
      return <button className="toque" key={c.id} onClick={() => setEd(c)}>
        <span className="garagem"><Foto c={c} /><span><h3>{c.modelo}</h3><b className="chapa">{c.placa}</b><span className="suave p">{at ? nomeDe(d, at.motorista_id) : 'Sem motorista fixo'}{!c.ativo && ', fora de operação'}</span></span></span>
        <span className="trio"><span><span className="suave p">Km atual</span><br /><b className="num">{nu(c.km_atual)}</b></span><span><span className="suave p">Média km/l</span><br /><b className="num" style={{ color: r && r < c.consumo_kml * .92 ? 'var(--ruim)' : undefined }}>{nu(r ?? c.consumo_kml, 2)}</b></span>{!adm ? <span><span className="suave p">Tanque</span><br /><b className="num">{c.tanque_litros ? `${nu(c.tanque_litros)} L` : '–'}</b></span> : <span><span className="suave p">Reserva mecânica</span><br /><b className="num" style={{ color: real > prev ? 'var(--ruim)' : undefined }}>{real > prev ? 'faltou ' : 'sobra '}{rs(Math.abs(prev - real))}</b></span>}</span>
        {(x => x && <span className="p" style={{ color: x.faltam <= 0 ? 'var(--ruim)' : x.faltam <= 1000 ? 'var(--aviso)' : 'var(--suave)' }}>{x.faltam <= 0 ? `Revisão passou ${nu(-x.faltam)} km` : `Revisão em ${nu(x.faltam)} km`}</span>)(revisao(d, c))}
        {(x => x && <span className="p" style={{ color: x.data < hoje() ? 'var(--ruim)' : 'var(--aviso)' }}>{x.nome} {x.data < hoje() ? 'venceu' : 'vence'} em {dt(x.data)}</span>)(vencimentos(d).filter(x => !x.motorista && x.de === c.placa && x.data <= atrasDe(-30))[0])}
        {!adm ? null : s ? <span className="pilha" style={{ gap: 7 }}><span className="linha entre" style={{ flexWrap: 'nowrap' }}><b>{s.restantes ? `Parcela ${rs(s.parcela)}` : 'Financiamento quitado'}</b><span className="suave p">{s.pagas} de {s.total} pagas</span></span><span className="prop fin"><i style={{ width: s.pagas / s.total * 100 + '%' }} /></span>{s.proximo && <span className="suave p">Faltam {s.restantes}, {rs(s.saldo)}. Próxima em {dt(s.proximo)}</span>}</span> : <span className="suave p">Sem financiamento</span>}
      </button> })}</div>
    {!d.caminhoes.length && <p className="papel suave">Nenhum caminhão cadastrado. Comece por aqui.</p>}
    {adm && d.caminhoes.length > 0 && <div className="linha" style={{ gap: 2, flexWrap: 'nowrap' }}><p className="suave p">Reserva mecânica dos últimos 90 dias. Se faltar por vários meses, aumente a reserva por km.</p><Info k="reserva" /></div>}
    {ed && <FormCaminhao c={ed === 'novo' ? undefined : ed} fechar={() => setEd(null)} />}</>
}

function FormMotorista({ m, fechar }: { m?: Motorista; fechar(): void }) {
  const { d, s, api, fazer } = useApp(), adm = s.papel === 'admin', antes = d.acessos.find(a => a.motorista_id === m?.id)?.email ?? '', k = d.motoristaCustos.find(x => x.motorista_id === m?.id) ?? semCustoMotorista()
  const f = useForm({ nome: m?.nome ?? '', email: d.acessos.find(a => a.motorista_id === m?.id)?.email ?? '', telefone: m?.telefone ?? '', cat: m?.cnh_categoria ?? '', val: m?.cnh_validade ?? '', tox: m?.toxicologico_validade ?? '', salario: cheio(k.salario_mensal), encargos: cheio(k.encargos_pct), comissao: cheio(k.comissao_pct), diaria: cheio(k.diaria), hora: escreve(k.valor_hora || null), treino: m?.treinamento_validade ?? '' }), [faz, setFaz] = useState<'dirige' | 'opera' | 'dois'>(m?.opera ? m.dirige === false ? 'opera' : 'dois' : 'dirige'), dirige = faz !== 'opera', opera = faz !== 'dirige', [ativo, setAtivo] = useState(m?.ativo ?? true), [entra, setEntra] = useState(d.acessos.find(a => a.motorista_id === m?.id)?.ativo ?? true), [regime, setRegime] = useState<Regime>(k.regime ?? 'clt'), pj = regime === 'pj'
  const ou0 = (k: keyof typeof f.v & string, nome: string, max?: number) => f.v[k].trim() ? f.num(k, nome, 0, max) : 0
  return <Janela titulo={m ? `Editar ${m.nome.split(' ')[0]}` : 'Nova pessoa'} fechar={fechar} enviar={async () => {
    const id = m?.id ?? crypto.randomUUID(), email = f.v.email.trim().toLowerCase()
    const v = junta({
      nome: () => f.txt('nome', 'Nome'),
      email: () => {
        if (email && !/^\S+@\S+\.\S+$/.test(email)) throw new Falta('f-email', 'E-mail inválido.')
        if (d.acessos.some(a => a.email === email && a.motorista_id !== id)) throw new Falta('f-email', 'Esse e-mail já está em uso por outro cadastro.')
      },
      salario: () => adm ? ou0('salario', pj ? 'Valor mensal do contrato' : 'Salário mensal') : 0, encargos: () => adm && !pj ? ou0('encargos', 'Encargos', 200) : 0,
      comissao: () => adm ? ou0('comissao', 'Comissão', 50) : 0, diaria: () => adm ? ou0('diaria', 'Diária') : 0, hora: () => adm && opera && f.v.hora.trim() ? f.num('hora', 'Valor por hora', 0, 9999) : 0,
    })
    await fazer(() => api.salvarMotorista({ id, nome: v.nome, telefone: f.v.telefone.trim() || null, cnh_categoria: f.v.cat || null, cnh_validade: f.v.val || null, toxicologico_validade: f.v.tox || null, ativo, dirige, opera, treinamento_validade: opera && f.v.treino || null }, !adm ? null : { motorista_id: id, regime, salario_mensal: v.salario, encargos_pct: v.encargos, comissao_pct: v.comissao, diaria: v.diaria, valor_hora: v.hora }, email, ativo && entra), 'Cadastro salvo')
  }}><div className="pilha" style={{ gap: 6 }}><span className="rot">O que faz</span><Seg<'dirige' | 'opera' | 'dois'> rotulo="O que faz" v={faz} muda={setFaz} itens={[['dirige', 'Motorista'], ['opera', 'Operador'], ['dois', 'Os dois']]} /></div><div className="duas"><Campo obr r="Nome"><input {...f.liga('nome')} /></Campo><Campo r="Telefone"><input type="tel" {...f.liga('telefone')} /></Campo></div><Campo r="E-mail de acesso" dica={!adm && antes ? 'Só o administrador troca o e-mail de quem já tem acesso.' : 'A pessoa entra com este e-mail, pelo Google ou por código. Sem e-mail, não acessa o app.'}><input type="email" readOnly={!adm && !!antes} {...f.liga('email')} /></Campo>
    {opera && <Campo r="Validade do treinamento de operador (opcional)" dica="Curso ou reciclagem para operar as máquinas."><input type="date" {...f.liga('treino')} /></Campo>}
    <div className="duas"><Campo r="Categoria da CNH"><select {...f.liga('cat')}><option value="">Não informada</option>{['B', 'C', 'D', 'E'].map(x => <option key={x}>{x}</option>)}</select></Campo><Campo r="Validade da CNH"><input type="date" {...f.liga('val')} /></Campo>{dirige && <Campo r="Validade do exame toxicológico" dica="Para C, D e E, a cada 2 anos e 6 meses até os 70 anos."><input type="date" {...f.liga('tox')} /></Campo>}</div>{adm && <><h3>Quanto custa</h3><div className="com-i pilha" style={{ gap: 6 }}><span className="rot">Regime de trabalho</span><Seg<Regime> rotulo="Regime de trabalho" v={regime} muda={setRegime} itens={[['clt', 'CLT'], ['pj', 'PJ']]} /><Info k="regime" /></div><div className="duas"><Campo r={pj ? 'Valor mensal do contrato' : 'Salário mensal'} dica={pj ? 'Se ele só recebe por viagem, ponha 0.' : null}><Num {...f.liga('salario')} rs /></Campo>{!pj && <Campo r="Encargos (%)" i={<Info k="encargos" />}><Num {...f.liga('encargos')} /></Campo>}<Campo r={dirige ? 'Diária de viagem' : 'Diária em obra'}><Num {...f.liga('diaria')} rs /></Campo>{dirige && <Campo r="Comissão sobre o frete (%)" i={<Info k="comissao" />} dica="Sobre o valor bruto."><Num {...f.liga('comissao')} /></Campo>}{opera && <Campo r="Valor por hora (opcional)" dica="Só se receber por hora de máquina."><Num {...f.liga('hora')} rs /></Campo>}</div><p className="suave p">A pessoa não vê estes valores. A comissão pode mudar em cada frete.</p></>}
    <div><label className="check">Trabalha na empresa<input type="checkbox" checked={ativo} onChange={e => setAtivo(e.target.checked)} /></label>{f.v.email.trim() && <label className="check">Pode entrar no app<input type="checkbox" disabled={!ativo} checked={ativo && entra} onChange={e => setEntra(e.target.checked)} /></label>}</div></Janela>
}

export function Motoristas() {
  const { d, s, api, fazer } = useApp(), adm = s.papel === 'admin', [ed, setEd] = useState<Motorista | 'novo' | null>(null), largo = useLargo(), h = hoje(), [blq, setBlq] = useState<Motorista | null>(null)
  usePedido('m', id => { const m = d.motoristas.find(x => x.id === id); if (m) setEd(m) })
  const acesso = (m: Motorista) => d.acessos.find(a => a.motorista_id === m.id), entra = (m: Motorista) => { const a = acesso(m); return !a ? 'Sem acesso ao app' : a.ativo ? a.email : 'Acesso bloqueado' }
  const vence = (x: string | null | undefined) => x ? <span className="nq" style={{ color: x < h ? 'var(--ruim)' : x < atrasDe(-30) ? 'var(--aviso)' : undefined }}>{x < h && 'Venceu em '}{dtAno(x)}</span> : <span className="suave">Não informada</span>
  const { liga, menu } = useSegurar<Motorista>(m => {
    const a = acesso(m), troca = () => setBlq(m)
    return { titulo: m.nome, itens: [
      { icone: a && !a.ativo ? 'livre' : 'bloqueio', nome: !a ? 'Sem acesso' : a.ativo ? 'Bloquear' : 'Liberar', tom: a && !a.ativo ? 'verde' : 'vermelho', faz: a && m.ativo ? troca : undefined },
      { icone: 'enviar', nome: 'WhatsApp', tom: 'verde', faz: m.telefone ? () => { open(zap('', m.telefone), '_blank', 'noopener') } : undefined },
      { icone: 'fone', nome: 'Ligar', tom: 'laranja', faz: m.telefone ? () => { location.href = 'tel:' + m.telefone!.replace(/[^\d+]/g, '') } : undefined }] }
  })
  return <><VoltaMais /><div className="linha entre"><h1>Equipe</h1><button className="bt forte" onClick={() => setEd('novo')}><Icone n="mais" />Novo</button></div>
    {d.motoristas.length > 0 && <p className="suave p">{largo ? 'Clique com o botão direito em um nome para ligar, chamar no WhatsApp ou bloquear o acesso.' : 'Segure o dedo em um nome e deslize para bloquear o acesso.'}</p>}
    {largo ? <section className="quadro"><Tabela nome="Motoristas" xs={d.motoristas} id={m => m.id} abrir={setEd} linha={liga} vazio="Nenhum motorista cadastrado." cols={[
      { t: 'Nome', o: m => m.nome, v: m => <><b>{m.nome}</b><small>{funcao(m)}{!m.ativo && ', inativo'}</small></> }, { t: 'Costuma usar', o: m => caminhoesDe(d, m.id)[0]?.placa, v: m => m.dirige === false && maquinaDe(d, m.id) ? <Maq m={maquinaDe(d, m.id)} /> : <Caminhoezinhos m={m} /> },
      ...(adm ? [{ t: 'Regime', o: (m: Motorista) => regimeDe(d, m.id), v: (m: Motorista) => regimeDe(d, m.id) }] : []), { t: 'Telefone', v: m => <span className="nq">{m.telefone ?? '–'}</span> }, { t: 'E-mail de acesso', o: entra, v: m => acesso(m)?.ativo ? entra(m) : <span className={acesso(m) ? 'sel-bloq' : 'suave'}>{entra(m)}</span> },
      { t: 'CNH', o: m => m.cnh_validade, v: m => <>{m.cnh_categoria && <b>{m.cnh_categoria} </b>}{vence(m.cnh_validade)}</> }, { t: 'Toxicológico', o: m => m.toxicologico_validade, v: m => vence(m.toxicologico_validade) }]} /></section>
    : <section className="papel entra">{d.motoristas.map(m => { const cs = caminhoesDe(d, m.id), venc = m.cnh_validade && m.cnh_validade < h, perto = m.cnh_validade && m.cnh_validade < atrasDe(-30), a = acesso(m)
      return <div className="pessoa" key={m.id}><button className="fila cam" onClick={() => setEd(m)} {...liga(m)}>{cs[0] ? <Veiculo c={cs[0]} /> : m.dirige === false && maquinaDe(d, m.id) ? <Maq m={maquinaDe(d, m.id)} /> : <span className="suave p">{m.dirige === false ? 'Opera máquinas' : 'Sem caminhão fixo'}</span>}<div className="meio"><h3>{m.nome}{!m.ativo && ' (inativo)'}</h3><p className="suave p" style={{ overflowWrap: 'anywhere' }}>{m.telefone} {a?.ativo ? a.email : !a && 'sem acesso ao app'}{a && !a.ativo && <span className="sel-bloq">Acesso bloqueado</span>}</p>{cs.length > 1 && <p className="suave p">Também dirige {cs.slice(1).map(c => c.placa).join(', ')}</p>}{m.opera && m.dirige !== false && <p className="suave p">Também opera máquinas</p>}</div><div className="dir p">{m.dirige === false && !m.cnh_validade ? null : <>CNH {m.cnh_categoria ?? '–'}<br /></>}{perto ? <b style={{ color: venc ? 'var(--ruim)' : 'var(--aviso)' }}>{venc ? 'Vencida' : 'Vence'} {dt(m.cnh_validade!)}</b> : m.cnh_validade && <span className="suave">até {new Date(m.cnh_validade + 'T12:00').toLocaleDateString('pt-BR', { month: '2-digit', year: 'numeric' })}</span>}</div></button><Contato nome={m.nome} telefone={m.telefone} /></div> })}{!d.motoristas.length && <p className="suave">Nenhum motorista cadastrado.</p>}</section>}{ed && <FormMotorista m={ed === 'novo' ? undefined : ed} fechar={() => setEd(null)} />}{menu}{blq && acesso(blq) && <Janela titulo={acesso(blq)!.ativo ? 'Bloquear acesso' : 'Liberar acesso'} acao={acesso(blq)!.ativo ? 'Bloquear acesso' : 'Liberar acesso'} fechar={() => setBlq(null)} enviar={() => { const a = acesso(blq)!; return fazer(() => adm ? api.salvarAcesso({ ...a, ativo: !a.ativo }) : api.salvarMotorista(blq, null, a.email, !a.ativo), a.ativo ? 'Acesso bloqueado' : 'Acesso liberado') }}><p><b>{blq.nome}</b><br /><span className="suave">{acesso(blq)!.email}</span></p><p>{acesso(blq)!.ativo ? 'Essa pessoa deixa de entrar no app. Dá para liberar depois.' : 'Essa pessoa volta a entrar no app.'}</p></Janela>}</>
}
const regimeDe = (d: Dados, id: string) => d.motoristaCustos.find(c => c.motorista_id === id)?.regime === 'pj' ? 'PJ' : 'CLT'
function Caminhoezinhos({ m }: { m: Motorista }) { const { d } = useApp(), cs = caminhoesDe(d, m.id); return cs.length ? <span className="linha" style={{ gap: 14 }}>{cs.map(c => <Veiculo c={c} key={c.id} />)}</span> : <span className="suave">Nenhum fixo</span> }

function EscolhePaineis() {
  const { d, s, api, fazer } = useApp(), email = s.email.toLowerCase(), salvos = d.acessos.find(a => a.email === email)?.paineis ?? PAINEIS_PADRAO
  const [v, setV] = useState<PainelId[]>(salvos), [erro, setErro] = useState(''), fila = useRef(Promise.resolve())
  const troca = (k: PainelId) => {
    const n = v.includes(k) ? v.filter(x => x !== k) : PAINEIS.map(p => p[0]).filter(x => x === k || v.includes(x))
    if (!n.length) return setErro('Deixe pelo menos um painel ligado.')
    setErro(''); setV(n)
    fila.current = fila.current.then(() => fazer(() => api.salvarPaineis(email, n))).catch(e => { setErro(e.message); setV(salvos) }) // um de cada vez: o último toque vale
  }
  return <section className="papel"><h2>Painel inicial</h2><p className="suave p" style={{ margin: '4px 0 8px' }}>Vale só para você.</p>{PAINEIS.map(([k, n, t]) => <label className="check opc" key={k}><span><b>{n}</b><small className="suave">{t}</small></span><input type="checkbox" checked={v.includes(k)} onChange={() => troca(k)} /></label>)}{erro && <p className="erro" role="alert">{erro}</p>}</section>
}

/** Quem trabalha no escritório: administradores e atendimento. O motorista entra pelo cadastro dele. */
function Equipe({ papel, titulo, texto, incluir, dica, gente }: { papel: 'admin' | 'atendimento'; titulo: string; texto: string; incluir: string; dica: string; gente: Pessoa[] | null }) {
  const { d, s, api, fazer } = useApp(), n = useForm({ email: '' }), [erro, setErro] = useState(''), [ab, setAb] = useState(false), [troca, setTroca] = useState<{ a: Acesso; nome: string } | null>(null), [novo, setNovo] = useState(''), [muda, setMuda] = useState<{ a: Acesso; nome: string } | null>(null), eu = s.email.toLowerCase(), outro = papel === 'admin' ? 'atendimento' : 'admin'
  const eles = d.acessos.filter(a => a.papel === papel).map(a => { const p = gente?.find(x => x.email === a.email), sou = a.email === eu; return { a, sou, nome: (sou && s.nome) || p?.nome || a.email.split('@')[0], foto: (sou && s.foto) || p?.foto || undefined, falta: !!p && !p.entrou && !sou } }).sort((x, y) => +y.sou - +x.sou || +y.a.ativo - +x.a.ativo || x.nome.localeCompare(y.nome, 'pt-BR'))
  const vai = (g: () => Promise<void>) => { setErro(''); g().catch(e => setErro(e.message)) }
  return <section className="papel equipe"><div className="linha entre" style={{ flexWrap: 'nowrap' }}><h2>{titulo}</h2><button type="button" className="bt" aria-expanded={ab} onClick={() => { setAb(!ab); setErro('') }}><Icone n={ab ? 'x' : 'mais'} />{ab ? 'Cancelar' : 'Incluir'}</button></div><p className="suave p">{texto}</p>
    {ab && <form className="pilha" onSubmit={e => { e.preventDefault(); vai(async () => { const email = n.v.email.trim().toLowerCase(); if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('E-mail inválido.'); const ja = d.acessos.find(a => a.email === email); if (ja) throw new Error(`Esse e-mail já tem cadastro como ${PAPEIS[ja.papel].toLowerCase()}.`); if (papel === 'admin') return setNovo(email); await fazer(() => api.salvarAcesso({ email, papel, motorista_id: null, ativo: true }), 'Pessoa incluída'); n.setV({ email: '' }); setAb(false) }) }}><Campo obr r={incluir} dica={dica}><input type="email" autoFocus value={n.v.email} onChange={e => n.setV({ email: e.target.value })} /></Campo><button className="bt forte g">Incluir</button></form>}
    {erro && <p className="erro" role="alert">{erro}</p>}
    <ul className="gente">{eles.map(({ a, sou, nome, foto, falta }) => <li key={a.email} className={a.ativo ? undefined : 'fora'}><Avatar nome={nome} foto={foto} key={foto} /><div><b>{nome}{sou && <i>Você</i>}</b><small>{a.email.split('@')[0]}<wbr />@{a.email.split('@')[1]}</small>{(!a.ativo || falta) && <small>{a.ativo ? 'Ainda não entrou no app' : 'Sem acesso'}</small>}{!sou && a.ativo && <button type="button" className="ver" aria-label={`${outro === 'admin' ? 'Tornar administrador' : 'Tornar atendimento'}: ${nome}`} onClick={() => setTroca({ a, nome })}>{outro === 'admin' ? 'Tornar administrador' : 'Tornar atendimento'}</button>}</div>{!sou && <button type="button" className="bt txt" aria-label={`${a.ativo ? 'Remover' : 'Devolver'} acesso de ${nome}`} onClick={() => setMuda({ a, nome })}>{a.ativo ? 'Remover' : 'Devolver'}</button>}</li>)}</ul>{!eles.length && <p className="suave p">Ninguém incluído ainda.</p>}
    {troca && <Janela titulo={outro === 'admin' ? 'Tornar administrador' : 'Tornar atendimento'} acao={outro === 'admin' ? 'Tornar administrador' : 'Tornar atendimento'} fechar={() => setTroca(null)} enviar={() => fazer(() => api.salvarAcesso({ ...troca.a, papel: outro, motorista_id: null }), outro === 'admin' ? 'Agora é administrador' : 'Agora é do atendimento')}>
      <p><b>{troca.nome}</b><br /><span className="suave">{troca.a.email}</span></p>
      {outro === 'admin' ? <><p>Essa pessoa vai ver e mudar tudo: salários, comissões, custos, lucro, pagamentos e auditoria. Também poderá incluir e remover outros administradores.</p><p className="suave p">Vale quando ela abrir o app de novo. Dá para desfazer em Administradores.</p></>
        : <p>Essa pessoa deixa de ver salários, comissões, custos, lucro, pagamentos e auditoria. A mudança vale na hora no servidor; a tela dela muda quando abrir o app de novo.</p>}</Janela>}
    {novo && <Janela titulo="Incluir administrador" acao="Incluir administrador" fechar={() => setNovo('')} enviar={async () => { await fazer(() => api.salvarAcesso({ email: novo, papel: 'admin', motorista_id: null, ativo: true }), 'Administrador incluído'); n.setV({ email: '' }); setAb(false) }}>
      <p><b>{novo}</b></p><p>Quem entrar com este e-mail vai ver e mudar tudo: salários, comissões, custos, lucro, pagamentos e auditoria. Também poderá incluir e remover outros administradores.</p><p className="suave p">Confira o endereço antes de incluir.</p></Janela>}
    {muda && <Janela titulo={muda.a.ativo ? 'Remover acesso' : 'Devolver acesso'} acao={muda.a.ativo ? 'Remover acesso' : 'Devolver acesso'} fechar={() => setMuda(null)} enviar={() => fazer(() => api.salvarAcesso({ ...muda.a, ativo: !muda.a.ativo }), muda.a.ativo ? 'Acesso removido' : 'Acesso devolvido')}>
      <p><b>{muda.nome}</b><br /><span className="suave">{muda.a.email}</span></p><p>{muda.a.ativo ? 'Essa pessoa deixa de entrar no app. Dá para devolver depois.' : `Essa pessoa volta a entrar no app como ${PAPEIS[papel].toLowerCase()}.`}</p></Janela>}</section>
}

/** Vai no alto da ficha e da medição, e é quem recebe na nota promissória. */
function DadosEmpresa() {
  const { d, api, fazer } = useApp(), e = d.parametros.empresa, f = useForm({ nome: e?.nome ?? '', doc: e?.documento ? formataDoc(e.documento) : '', fone: e?.telefone ?? '', endereco: e?.endereco ?? '' }), [erro, setErro] = useState('')
  return <form className="papel pilha" onSubmit={x => { x.preventDefault(); setErro(''); (async () => { const documento = limpaDoc(f.v.doc), v = junta({ nome: () => f.txt('nome', 'Nome da empresa'), doc: () => { if (documento && !docValido(documento)) throw new Falta('f-doc', 'Confira o CNPJ.') } }); await fazer(() => api.salvarEmpresa({ nome: v.nome.slice(0, 120), documento, telefone: f.v.fone.trim().slice(0, 60), endereco: f.v.endereco.trim().slice(0, 200) }), 'Dados da empresa salvos') })().catch(y => setErro(y.message)) }}><h2>Empresa nos documentos</h2><p className="suave p">Aparece na ficha de horas, na medição e na nota promissória.</p>
    <Campo obr r="Nome da empresa"><input {...f.liga('nome')} maxLength={120} /></Campo><Campo r="CNPJ"><input {...f.liga('doc')} maxLength={20} /></Campo><Campo r="Telefone"><input {...f.liga('fone')} maxLength={60} /></Campo><Campo r="Endereço"><input {...f.liga('endereco')} maxLength={200} /></Campo>{erro && <p className="erro" role="alert">{erro}</p>}<button className="bt forte g">Salvar</button></form>
}
/** A que hora chega o aviso do que pagar e os feriados que o app não conhece sozinho. */
function AlertaPagar() {
  const { d, api, fazer } = useApp(), f = useForm({ hora: (d.parametros.alerta_pagar ?? '07:30').slice(0, 5), data: '', nome: '' }), [anual, setAnual] = useState(true), [erro, setErro] = useState(''), [certeza, setCerteza] = useState(''), ano = Number(hoje().slice(0, 4)), proximos = [...nacionais(ano), ...nacionais(ano + 1)].filter(x => x.data >= hoje()).slice(0, 5)
  const vai = (g: () => Promise<void>) => { setErro(''); g().catch(e => setErro(e.message)) }
  return <section className="papel pilha"><div className="ti"><h2>Alerta do que pagar</h2><Info k="alerta_pagar" /></div>
    <form className="pilha" onSubmit={e => { e.preventDefault(); vai(async () => { const hora = f.txt('hora', 'Hora do alerta'); if (hora < '06:00' || hora > '20:00') throw new Error('Escolha uma hora entre 6h e 20h.'); await fazer(() => api.salvarParametros({ ...d.parametros, alerta_pagar: hora }), 'Hora do alerta salva') }) }}><Campo obr r="Hora do alerta" dica="Todo dia em que houver algo a pagar. Vale para todos os administradores."><input type="time" min="06:00" max="20:00" {...f.liga('hora')} /></Campo><button className="bt forte g">Salvar</button></form>
    <h3>Feriados da cidade</h3><p className="suave p">Os nacionais já estão no app. Os próximos: {proximos.map(x => `${dt(x.data)}, ${x.nome}`).join('; ')}.</p>
    {[...d.feriados].sort((a, b) => a.data.slice(a.anual ? 5 : 0).localeCompare(b.data.slice(b.anual ? 5 : 0))).map(x => <div className="fila via" key={x.id}><div><h3 style={{ fontSize: 16 }}>{x.nome}</h3><p className="suave p">{x.anual ? `${dt(x.data)}, todo ano` : dtAno(x.data)}</p></div><button type="button" className="bt txt" style={{ color: 'var(--ruim)' }} onClick={() => certeza === x.id ? vai(() => fazer(() => api.excluirFeriado(x.id), 'Feriado apagado')) : setCerteza(x.id)}>{certeza === x.id ? 'Confirmar' : 'Apagar'}</button></div>)}
    <form className="pilha" onSubmit={e => { e.preventDefault(); vai(async () => { const nome = f.v.nome.trim(); if (!f.v.data || nome.length < 2) throw new Error('Informe a data e o nome do feriado.'); await fazer(() => api.salvarFeriado({ id: crypto.randomUUID(), data: f.v.data, nome, anual }), 'Feriado incluído'); f.setV(a => ({ ...a, data: '', nome: '' })) }) }}><div className="duas"><Campo obr r="Data"><input type="date" {...f.liga('data')} /></Campo><Campo obr r="Nome do feriado"><input {...f.liga('nome')} maxLength={80} placeholder="Ex.: Aniversário da cidade" /></Campo></div><label className="check">Todo ano, na mesma data<input type="checkbox" checked={anual} onChange={e => setAnual(e.target.checked)} /></label><button className="bt">Incluir feriado</button></form>
    {erro && <p className="erro" role="alert">{erro}</p>}</section>
}
function Ajustes() {
  const { d, s, api, fazer } = useApp(), p = d.parametros, [gente, setGente] = useState<Pessoa[] | null>(null), quantos = d.acessos.length, f = useForm({ dias: escreve(p.dias_operacao_ano), diesel: escreve(p.preco_diesel), margem: escreve(p.margem_alvo_pct) }), [erro, setErro] = useState('')
  const vai = (g: () => Promise<void>) => { setErro(''); g().catch(e => setErro(e.message)) }
  useEffect(() => { let vivo = true; api.equipe().then(x => { if (vivo) setGente(x) }).catch(() => { /* sem sinal: ficam os e-mails e as iniciais */ }); return () => { vivo = false } }, [api, quantos])
  return <><VoltaMais /><h1>Ajustes</h1>{erro && <p className="erro" role="alert">{erro}</p>}<div className="colunas"><div className="pilha"><EscolhePaineis /><section className="papel"><h2>Ícones</h2><p className="suave p" style={{ margin: '4px 0 14px' }}>Dos menus e dos botões de gasto. Vale só para você, neste aparelho.</p><EscolheIcones email={s.email} /></section></div><form className="papel pilha" onSubmit={e => { e.preventDefault(); vai(async () => fazer(() => Promise.resolve().then(() => api.salvarParametros({ ...p, ...junta({ margem_alvo_pct: () => f.num('margem', 'Margem desejada', 0, 45), dias_operacao_ano: () => Math.round(f.num('dias', 'Dias de operação', 1, 366)), preco_diesel: () => f.num('diesel', 'Preço do diesel', 1, 30) }) })), 'Ajustes salvos')) }}><h2>Regras do cálculo</h2><Campo obr r="Margem desejada (%)" dica="Abaixo disso o frete aparece como No limite." i={<Info k="margem" />}><Num {...f.liga('margem')} /></Campo><Campo obr r="Dias de operação por ano" dica="22 dias por mês dão 264." i={<Info k="dias_operacao" />}><Num {...f.liga('dias')} /></Campo><Campo obr r="Preço padrão do diesel por litro" dica="Usado nas rotas e em caminhões sem abastecimento lançado."><Num {...f.liga('diesel')} rs /></Campo><button className="bt forte g">Salvar</button></form>
    <div className="pilha"><AlertaPagar /><DadosEmpresa /><Equipe papel="atendimento" titulo={PAPEIS.atendimento} texto="Capta fretes, programa viagens e obras e cuida da frota, da equipe e dos depósitos. Vê o valor dos fretes, mas não custos, lucro, comissão, pagamentos nem acertos." incluir="E-mail da pessoa" dica="A pessoa entra com este e-mail." gente={gente} /><Equipe papel="admin" titulo="Administradores" texto="Veem e mudam tudo: salários, fretes, margens e acertos." incluir="E-mail do administrador" dica="A pessoa entra com este e-mail." gente={gente} /></div></div></>
}

export function Admin() {
  const { pathname } = useLocation(), largo = useLargo()
  return <div className="adm">{largo ? <Lateral /> : <Cabecalho />}
    {largo ? <TopoWeb /> : <Nav itens={[['/', 'Painel', 'painel'], ['/viagens', 'Serviços', 'servico', '/obras'], ['/dinheiro', 'Dinheiro', 'dinheiro', '/pagar /acertos /previsao'], ['/simular', 'Simular', 'simular'], ['/mais', 'Mais', 'menu', ROTAS_MAIS]]} />}
    <main className="miolo" key={pathname}><NaoEnviados />{pathname === '/' && <ConviteAvisos />}<Routes><Route path="/" element={<Painel />} /><Route path="/viagens" element={<Viagens />} /><Route path="/obras" element={<Obras />} /><Route path="/maquinas" element={<Maquinas abas={<VoltaMais />} />} /><Route path="/simular" element={<Simulador />} /><Route path="/mais" element={<Mais />} /><Route path="/frota" element={<Caminhoes />} /><Route path="/motoristas" element={<Motoristas />} /><Route path="/oficinas" element={<Oficinas abas={<VoltaMais />} />} /><Route path="/postos" element={<Postos abas={<VoltaMais />} />} /><Route path="/dinheiro" element={<Receber />} /><Route path="/pagar" element={<Pagar />} /><Route path="/gastos" element={<Custos />} /><Route path="/multas" element={<Multas />} /><Route path="/acertos" element={<Acertos />} /><Route path="/previsao" element={<Previsao />} /><Route path="/clientes" element={<Clientes />} /><Route path="/depositos" element={<Depositos abas={<VoltaMais />} />} /><Route path="/oleo" element={<OleoFrota abas={<VoltaMais />} />} /><Route path="/auditoria" element={<Auditoria />} /><Route path="/ajustes" element={<Ajustes />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes></main><CaixaAvisos /></div>
}
