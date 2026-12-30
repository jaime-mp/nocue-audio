import {
  CORSAIR_VID,
  type HeadsetCapabilities,
  type HeadsetModel,
  type HeadsetSeries,
} from './types';

const VIRTUOSO_WIRELESS_CAPS: HeadsetCapabilities = {
  battery: true,
  chargingState: true,
  batteryVoltage: true,
  brightness: true,
  rgbLogo: true,
  rgbMicLed: true,
  rgbBatteryLed: true,
  sleepTimer: true,
  powerSaving: true,
  sidetone: 'probe',
  voicePrompts: 'software-only',
  hardwareEq: false,
};

const VIRTUOSO_WIRED_CAPS: HeadsetCapabilities = {
  ...VIRTUOSO_WIRELESS_CAPS,
  battery: true,
  chargingState: true,
  sleepTimer: true,
};

const VIRTUOSO_XT_CAPS: HeadsetCapabilities = {
  ...VIRTUOSO_WIRELESS_CAPS,
  sidetone: 'hid',
};

const HS_BRAGI_CAPS: HeadsetCapabilities = {
  battery: true,
  chargingState: true,
  batteryVoltage: false,
  brightness: true,
  rgbLogo: false,
  rgbMicLed: false,
  rgbBatteryLed: false,
  sleepTimer: true,
  powerSaving: false,
  sidetone: 'hid',
  voicePrompts: 'software-only',
  hardwareEq: false,
};

const VOID_V2W_CAPS: HeadsetCapabilities = {
  battery: true,
  chargingState: true,
  batteryVoltage: false,
  brightness: false,
  rgbLogo: false,
  rgbMicLed: false,
  rgbBatteryLed: false,
  sleepTimer: true,
  powerSaving: false,
  sidetone: 'hid',
  voicePrompts: 'software-only',
  hardwareEq: false,
};

const VOID_LEGACY_CAPS: HeadsetCapabilities = {
  battery: true,
  chargingState: true,
  batteryVoltage: false,
  brightness: true,
  rgbLogo: false,
  rgbMicLed: false,
  rgbBatteryLed: false,
  sleepTimer: false,
  powerSaving: false,
  sidetone: 'os-mixer',
  voicePrompts: 'hid',
  hardwareEq: false,
};

export const HEADSET_REGISTRY: readonly HeadsetModel[] = [
  // ── Corsair Virtuoso (Primary verified targets) ─────────────────────
  {
    id: 'virtuoso-rgb-wireless-v1',
    name: 'Corsair Virtuoso RGB Wireless (Active Dongle)',
    series: 'Virtuoso',
    pid: 0x0a42,
    connectionMode: 'wireless',
    protocol: 'virtuoso-bragi',
    status: 'Verified',
    usagePage: 0xff42,
    usage: 0x0001,
    capabilities: VIRTUOSO_WIRELESS_CAPS,
    notes: 'Live-verified Slipstream dongle PID when headset is powered on (MI_04 COL01 UsagePage 0xFF42).',
  },
  {
    id: 'virtuoso-rgb-wireless-v2',
    name: 'Corsair Virtuoso RGB Wireless (Standby / v2 Dongle)',
    series: 'Virtuoso',
    pid: 0x0a4a,
    connectionMode: 'wireless',
    protocol: 'virtuoso-bragi',
    status: 'Verified',
    usagePage: 0xff42,
    usage: 0x0001,
    capabilities: VIRTUOSO_WIRELESS_CAPS,
    notes: 'Live-verified Slipstream dongle PID in standby/multipoint mode (COL02 UsagePage 0xFF42).',
  },
  {
    id: 'virtuoso-rgb-wired',
    name: 'Corsair Virtuoso RGB (USB Wired)',
    series: 'Virtuoso',
    pid: 0x0a41,
    connectionMode: 'wired',
    protocol: 'virtuoso-bragi',
    status: 'Verified',
    usagePage: 0xff42,
    usage: 0x0001,
    capabilities: VIRTUOSO_WIRED_CAPS,
    notes: 'Direct USB wired mode for Corsair Virtuoso RGB.',
  },

  // ── Corsair Virtuoso family (Experimental — community validation) ───
  {
    id: 'virtuoso-se-wireless',
    name: 'Corsair Virtuoso SE Wireless',
    series: 'Virtuoso',
    pid: 0x0a3e,
    connectionMode: 'wireless',
    protocol: 'virtuoso-bragi',
    status: 'Experimental',
    usagePage: 0xff42,
    usage: 0x0001,
    capabilities: VIRTUOSO_WIRELESS_CAPS,
  },
  {
    id: 'virtuoso-se-wired',
    name: 'Corsair Virtuoso SE (USB Wired)',
    series: 'Virtuoso',
    pid: 0x0a3d,
    connectionMode: 'wired',
    protocol: 'virtuoso-bragi',
    status: 'Experimental',
    usagePage: 0xff42,
    usage: 0x0001,
    capabilities: VIRTUOSO_WIRED_CAPS,
  },
  {
    id: 'virtuoso-se-v2-wired',
    name: 'Corsair Virtuoso SE v2 (USB Wired)',
    series: 'Virtuoso',
    pid: 0x0a49,
    connectionMode: 'wired',
    protocol: 'virtuoso-bragi',
    status: 'Experimental',
    usagePage: 0xff42,
    usage: 0x0001,
    capabilities: VIRTUOSO_WIRED_CAPS,
  },
  {
    id: 'virtuoso-rgb-wireless-alt',
    name: 'Corsair Virtuoso RGB Wireless (Rev A)',
    series: 'Virtuoso',
    pid: 0x0a3f,
    connectionMode: 'wireless',
    protocol: 'virtuoso-bragi',
    status: 'Experimental',
    usagePage: 0xff42,
    usage: 0x0001,
    capabilities: VIRTUOSO_WIRELESS_CAPS,
  },
  {
    id: 'virtuoso-white-wireless',
    name: 'Corsair Virtuoso White Wireless',
    series: 'Virtuoso',
    pid: 0x0a46,
    connectionMode: 'wireless',
    protocol: 'virtuoso-bragi',
    status: 'Experimental',
    usagePage: 0xff42,
    usage: 0x0001,
    capabilities: VIRTUOSO_WIRELESS_CAPS,
  },
  {
    id: 'virtuoso-white-wired',
    name: 'Corsair Virtuoso White (USB Wired)',
    series: 'Virtuoso',
    pid: 0x0a45,
    connectionMode: 'wired',
    protocol: 'virtuoso-bragi',
    status: 'Experimental',
    usagePage: 0xff42,
    usage: 0x0001,
    capabilities: VIRTUOSO_WIRED_CAPS,
  },
  {
    id: 'virtuoso-xt-wireless',
    name: 'Corsair Virtuoso XT Wireless',
    series: 'Virtuoso',
    pid: 0x0a64,
    connectionMode: 'wireless',
    protocol: 'virtuoso-bragi',
    status: 'Experimental',
    usagePage: 0xff42,
    usage: 0x0001,
    capabilities: VIRTUOSO_XT_CAPS,
  },
  {
    id: 'virtuoso-xt-wired',
    name: 'Corsair Virtuoso XT (USB Wired)',
    series: 'Virtuoso',
    pid: 0x0a62,
    connectionMode: 'wired',
    protocol: 'virtuoso-bragi',
    status: 'Experimental',
    usagePage: 0xff42,
    usage: 0x0001,
    capabilities: VIRTUOSO_XT_CAPS,
  },
  {
    id: 'virtuoso-hifi-wireless',
    name: 'Corsair Virtuoso Hi-Fi Wireless',
    series: 'Virtuoso',
    pid: 0x0a63,
    connectionMode: 'wireless',
    protocol: 'virtuoso-bragi',
    status: 'Experimental',
    usagePage: 0xff42,
    usage: 0x0001,
    capabilities: VIRTUOSO_WIRELESS_CAPS,
  },
  {
    id: 'virtuoso-max-wireless',
    name: 'Corsair Virtuoso MAX Wireless',
    series: 'Virtuoso',
    pid: 0x2a02,
    connectionMode: 'wireless',
    protocol: 'void-v2w',
    status: 'Experimental',
    usagePage: 0xff42,
    usage: 0x0001,
    capabilities: VOID_V2W_CAPS,
  },

  // ── Corsair HS Series (Experimental) ────────────────────────────────
  {
    id: 'hs80-max-wireless',
    name: 'Corsair HS80 MAX Wireless',
    series: 'HS',
    pid: 0x0a97,
    connectionMode: 'wireless',
    protocol: 'hs-bragi',
    status: 'Experimental',
    usagePage: 0xff42,
    usage: 0x0001,
    capabilities: HS_BRAGI_CAPS,
  },
  {
    id: 'hs70-pro-wireless',
    name: 'Corsair HS70 Pro Wireless',
    series: 'HS',
    pid: 0x0a4f,
    connectionMode: 'wireless',
    protocol: 'void-legacy',
    status: 'Experimental',
    usagePage: 0xffc5,
    usage: 0x0001,
    capabilities: VOID_LEGACY_CAPS,
  },
  {
    id: 'hs70-wireless',
    name: 'Corsair HS70 Wireless',
    series: 'HS',
    pid: 0x0a38,
    connectionMode: 'wireless',
    protocol: 'void-legacy',
    status: 'Experimental',
    usagePage: 0xffc5,
    usage: 0x0001,
    capabilities: VOID_LEGACY_CAPS,
  },

  // ── Corsair VOID Series (Experimental) ──────────────────────────────
  {
    id: 'void-wireless-v2',
    name: 'Corsair VOID Wireless v2',
    series: 'VOID',
    pid: 0x2a08,
    connectionMode: 'wireless',
    protocol: 'void-v2w',
    status: 'Experimental',
    usagePage: 0xff42,
    usage: 0x0001,
    capabilities: VOID_V2W_CAPS,
  },
  {
    id: 'void-elite-wireless',
    name: 'Corsair VOID RGB Elite Wireless',
    series: 'VOID',
    pid: 0x0a55,
    connectionMode: 'wireless',
    protocol: 'void-legacy',
    status: 'Experimental',
    usagePage: 0xffc5,
    usage: 0x0001,
    capabilities: VOID_LEGACY_CAPS,
  },
  {
    id: 'void-pro-wireless',
    name: 'Corsair VOID Pro Wireless',
    series: 'VOID',
    pid: 0x1b27,
    connectionMode: 'wireless',
    protocol: 'void-legacy',
    status: 'Experimental',
    usagePage: 0xffc5,
    usage: 0x0001,
    capabilities: VOID_LEGACY_CAPS,
  },
  {
    id: 'void-pro-rgb-wireless',
    name: 'Corsair VOID Pro RGB Wireless',
    series: 'VOID',
    pid: 0x1b2a,
    connectionMode: 'wireless',
    protocol: 'void-legacy',
    status: 'Experimental',
    usagePage: 0xffc5,
    usage: 0x0001,
    capabilities: VOID_LEGACY_CAPS,
  },
];

export function findHeadsetModel(pid: number): HeadsetModel | null {
  return HEADSET_REGISTRY.find((m) => m.pid === pid) ?? null;
}

export function isMatchingControlCollection(
  device: HIDDevice,
  model: HeadsetModel | null
): boolean {
  const targetPage = model?.usagePage ?? 0xff42;
  const targetUsage = model?.usage ?? 0x0001;
  return device.collections.some(
    (c) => c.usagePage === targetPage && c.usage === targetUsage
  );
}

export function buildWebHidFilters(includeAllCorsair = false): HIDDeviceFilter[] {
  if (includeAllCorsair) {
    return [{ vendorId: CORSAIR_VID }];
  }

  return HEADSET_REGISTRY.map((model) => ({
    vendorId: CORSAIR_VID,
    productId: model.pid,
    usagePage: model.usagePage,
    usage: model.usage,
  }));
}

export const DEMO_MODEL: HeadsetModel = {
  ...HEADSET_REGISTRY[0],
  name: 'Corsair Virtuoso RGB Wireless (Demo)',
};

export const DEMO_SERIES_MODELS: Record<HeadsetSeries, HeadsetModel> = {
  Virtuoso: DEMO_MODEL,
  HS: {
    ...(HEADSET_REGISTRY.find((m) => m.id === 'hs80-max-wireless') ?? DEMO_MODEL),
    name: 'Corsair HS80 MAX Wireless (Demo)',
    capabilities: VIRTUOSO_WIRELESS_CAPS,
  },
  VOID: {
    ...(HEADSET_REGISTRY.find((m) => m.id === 'void-wireless-v2') ?? DEMO_MODEL),
    name: 'Corsair VOID Wireless v2 (Demo)',
    capabilities: VIRTUOSO_WIRELESS_CAPS,
  },
};
