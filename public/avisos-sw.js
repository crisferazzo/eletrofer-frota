// Somado ao service worker do app (vite.config.ts). Roda com o app fechado.
// O botão aparece no Android e no computador. No iPhone, tocar na notificação leva ao mesmo lugar.
const mostrar = (titulo, corpo, tag, link, acao) => self.registration.showNotification(titulo, { body: corpo, tag, icon: 'icon-192.png', badge: 'icon-aviso.png', lang: 'pt-BR', data: { link }, ...(acao && { actions: [{ action: 'abrir', title: acao }] }) })
const janelas = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => cs.filter(c => c.url.startsWith(self.registration.scope)))

self.addEventListener('push', e => {
  let a = {}
  try { a = e.data.json() } catch { /* mensagem vazia: mostra o texto padrão */ }
  e.waitUntil(Promise.all([
    mostrar(a.titulo || 'Eletrofer Frota', a.corpo || 'Abra o app para ver.', a.tag, a.link || '/', a.acao),
    a.n && self.navigator.setAppBadge ? self.navigator.setAppBadge(a.n).catch(() => {}) : null,
    janelas().then(cs => cs.forEach(c => c.postMessage({ aviso: true }))),
  ]))
})

self.addEventListener('notificationclick', e => {
  e.notification.close()
  const link = e.notification.data?.link || '/'
  e.waitUntil(janelas().then(cs => {
    if (!cs.length) return self.clients.openWindow(self.registration.scope + '#' + link)
    cs[0].postMessage({ ir: link })
    return cs[0].focus()
  }))
})

// O Android chama isto quando a internet volta, mesmo com o app fechado.
self.addEventListener('sync', e => { if (e.tag === 'enviar-fila') e.waitUntil(lembrar()) })
const pendentes = () => new Promise(ok => {
  const r = indexedDB.open('eletrofer-frota')
  r.onupgradeneeded = () => r.transaction.abort() // o banco é criado pelo app, nunca aqui
  r.onerror = () => ok(0)
  r.onsuccess = () => {
    try { const q = r.result.transaction('fila').objectStore('fila').getAll(); q.onsuccess = () => { r.result.close(); ok(q.result.filter(i => !i.erro).length) }; q.onerror = () => ok(0) } catch { ok(0) }
  }
})
async function lembrar() {
  if ((await janelas()).length) await new Promise(r => setTimeout(r, 15000)) // aberto, o app envia sozinho; dá tempo antes de incomodar
  const n = await pendentes()
  if (n) await mostrar('O sinal voltou', n === 1 ? 'Abra o app para enviar 1 registro guardado.' : `Abra o app para enviar ${n} registros guardados.`, 'fila', '/').catch(() => {})
}
