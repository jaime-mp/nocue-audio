// Corsair Bragi / V2W HID Protocol Helpers for NoCUE Audio MCP
// SAFETY: Strictly whitelisted read/write opcodes. NEVER implements firmware flash,
// bootloader, pairing/encryption keys (RES_PAIRINGID / RES_ENCRYPTIONKEY), or VOID v2 ANC 0xD1.

export const CORSAIR_VID = 0x1b1c;
export const BRAGI_USAGE_PAGE = 0xff42;
export const BRAGI_USAGE = 0x0001;

export const EP_RECEIVER = 0x08;
export const EP_HEADSET = 0x09;

export const REPLY_FROM_RECEIVER = 0x00;
export const REPLY_FROM_HEADSET = 0x01;

export const CMD_SET_PROP = 0x01;
export const CMD_GET_PROP = 0x02;
export const CMD_UNBIND_BUFFERS = 0x05;
export const CMD_WRITE_BUF_BEGIN = 0x06;
export const CMD_OPEN_FILE = 0x0d;

export const STATUS_OK = 0x00;
export const STATUS_ALREADY_OPEN = 0x03;
export const STATUS_NO_PROPERTY = 0x05;
export const STATUS_SUBDEVICE_OFFLINE = 0x06;

export const PROP_POLLING_RATE = 0x01;
export const PROP_BRIGHTNESS = 0x02;
export const PROP_OPERATING_MODE = 0x03;
export const PROP_POWER_SAVING = 0x0b;
export const PROP_SLEEP_ENABLED = 0x0d;
export const PROP_SLEEP_TIMEOUT_NORMAL = 0x0e;
export const PROP_BATTERY_LEVEL = 0x0f;
export const PROP_BATTERY_STATUS = 0x10;
export const PROP_USB_VID = 0x11;
export const PROP_HEARTBEAT_PID = 0x12;
export const PROP_FIRMWARE_VERSION = 0x13;
export const PROP_SIDETONE_MUTED = 0x46;
export const PROP_SIDETONE_LEVEL = 0x47;
export const PROP_BATTERY_VOLTAGE = 0x53;

export const MODE_HARDWARE = 0x01;
export const MODE_SOFTWARE = 0x02;

export const CHARGE_CHARGING = 0x01;
export const CHARGE_DISCHARGING = 0x02;

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface KnownHeadsetModel {
  pid: number;
  name: string;
  connectionMode: 'wireless' | 'wired';
  priority: number;
}

export const KNOWN_BRAGI_MODELS: readonly KnownHeadsetModel[] = [
  { pid: 0x0a41, name: 'Corsair Virtuoso RGB (USB Wired)', connectionMode: 'wired', priority: 3 },
  { pid: 0x0a42, name: 'Corsair Virtuoso RGB Wireless (Active Dongle)', connectionMode: 'wireless', priority: 2 },
  { pid: 0x0a4a, name: 'Corsair Virtuoso RGB Wireless (Standby Dongle)', connectionMode: 'wireless', priority: 1 },
  { pid: 0x0a3d, name: 'Corsair Virtuoso SE (USB Wired)', connectionMode: 'wired', priority: 3 },
  { pid: 0x0a3e, name: 'Corsair Virtuoso SE Wireless', connectionMode: 'wireless', priority: 2 },
  { pid: 0x0a3f, name: 'Corsair Virtuoso RGB Wireless (Rev A)', connectionMode: 'wireless', priority: 2 },
  { pid: 0x0a45, name: 'Corsair Virtuoso White (USB Wired)', connectionMode: 'wired', priority: 3 },
  { pid: 0x0a46, name: 'Corsair Virtuoso White Wireless', connectionMode: 'wireless', priority: 2 },
  { pid: 0x0a49, name: 'Corsair Virtuoso SE v2 (USB Wired)', connectionMode: 'wired', priority: 3 },
  { pid: 0x0a62, name: 'Corsair Virtuoso XT (USB Wired)', connectionMode: 'wired', priority: 3 },
  { pid: 0x0a63, name: 'Corsair Virtuoso Hi-Fi Wireless', connectionMode: 'wireless', priority: 2 },
  { pid: 0x0a64, name: 'Corsair Virtuoso XT Wireless', connectionMode: 'wireless', priority: 2 },
  { pid: 0x2a02, name: 'Corsair Virtuoso MAX Wireless', connectionMode: 'wireless', priority: 2 },
  { pid: 0x0a97, name: 'Corsair HS80 MAX Wireless', connectionMode: 'wireless', priority: 2 },
  { pid: 0x2a08, name: 'Corsair VOID Wireless v2', connectionMode: 'wireless', priority: 2 },
];

export const SCAN_PROPERTIES: readonly { id: number; name: string }[] = [
  { id: 0x01, name: 'PollingRate' },
  { id: 0x02, name: 'Brightness' },
  { id: 0x03, name: 'OperatingMode' },
  { id: 0x0b, name: 'PowerSaving' },
  { id: 0x0d, name: 'SleepEnabled' },
  { id: 0x0e, name: 'SleepTimeoutNormal' },
  { id: 0x0f, name: 'BatteryLevel' },
  { id: 0x10, name: 'ChargeStatus' },
  { id: 0x11, name: 'UsbVid' },
  { id: 0x12, name: 'UsbPid' },
  { id: 0x13, name: 'FirmwareVersion' },
  { id: 0x14, name: 'BootloaderVersion' },
  { id: 0x36, name: 'ConnectedSubdevices' },
  { id: 0x37, name: 'SleepTimeoutPowerSave' },
  { id: 0x46, name: 'SidetoneMuted' },
  { id: 0x47, name: 'SidetoneLevel' },
  { id: 0x53, name: 'BatteryVoltageMv' },
  { id: 0x8e, name: 'MicMuted' },
  { id: 0xa6, name: 'MicBoomUp' },
];

const SAFE_COMMANDS = new Set<number>([
  CMD_SET_PROP,
  CMD_GET_PROP,
  CMD_UNBIND_BUFFERS,
  CMD_WRITE_BUF_BEGIN,
  CMD_OPEN_FILE,
]);

const SAFE_SET_PROPS = new Set<number>([
  PROP_BRIGHTNESS,
  PROP_OPERATING_MODE,
  PROP_POWER_SAVING,
  PROP_SLEEP_ENABLED,
  PROP_SLEEP_TIMEOUT_NORMAL,
  PROP_SIDETONE_MUTED,
  PROP_SIDETONE_LEVEL,
]);

const SAFE_GET_PROPS = new Set<number>(SCAN_PROPERTIES.map((p) => p.id));

export const NAMED_COLORS: Record<string, RgbColor> = {
  green: { r: 34, g: 197, b: 94 },
  red: { r: 239, g: 68, b: 68 },
  yellow: { r: 245, g: 224, b: 39 },
  cyan: { r: 0, g: 229, b: 255 },
  blue: { r: 59, g: 130, b: 246 },
  purple: { r: 168, g: 85, b: 247 },
  orange: { r: 249, g: 115, b: 22 },
  white: { r: 255, g: 255, b: 255 },
};

export function findKnownModel(pid: number): KnownHeadsetModel | null {
  return KNOWN_BRAGI_MODELS.find((m) => m.pid === pid) ?? null;
}

export function assertSafeBragiPacket(target: number, cmd: number, extra: readonly number[]): void {
  if (target !== EP_RECEIVER && target !== EP_HEADSET) {
    throw new Error(`Unsafe Bragi target endpoint: 0x${target.toString(16)}`);
  }
  if (!SAFE_COMMANDS.has(cmd)) {
    throw new Error(`Blocked unsafe Bragi command opcode: 0x${cmd.toString(16)}`);
  }
  if (cmd === CMD_SET_PROP) {
    const propId = extra[0];
    if (!SAFE_SET_PROPS.has(propId)) {
      throw new Error(`Blocked unsafe Bragi SET property: 0x${(propId ?? 0).toString(16)}`);
    }
  }
  if (cmd === CMD_GET_PROP) {
    const propId = extra[0];
    if (!SAFE_GET_PROPS.has(propId)) {
      throw new Error(`Blocked unlisted Bragi GET property: 0x${(propId ?? 0).toString(16)}`);
    }
  }
  if (cmd === CMD_OPEN_FILE) {
    // Only allow opening RealTimeRGB file handle (0x00, 0x01)
    if (extra[0] !== 0x00 || extra[1] !== 0x01) {
      throw new Error('Blocked unsafe Bragi OPEN_FILE resource (only RealTimeRGB 0x0001 allowed)');
    }
  }
}

/**
 * Builds a 64-byte HID output report with leading Report ID 0x02.
 */
export function buildBragiReport(target: number, cmd: number, extra: readonly number[] = []): Uint8Array {
  assertSafeBragiPacket(target, cmd, extra);
  const report = new Uint8Array(64);
  report[0] = 0x02;
  report[1] = target;
  report[2] = cmd;
  for (let i = 0; i < extra.length && i + 3 < 64; i++) {
    report[i + 3] = extra[i] & 0xff;
  }
  return report;
}

export interface BragiReply {
  source: number;
  cmdEcho: number;
  status: number;
  payload: Uint8Array;
}

export function parseBragiReply(raw: Uint8Array): BragiReply | null {
  if (raw.length < 4) return null;
  if (raw[0] === 0x01) {
    return {
      source: raw[1],
      cmdEcho: raw[2],
      status: raw[3],
      payload: raw.slice(4),
    };
  }
  // Some OS hidraw backends strip report ID 0x01
  return {
    source: raw[0],
    cmdEcho: raw[1],
    status: raw[2],
    payload: raw.slice(3),
  };
}

export function parseFirmwareVersion(payload: Uint8Array): string | null {
  if (payload.length < 4) return null;
  const major = payload[0];
  const minor = payload[1];
  const build = payload[2] | (payload[3] << 8);
  if (major === 0 && minor === 0 && build === 0) return null;
  return `v${major}.${minor}.${build}`;
}

export function readUint16LE(payload: Uint8Array): number {
  if (payload.length < 2) return 0;
  return payload[0] | (payload[1] << 8);
}

export function readUint32LE(payload: Uint8Array): number {
  if (payload.length < 4) return 0;
  return (payload[0] | (payload[1] << 8) | (payload[2] << 16) | (payload[3] << 24)) >>> 0;
}

export function formatHex(value: number, width = 2): string {
  return `0x${value.toString(16).toUpperCase().padStart(width, '0')}`;
}

export function formatHexBytes(bytes: Uint8Array, maxBytes = 8): string {
  return Array.from(bytes.slice(0, maxBytes))
    .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
    .join(' ');
}

export function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function parseColorInput(input: string): RgbColor {
  const key = input.trim().toLowerCase();
  if (key in NAMED_COLORS) {
    return { ...NAMED_COLORS[key] };
  }
  const match = /^#?([0-9a-f]{6})$/i.exec(key);
  if (match) {
    const hex = match[1];
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
    };
  }
  throw new Error(
    `Invalid color "${input}". Use a preset (${Object.keys(NAMED_COLORS).join(', ')}) or #RRGGBB hex.`
  );
}

export function buildRgbZonePayload(params: {
  logo: RgbColor;
  mic: RgbColor;
  battery: RgbColor;
}): number[] {
  // 9-byte RRRGGGBBB zone layout: 0=Logo, 1=Battery LED, 2=Mic LED
  return [
    0x00,
    0x09,
    0x00,
    0x00,
    0x00,
    clampByte(params.logo.r),
    clampByte(params.battery.r),
    clampByte(params.mic.r),
    clampByte(params.logo.g),
    clampByte(params.battery.g),
    clampByte(params.mic.g),
    clampByte(params.logo.b),
    clampByte(params.battery.b),
    clampByte(params.mic.b),
  ];
}
