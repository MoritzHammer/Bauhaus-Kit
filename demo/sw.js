// Nur für die Tests, die Demo selbst läuft ohne Service Worker.
importScripts('/kit/js/sw-core.js');
kitServiceWorker({ version: 'demo', shell: [], push: true });
