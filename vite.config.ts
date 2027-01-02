import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * O que a página pode carregar. Se um dia entrar código estranho, ele não roda nem manda dados para fora.
 * Endereço novo (mapa, foto, servidor) precisa entrar aqui. Vai em <meta> para valer em qualquer hospedagem.
 */
const politica = (supabase: string): Plugin => ({
  name: 'politica-de-conteudo', apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', injectTo: 'head-prepend', attrs: { 'http-equiv': 'Content-Security-Policy', content: [
    "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self'", "manifest-src 'self'", "worker-src 'self'",
    `img-src 'self' data: blob: https://tile.openstreetmap.org https://lh3.googleusercontent.com ${supabase}`, `connect-src 'self' ${supabase}`, "base-uri 'none'", "form-action 'self'",
  ].map(x => x.trim()).join('; ') } }],
})

export default defineConfig(({ mode }) => ({
  base: './',
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist' },
  plugins: [react(), politica(mode === 'demo' ? '' : new URL(loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_URL || 'http://localhost').origin), VitePWA({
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
      navigateFallbackDenylist: [/^\/suporte(?:[/?]|$)/, /^\/cdn-cgi\//], // a página de suporte e as do Cloudflare moram no mesmo endereço e não são telas do app
      globPatterns: ['**/*.{js,css,html,svg,woff2}'], globIgnores: ['suporte/**', '404.html'],
      importScripts: ['avisos-sw.js'], // notificações com o app fechado
      // Foto do cabeçalho também sem sinal
      runtimeCaching: [{ urlPattern: /^https:\/\/lh3\.googleusercontent\.com\//, handler: 'CacheFirst', options: { cacheName: 'foto', expiration: { maxEntries: 4, maxAgeSeconds: 30 * 86400 }, cacheableResponse: { statuses: [0, 200] } } },
        // Ícones 3D: só baixa o estilo que a pessoa escolheu, e ele fica guardado para uso sem sinal
        { urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.endsWith('.webp'), handler: 'CacheFirst', options: { cacheName: 'icones', expiration: { maxEntries: 24 }, cacheableResponse: { statuses: [200] } } },
        // Pedaços do mapa já vistos: aparecem sem sinal e não pesam no servidor do OpenStreetMap
        { urlPattern: /^https:\/\/tile\.openstreetmap\.org\//, handler: 'CacheFirst', options: { cacheName: 'mapa', expiration: { maxEntries: 500, maxAgeSeconds: 30 * 86400, purgeOnQuotaError: true }, cacheableResponse: { statuses: [200] } } }],
    },
  })],
}))
