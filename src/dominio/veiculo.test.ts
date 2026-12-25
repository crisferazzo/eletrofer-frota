import { expect, it } from 'vitest'
import { cabineDe, chaveDe, nomeCor, visualDe, type Cabine } from './veiculo'

it('reconhece a cabine pelos nomes que se usam no Brasil', () => {
  const casos: [string, Cabine][] = [['Volvo FH 460', 'alta'], ['VOLVO FH540', 'alta'], ['Scania R450', 'alta'], ['Scania R 440', 'alta'], ['Mercedes Actros 2651', 'alta'], ['MB Axor 2544', 'alta'], ['Iveco S-Way 480', 'alta'], ['DAF XF 530', 'alta'], ['VW Meteor 29.520', 'alta'],
    ['VW Constellation 24.280', 'media'], ['Mercedes Atego 2430', 'media'], ['Ford Cargo 2429', 'media'], ['VW 24.250', 'media'], ['Volvo VM 270', 'media'], ['Iveco Tector 240E28', 'media'],
    ['VW Delivery 11.180', 'leve'], ['Mercedes Accelo 1016', 'leve'], ['MB 710', 'leve'], ['Iveco Daily 35S14', 'leve'], ['Ford Cargo 816', 'leve'], ['Hyundai HR', 'leve'],
    ['Mercedes 1620', 'bicuda'], ['MB L 1113', 'bicuda'], ['MB LS 1634', 'bicuda'], ['Volvo NL 12 360', 'bicuda'], ['Ford F-14000', 'bicuda']]
  for (const [m, c] of casos) expect(cabineDe(m, 3), m).toBe(c)
  expect(cabineDe('Caminhão novo', 6)).toBe('alta'); expect(cabineDe('Caminhão novo', 2)).toBe('media')
})
it('sem cor nem carroceria, desenha branco e carga seca; a escolha do cadastro vale mais que o nome', () => {
  const c = { modelo: 'Volvo FH 460', eixos: 5, placa: 'x' }
  expect(visualDe(c)).toMatchObject({ cabine: 'alta', carroceria: 'carga_seca', cor: '#f4f5f6' }); expect(visualDe({ ...c, cabine: 'media' }).cabine).toBe('media'); expect(nomeCor(null)).toBe('Branco'); expect(nomeCor('#123456')).toBe('Outra cor')
  expect(chaveDe(visualDe(c))).not.toBe(chaveDe(visualDe({ ...c, cor: '#c3161c' })))
})
