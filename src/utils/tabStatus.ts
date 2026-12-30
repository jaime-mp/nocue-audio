/**
 * Updates browser tab title & draws a dynamic SVG battery favicon so users
 * can monitor headset battery at a glance from a pinned or background tab.
 */

const DEFAULT_TITLE = 'NoCUE Audio — WebHID Configurator for Corsair Headsets';
let lastStatusKey = '';

export function updateDynamicTabStatus(
  connected: boolean,
  percent: number | null,
  charging: boolean | null
): void {
  const safePercent =
    typeof percent === 'number' && Number.isFinite(percent)
      ? Math.max(0, Math.min(100, Math.round(percent)))
      : null;

  const key = `${connected}|${safePercent ?? 'null'}|${charging ?? 'null'}`;
  if (key === lastStatusKey) return;
  lastStatusKey = key;

  if (!connected || safePercent === null) {
    document.title = DEFAULT_TITLE;
    setFaviconHref('./favicon.png');
    return;
  }

  const bolt = charging ? '⚡ ' : '';
  document.title = `${bolt}${safePercent}% · NoCUE Audio`;

  const color = charging
    ? '#F5E027'
    : safePercent <= 15
      ? '#EF4444'
      : safePercent <= 30
        ? '#F59E0B'
        : '#22C55E';

  const label = safePercent >= 100 ? '100' : String(safePercent);
  const fontSize = safePercent >= 100 ? 22 : 27;
  const arcLen = Math.round((safePercent / 100) * 163);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <rect width="64" height="64" rx="14" fill="#0B0B0D"/>
    <circle cx="32" cy="32" r="26" fill="none" stroke="#23232A" stroke-width="5"/>
    <circle cx="32" cy="32" r="26" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${arcLen} 164" transform="rotate(-90 32 32)"/>
    <text x="32" y="40" text-anchor="middle" fill="#F4F4F6" font-family="monospace" font-weight="700" font-size="${fontSize}">${label}</text>
  </svg>`;

  const encoded = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  setFaviconHref(encoded);
}

function setFaviconHref(href: string): void {
  let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.type = href.startsWith('data:image/svg+xml') ? 'image/svg+xml' : 'image/png';
  link.href = href;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  return Notification.requestPermission();
}

export function sendBatteryNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    new Notification(title, {
      body,
      icon: './icon-192.png',
      tag: 'nocue-battery-alert',
    });
  } catch {
    // Ignore restricted notification environments
  }
}
