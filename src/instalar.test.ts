import { expect, it } from 'vitest'
import { modoDe } from './instalar'

it('reconhece o celular e o navegador', () => {
  const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)', and = 'Mozilla/5.0 (Linux; Android 16; K'
  expect(modoDe(ios + ' Version/18.5 Mobile/15E148 Safari/604.1', 5)).toBe('ios')
  expect(modoDe(ios + ' CriOS/140.0.0.0 Mobile/15E148 Safari/604.1', 5)).toBe('ios')
  expect(modoDe(ios + ' Mobile/15E148', 5)).toBe('ios-outro')
  expect(modoDe(ios + ' Mobile/15E148 Instagram 390.0 Safari/604.1', 5)).toBe('ios-outro')
  expect(modoDe(and + ') AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36', 5)).toBe('android')
  expect(modoDe(and + '; wv) AppleWebKit/537.36 Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36', 5)).toBe('android-outro')
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15'
  expect(modoDe(mac, 5)).toBe('ios'); expect(modoDe(mac, 0)).toBeNull()
  expect(modoDe('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36', 10)).toBeNull()
})
