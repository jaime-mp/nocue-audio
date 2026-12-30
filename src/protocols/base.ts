import type {
  BatteryReading,
  BatteryThreshold,
  HeadsetModel,
  HeadsetTelemetry,
  HidCollectionDump,
  HidDeviceDiagnostics,
  HidLogEntry,
  PropertyScanResult,
  RgbColor,
  SleepTimerState,
} from '../devices/types';

export type LogCallback = (entry: Omit<HidLogEntry, 'id' | 'timestamp'>) => void;

export interface SyncedHeadsetSettings {
  headsetFirmware: string | null;
  operatingMode: HeadsetTelemetry['operatingMode'];
  pollingRateHz: number | null;
  brightness: number;
  sleepTimer: SleepTimerState;
  powerSaving: boolean | null;
  sidetone: HeadsetTelemetry['sidetone'];
}

export interface RgbWriteOptions {
  isAnimationFrame?: boolean;
}

export interface HeadsetProtocol {
  readonly family: string;
  readonly model: HeadsetModel | null;
  connect(): Promise<HeadsetTelemetry>;
  disconnect(): Promise<void>;
  refreshBattery(): Promise<{
    headsetOnline: boolean;
    battery: BatteryReading;
  }>;
  syncHeadsetSettings?(): Promise<SyncedHeadsetSettings | null>;
  isQueueBusy?(): boolean;
  setBrightness(percent: number): Promise<boolean>;
  setRgbZones(
    params: {
      logoColor: RgbColor;
      logoBrightness: number;
      micColor: RgbColor;
      micBrightness: number;
      batteryColor: RgbColor;
      batteryBrightness: number;
    },
    options?: RgbWriteOptions
  ): Promise<boolean>;
  turnOffLeds(): Promise<boolean>;
  setSleepTimer(minutes: number): Promise<SleepTimerState | null>;
  setPowerSaving(enabled: boolean): Promise<boolean>;
  setSidetone(enabled: boolean, level: number): Promise<boolean>;
  sendHeartbeat(): Promise<boolean>;
  returnToHardwareMode(): Promise<boolean>;
  returnToHardwareModeImmediate?(): void;
  resetToDefaults(): Promise<{
    brightness: number;
    sleepTimer: SleepTimerState;
    powerSaving: boolean | null;
    sidetoneEnabled: boolean;
    sidetoneLevel: number;
  }>;
  scanProperties(): Promise<PropertyScanResult[]>;
  getDiagnostics(): HidDeviceDiagnostics;
}

export class SerialTaskQueue {
  private tail: Promise<unknown> = Promise.resolve();
  private _pendingCount = 0;

  get pendingCount(): number {
    return this._pendingCount;
  }

  enqueue<T>(task: () => Promise<T>): Promise<T> {
    this._pendingCount++;
    const wrapped = async (): Promise<T> => {
      try {
        return await task();
      } finally {
        this._pendingCount = Math.max(0, this._pendingCount - 1);
      }
    };
    const run = this.tail.then(wrapped, wrapped);
    this.tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }
}

export function formatHex(value: number, width = 2): string {
  return `0x${value.toString(16).toUpperCase().padStart(width, '0')}`;
}

export function formatHexBytes(bytes: Uint8Array, maxBytes = 20): string {
  const slice = bytes.slice(0, maxBytes);
  const body = Array.from(slice)
    .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
    .join(' ');
  return bytes.length > maxBytes ? `${body} … (${bytes.length}B)` : body;
}

export function computeBatteryThreshold(percent: number | null): BatteryThreshold {
  if (percent === null || Number.isNaN(percent)) return 'unknown';
  if (percent <= 15) return 'critical';
  if (percent <= 30) return 'low';
  if (percent <= 50) return 'medium';
  if (percent <= 97) return 'high';
  return 'charged';
}

export function getBatteryIndicatorColor(percent: number | null, charging: boolean | null): RgbColor {
  if (charging) return { r: 245, g: 224, b: 39 }; // Corsair yellow pulse/glow while charging
  if (percent === null) return { r: 120, g: 120, b: 140 };
  if (percent <= 15) return { r: 239, g: 68, b: 68 }; // Red
  if (percent <= 35) return { r: 245, g: 158, b: 11 }; // Amber
  return { r: 34, g: 197, b: 94 }; // Green
}

export function dumpHidCollections(device: HIDDevice): HidCollectionDump[] {
  const calcLen = (items?: HIDReportItem[]): number => {
    if (!items) return 0;
    const totalBits = items.reduce(
      (sum, item) => sum + (item.reportSize ?? 0) * (item.reportCount ?? 0),
      0
    );
    return Math.ceil(totalBits / 8);
  };

  return device.collections.map((c) => ({
    usagePage: formatHex(c.usagePage ?? 0, 4),
    usage: formatHex(c.usage ?? 0, 4),
    inputReports: (c.inputReports ?? []).map((r) => ({
      reportId: formatHex(r.reportId ?? 0, 2),
      byteLength: calcLen(r.items),
    })),
    outputReports: (c.outputReports ?? []).map((r) => ({
      reportId: formatHex(r.reportId ?? 0, 2),
      byteLength: calcLen(r.items),
    })),
    featureReports: (c.featureReports ?? []).map((r) => ({
      reportId: formatHex(r.reportId ?? 0, 2),
      byteLength: calcLen(r.items),
    })),
  }));
}

export function buildGithubIssueMarkdown(
  diag: HidDeviceDiagnostics,
  logs: HidLogEntry[],
  scanResults: PropertyScanResult[] = []
): string {
  const collectionsText = diag.collections
    .map((c, idx) => {
      const ins = c.inputReports.map((r) => `${r.reportId} (${r.byteLength}B)`).join(', ') || 'none';
      const outs = c.outputReports.map((r) => `${r.reportId} (${r.byteLength}B)`).join(', ') || 'none';
      const feats = c.featureReports.map((r) => `${r.reportId} (${r.byteLength}B)`).join(', ') || 'none';
      return `- Collection #${idx + 1}: \`usagePage=${c.usagePage}\`, \`usage=${c.usage}\`\n  - Input: ${ins}\n  - Output: ${outs}\n  - Feature: ${feats}`;
    })
    .join('\n');

  const scanSection =
    scanResults.length > 0
      ? [
          '',
          '#### Read-Only Bragi Property Scan',
          '| Property | ID | Status | Decoded / Raw |',
          '| :--- | :--- | :--- | :--- |',
          ...scanResults.map(
            (r) =>
              `| ${r.name} | \`${formatHex(r.propId)}\` | ${r.supported ? 'OK (0x00)' : `Unsupported (${r.statusCode !== null ? formatHex(r.statusCode) : 'timeout'})`} | ${r.supported ? `${r.decoded} (\`${r.rawHex}\`)` : '—'} |`
          ),
        ]
      : [];

  const recentLogs = logs
    .slice(-16)
    .map(
      (l) =>
        `${l.timestamp} [${l.direction}]${l.reportId !== null ? ` RID=${formatHex(l.reportId)}` : ''} ${l.annotation}${l.hex ? ` | ${l.hex}` : ''}${l.status ? ` (${l.status})` : ''}`
    )
    .join('\n');

  return [
    '### Headset HID Report (Generated by NoCUE Audio)',
    '',
    `- **Detected Product Name:** ${diag.productName || 'Unknown'}`,
    `- **Matched Registry Model:** ${diag.modelName} (\`${diag.supportStatus}\`)`,
    `- **Protocol Adapter:** \`${diag.protocol}\``,
    `- **VID / PID:** \`${diag.vendorId}\` / \`${diag.productId}\``,
    `- **Dongle Firmware:** ${diag.dongleFirmware ?? 'N/A'}`,
    `- **Headset Firmware:** ${diag.headsetFirmware ?? 'N/A'}`,
    `- **Browser:** ${diag.userAgent}`,
    '',
    '#### HID Collections',
    collectionsText || '- No collections reported',
    ...scanSection,
    '',
    '#### Recent HID Trace',
    '```text',
    recentLogs || 'No packets logged yet.',
    '```',
  ].join('\n');
}
