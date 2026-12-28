import { MAQUINAS, nomeMaquina } from './dominio/maquinas'
import type { Maquina } from './dominio/tipos'

/* Desenho da máquina, montado por partes: base, cabine, ferramenta da frente e de trás. */
const AMARELO = '#f2b705', OURO = '#c98f00', FERRO = '#3a3a40', PRETO = '#232327', VIDRO = '#a9cfe3', ACO = '#8b8f97'
const Roda = ({ x, r = 11, y = 62 }: { x: number; r?: number; y?: number }) => <><circle cx={x} cy={y + 11 - r} r={r} fill={PRETO} /><circle cx={x} cy={y + 11 - r} r={r * .45} fill={AMARELO} /></>
const Braco = ({ martelo }: { martelo?: boolean }) => <><path d="M66 44L84 15L107 33" fill="none" stroke={OURO} strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" /><path d="M72 40L83 22" stroke={ACO} strokeWidth="2.500" /><path d="M107 33V50" stroke={AMARELO} strokeWidth="5" strokeLinecap="round" />{martelo ? <path d="M103 49h8v11l-4 13-4-13z" fill={FERRO} /> : <path d="M99 49h12l2 9q-6 9-15 6z" fill={FERRO} />}</>

export function DesenhoMaquina({ tipo, classe = '' }: { tipo: string; classe?: string }) {
  const m = MAQUINAS[tipo] ?? MAQUINAS.outra, mini = m.porte === 'mini', alto = m.base === 'esteira' ? 57 : m.base === 'fixa' ? 64 : 58
  return <span className={'foto3d ' + classe}><svg className="maq" viewBox="0 0 120 80" role="img" aria-label={m.nome}>
    <ellipse cx="58" cy="75" rx="48" ry="3" fill="#0002" />
    <g transform={mini ? 'translate(12 15) scale(.8)' : undefined}>
      {m.tras === 'braco' && <><path d="M32 46L16 22L8 44" fill="none" stroke={OURO} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" /><path d="M2 43h11l-1 9q-6 5-11 0z" fill={FERRO} /></>}
      {m.tras === 'ripper' && <path d="M26 50H12V64l-3 7" fill="none" stroke={FERRO} strokeWidth="5" strokeLinejoin="round" />}
      {m.base === 'esteira' && <><rect x="20" y="56" width="66" height="18" rx="9" fill={PRETO} />{[30, 42, 53, 64, 76].map(x => <circle key={x} cx={x} cy="65" r="4.500" fill={FERRO} stroke={ACO} strokeWidth="1.200" />)}</>}
      {m.base === 'fixa' && <><path d="M26 64h62v4H26z" fill={FERRO} /><Roda x={40} r={7} /><Roda x={72} r={7} /></>}
      {m.base === 'caminhao' && <><path d="M6 58h84v6H6z" fill={FERRO} /><path d="M88 62V30q0-3 3-3h13q3 0 4 3l5 15q1 2 1 4v13z" fill={AMARELO} /><path d="M95 44V33h9l4 11z" fill={VIDRO} /><path d="M88 58h26v4H88z" fill={OURO} />
        {m.frente === 'lanca' && <><path d="M8 52h66v6H8z" fill={OURO} /><path d="M80 58V26L34 12" fill="none" stroke={OURO} strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" /><path d="M34 13v22" stroke={FERRO} strokeWidth="1.800" /><path d="M34 35q5 0 4 4t-6 2" fill="none" stroke={FERRO} strokeWidth="2.500" /></>}
        {m.frente === 'prancha' && <><path d="M4 54h80v5H4z" fill={OURO} /><path d="M4 54L0 68" stroke={FERRO} strokeWidth="4" strokeLinecap="round" /></>}
        {m.frente === 'cacamba' && <><path d="M10 57L4 28h78v29z" fill={OURO} />{[22, 38, 54, 70].map(x => <path key={x} d={`M${x} 30v26`} stroke={AMARELO} strokeWidth="3" />)}</>}
        {m.frente === 'tanque' && <><rect x="6" y="28" width="76" height="30" rx="14" fill={ACO} /><path d="M30 28v30M58 28v30" stroke={FERRO} strokeWidth="1.500" /><path d="M38 24h12v5H38z" fill={FERRO} /></>}
        <Roda x={20} r={9} /><Roda x={41} r={9} /><Roda x={99} r={9} /></>}
      {/* corpo e cabine */}
      {m.base !== 'caminhao' && <><path d={`M22 ${alto}V44q0-4 4-4h32l6 4h18q5 0 5 5v${alto - 49}z`} fill={AMARELO} /><path d={`M22 ${alto - 5}h65v5H22z`} fill={OURO} /></>}
      {m.base !== 'fixa' && m.base !== 'caminhao' && <><path d="M36 40V21q0-3 3-3h17q3 0 4 3l5 21z" fill={PRETO} /><path d="M40 38V24q0-2 2-2h12q2 0 2.500 2L60 38z" fill={VIDRO} /></>}
      {m.base === 'fixa' && [32, 40, 48, 56].map(x => <path key={x} d={`M${x} 47v9`} stroke={PRETO} strokeWidth="3" />)}
      {m.base === 'pneus' && <><Roda x={36} r={13} /><Roda x={76} r={tipo === 'trator_agricola' ? 8 : 12} /></>}
      {m.base === 'rolo' && <><Roda x={34} r={13} /><path d="M72 50h16v8" stroke={OURO} strokeWidth="4" fill="none" /><circle cx="86" cy="59" r="14" fill={ACO} /><circle cx="86" cy="59" r="5" fill={FERRO} />{tipo === 'rolo_pe_carneiro' && [0, 45, 90, 135, 180, 225, 270, 315].map(a => <rect key={a} x="84" y="42" width="4" height="5" fill={FERRO} transform={`rotate(${a} 86 59)`} />)}</>}
      {m.frente === 'braco' && <Braco />}{m.frente === 'martelo' && <Braco martelo />}
      {m.frente === 'concha' && <><path d="M66 42L98 57" stroke={OURO} strokeWidth="6" strokeLinecap="round" /><path d="M94 47q-2 22 18 24l-5-6q-3-8-1-18z" fill={FERRO} /></>}
      {m.frente === 'lamina' && <><path d="M72 60h26" stroke={OURO} strokeWidth="5" /><path d="M98 44q-7 15 1 29l5-1q-7-13 0-27z" fill={FERRO} /></>}
      {m.frente === 'garfo' && <><path d="M42 40L98 24" stroke={OURO} strokeWidth="8" strokeLinecap="round" /><path d="M98 22v24h17" fill="none" stroke={FERRO} strokeWidth="4" /></>}
      {m.frente === 'lanca' && m.base !== 'caminhao' && <><path d="M46 42L106 8" stroke={OURO} strokeWidth="7" strokeLinecap="round" /><path d="M106 9v33" stroke={FERRO} strokeWidth="1.800" />{mini ? <path d="M96 10h20v-9H96z" fill={FERRO} /> : <path d="M106 42q6 0 5 5t-7 3" fill="none" stroke={FERRO} strokeWidth="3" />}</>}
      {m.frente === 'broca' && <><path d="M82 48L100 40" stroke={OURO} strokeWidth="6" /><path d="M96 4h8v62h-8z" fill={OURO} /><path d="M100 30v38l-3-3m3 8l3-5" stroke={FERRO} strokeWidth="4" fill="none" /></>}
    </g></svg></span>
}
/** A máquina numa lista: o desenho e, menor, a placa ou o número. */
export const Maq = ({ m, classe }: { m?: Pick<Maquina, 'tipo' | 'identificacao'>; classe?: string }) => <span className={'veiculo ' + (classe ?? '')}><DesenhoMaquina tipo={m?.tipo ?? 'outra'} />{m?.identificacao && <b className="chapa">{m.identificacao}</b>}</span>
export const rotuloMaq = (m?: Maquina) => m ? [nomeMaquina(m.tipo), m.modelo, m.identificacao].filter(Boolean).join(', ') : 'Máquina'
