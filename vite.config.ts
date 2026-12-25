import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => ({
  base: './',
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist' },
  plugins: [react(), VitePWA({
    disable: mode === 'demo',
    registerType: 'autoUpdate',
    injectRegister: null, // quem registra é prepararSemSinal, que tenta de novo se falhar
    includeAssets: ['*.svg', 'apple-touch-icon.png'],
    manifest: {
      name: 'Eletrofer Frota', short_name: 'Frota', description: 'Gestão de custos da frota Eletrofer Máquinas', lang: 'pt-BR',
      theme_color: '#000000', background_color: '#000000', display: 'standalone', start_url: './', scope: './',
      icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
    },
    workbox: {
      skipWaiting: true, clientsClaim: true,
      globPatterns: ['**/*.{js,css,html,svg,woff2}'],
      importScripts: ['avisos-sw.js'], // notificações com o app fechado
      // Foto do cabeçalho também sem sinal
      runtimeCaching: [{ urlPattern: /^https:\/\/lh3\.googleusercontent\.com\//, handler: 'CacheFirst', options: { cacheName: 'foto', expiration: { maxEntries: 4, maxAgeSeconds: 30 * 86400 }, cacheableResponse: { statuses: [0, 200] } } },
        // Pedaços do mapa já vistos: aparecem sem sinal e não pesam no servidor do OpenStreetMap
        { urlPattern: /^https:\/\/tile\.openstreetmap\.org\//, handler: 'CacheFirst', options: { cacheName: 'mapa', expiration: { maxEntries: 500, maxAgeSeconds: 30 * 86400, purgeOnQuotaError: true }, cacheableResponse: { statuses: [200] } } }],
    },
  })],
}))
