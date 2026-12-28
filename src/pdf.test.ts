import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { largura, pdf, zap } from './pdf'

it('gera um PDF válido, com acentos e parênteses', () => {
  const b = pdf('ELETROFER', [{ t: 'titulo', e: 'Acerto da viagem 168' }, { t: 'sub', e: 'Fechado em 25/12/2026' }, { t: 'espaco', n: 12 }, { t: 'texto', e: 'Motorista', d: 'João (Gonçalves) da Conceição' }, { t: 'texto', e: 'Trajeto', d: 'Curitiba, PR a São José dos Pinhais, PR' }, { t: 'risco' }, { t: 'texto', e: 'Comissão', d: 'R$\u00a0141,00' }, { t: 'texto', e: 'Adiantamentos', d: '- R$ 500,00' }, { t: 'risco' }, { t: 'total', e: 'Motorista recebe', d: 'R$ 1.563,81' }, { t: 'texto', e: 'Conferido e confirmado por João Gonçalves da Conceição no aplicativo, em 25/12/2026, 14:30, depois de olhar cada um dos comprovantes.' }, { t: 'assina', e: 'João' }])
  const s = Buffer.from(b).toString('latin1'); if (process.env.PDF) writeFileSync(process.env.PDF, b)
  expect(s.startsWith('%PDF-1.4')).toBe(true); expect(s).toContain('João \\(Gonçalves\\)'); expect(s.trimEnd().endsWith('%%EOF')).toBe(true)
  // A tabela de posições aponta para o começo de cada objeto
  const x = Number(/startxref\n(\d+)/.exec(s)![1]); expect(s.slice(x, x + 4)).toBe('xref'); s.slice(x).match(/\d{10} 00000 n/g)!.forEach((l, i) => expect(s.slice(Number(l.slice(0, 10))).startsWith(`${i + 1} 0 obj`)).toBe(true))
  expect(Number(/Length (\d+)/.exec(s)![1])).toBe(s.indexOf('\nendstream') - s.indexOf('stream\n') - 7)
  expect(largura('0000', 10)).toBeCloseTo(22.24); expect(largura('R$\u00a01', 10, true)).toBeCloseTo(21.12)
})
it('link do WhatsApp aceita telefone brasileiro e funciona sem número', () => {
  expect(zap('Olá & tchau', '(41) 99999-0000')).toBe('https://wa.me/5541999990000?text=Ol%C3%A1%20%26%20tchau'); expect(zap('x', null)).toBe('https://wa.me/?text=x'); expect(zap('x', '+55 41 99999-0000')).toMatch('wa.me/5541999990000?')
})
it('documento longo vira várias páginas, e a assinatura entra como desenho', () => {
  const s = Buffer.from(pdf('ELETROFER', [...Array.from({ length: 90 }, (_, i) => ({ t: 'sub' as const, e: 'Dia ' + i, d: '8,0 h' })), { t: 'traco', d: 'M0 0L600 220' }, { t: 'assina', e: 'Paulo' }])).toString('latin1')
  expect(s).toContain('/Count 3'); expect(s.match(/ELETROFER/g)).toHaveLength(3); expect(s).toMatch(/56\.0 [\d.]+ m 254\.0 [\d.]+ l S/)
  const x = Number(/startxref\n(\d+)/.exec(s)![1]); s.slice(x).match(/\d{10} 00000 n/g)!.forEach((l, i) => expect(s.slice(Number(l.slice(0, 10))).startsWith(`${i + 1} 0 obj`)).toBe(true))
})
