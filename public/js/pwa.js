// Install-as-an-app: registers the service worker and runs the Install button.
//  - Chrome, Edge and Android show the browser's own install prompt.
//  - iPhone, iPad, Safari and Firefox have no prompt, so we show short, accurate steps instead.

const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches ||
  matchMedia('(display-mode: window-controls-overlay)').matches ||
  navigator.standalone === true;

function platform() {
  const ua = navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) return 'ios';
  if (/firefox|fxios/i.test(ua) && !/seamonkey/i.test(ua)) return /android/i.test(ua) ? 'android-firefox' : 'firefox';
  if (/android/i.test(ua)) return 'android';
  if (/edg\//i.test(ua)) return 'edge';
  if (/chrome|chromium|crios/i.test(ua)) return 'chrome';
  if (/safari/i.test(ua)) return 'safari';
  return 'other';
}

const HELP = {
  ios: {
    title: 'Add Lumen to your Home Screen',
    steps: ['Tap the <b>Share</b> button (the square with an arrow) in Safari’s toolbar.', 'Scroll down and choose <b>Add to Home Screen</b>.', 'Tap <b>Add</b>. Lumen appears as an app icon.'],
    note: 'On iPhone and iPad this works from Safari. In another browser, open Lumen in Safari first.',
  },
  android: {
    title: 'Install Lumen on your phone',
    steps: ['Open the browser menu (<b>⋮</b>).', 'Choose <b>Install app</b> or <b>Add to Home screen</b>.', 'Confirm. Lumen appears with your other apps.'],
  },
  'android-firefox': {
    title: 'Install Lumen on your phone',
    steps: ['Open the Firefox menu (<b>⋮</b>).', 'Choose <b>Install</b>.', 'Confirm. Lumen appears with your other apps.'],
  },
  chrome: {
    title: 'Install Lumen on your computer',
    steps: ['Look for the <b>install icon</b> at the right end of the address bar, or open the menu (<b>⋮</b>).', 'Choose <b>Install Lumen…</b> (under “Cast, save and share”).', 'Click <b>Install</b>. Lumen opens in its own window.'],
    note: 'No install option? You may already have it installed, or the browser is waiting a moment after your first visit.',
  },
  edge: {
    title: 'Install Lumen on your computer',
    steps: ['Open the menu (<b>…</b>) and choose <b>Apps</b>.', 'Choose <b>Install this site as an app</b>.', 'Click <b>Install</b>. Lumen opens in its own window.'],
  },
  safari: {
    title: 'Add Lumen to your Dock',
    steps: ['In the menu bar choose <b>File</b>.', 'Choose <b>Add to Dock…</b>.', 'Click <b>Add</b>. Lumen opens in its own window.'],
    note: 'Needs Safari 17 or newer.',
  },
  firefox: {
    title: 'Your browser can’t install apps',
    steps: ['Firefox on computers doesn’t support installing web apps.', 'Open Lumen in <b>Chrome</b> or <b>Edge</b> and use the Install button there.'],
  },
  other: {
    title: 'Install Lumen',
    steps: ['Open your browser’s menu and look for <b>Install app</b> or <b>Add to Home screen</b>.', 'If there isn’t one, open Lumen in Chrome, Edge or Safari.'],
  },
};

export function initPwa({ toast }) {
  const btn = document.getElementById('btnInstall');
  const ov = document.getElementById('installOv');
  const body = document.getElementById('installBody');
  let deferred = null;

  // ---- service worker ----
  const secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && secure) {
    let hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('Service worker failed', e));
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // A new version took over while the app was open: say so, but never reload mid-song.
      if (hadController) toast('Lumen was updated. Reload to use the latest version.', 6500);
      hadController = true;
    });
  }

  // ---- install button ----
  const refresh = () => {
    document.body.classList.toggle('standalone', isStandalone());
    if (btn) btn.hidden = isStandalone();
  };
  refresh();
  matchMedia('(display-mode: standalone)').addEventListener?.('change', refresh);

  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // keep the event so our own button can use it
    deferred = e;
    btn?.classList.add('attn'); // a gentle ring: this browser can install right now
    btn?.setAttribute('title', 'Install Lumen as an app (I)');
  });
  addEventListener('appinstalled', () => {
    deferred = null;
    closeHelp();
    refresh();
    toast('Lumen is installed. Find it with your other apps.', 5000);
  });

  function openHelp() {
    const h = HELP[platform()] || HELP.other;
    body.innerHTML = `<h2>${h.title}</h2>
      <p class="lead">Lumen gets its own icon and window, starts faster and keeps working when you open it offline. Spotify and lyrics still need an internet connection.</p>
      <ol class="steps">${h.steps.map((s) => `<li>${s}</li>`).join('')}</ol>
      ${h.note ? `<p class="fine">${h.note}</p>` : ''}
      <div class="row"><button class="primary" id="installClose">Got it</button></div>`;
    ov.hidden = false;
    document.getElementById('installClose').addEventListener('click', closeHelp);
    document.getElementById('installClose').focus();
  }
  function closeHelp() {
    ov.hidden = true;
  }
  ov?.addEventListener('click', (e) => e.target === ov && closeHelp());

  async function install() {
    if (isStandalone()) return toast('Lumen is already running as an app.');
    if (!deferred) return openHelp();
    const ev = deferred;
    deferred = null;
    btn?.classList.remove('attn');
    ev.prompt();
    const { outcome } = await ev.userChoice;
    if (outcome === 'accepted') toast('Installing Lumen…');
  }
  btn?.addEventListener('click', install);

  addEventListener('offline', () => toast('You’re offline. Lumen reconnects to Spotify when you’re back.', 5000));
  addEventListener('online', () => toast('Back online.', 2500));

  return { install, isOpen: () => ov && !ov.hidden, close: closeHelp };
}
