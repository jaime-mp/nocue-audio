import type {
  BatteryReading,
  HeadsetModel,
  HeadsetTelemetry,
  HidDeviceDiagnostics,
  OperatingMode,
  PropertyScanResult,
  RgbColor,
  SleepTimerState,
} from '../devices/types';
import {
  computeBatteryThreshold,
  dumpHidCollections,
  formatHex,
  formatHexBytes,
  SerialTaskQueue,
  type HeadsetProtocol,
  type LogCallback,
  type RgbWriteOptions,
  type SyncedHeadsetSettings,
} from './base';

// ── Corsair Bragi / V2W Protocol Constants ───────────────────────────
// Verified against VirtuosoControl, HeadsetControl (corsair_virtuoso_xt.hpp),
// ckb-next (bragi_proto.h), and live HID descriptor inspection of PID 0x0A4A.
// SAFETY: No firmware-flash, bootloader, or pairing/encryption-key commands exist here.

const EP_RECEIVER = 0x08;
const EP_HEADSET = 0x09;

const REPLY_FROM_RECEIVER = 0x00;
const REPLY_FROM_HEADSET = 0x01;

const CMD_SET_PROP = 0x01;
const CMD_GET_PROP = 0x02;
const CMD_UNBIND_BUFFERS = 0x05;
const CMD_WRITE_BUF_BEGIN = 0x06;
const CMD_OPEN_FILE = 0x0d;

const STATUS_OK = 0x00;
const STATUS_ALREADY_OPEN = 0x03;
const STATUS_NO_PROPERTY = 0x05;
const STATUS_SUBDEVICE_OFFLINE = 0x06;
const STATUS_WRITE_REFUSED = 0x09;

const PROP_POLLING_RATE = 0x01;
const PROP_BRIGHTNESS = 0x02;
const PROP_OPERATING_MODE = 0x03;
const PROP_POWER_SAVING = 0x0b;
const PROP_SLEEP_ENABLED = 0x0d;
const PROP_SLEEP_TIMEOUT_NORMAL = 0x0e;
const PROP_BATTERY_LEVEL = 0x0f;
const PROP_BATTERY_STATUS = 0x10;
const PROP_HEARTBEAT_PID = 0x12;
const PROP_FIRMWARE_VERSION = 0x13;
const PROP_SIDETONE_MUTED = 0x46;
const PROP_SIDETONE_LEVEL = 0x47;
const PROP_BATTERY_VOLTAGE = 0x53;

const MODE_HARDWARE = 0x01;
const MODE_SOFTWARE = 0x02;

const CHARGE_CHARGING = 0x01;
const CHARGE_DISCHARGING = 0x02;

const POLLING_RATE_MAP: Record<number, number> = {
  1: 125,
  2: 250,
  3: 500,
  4: 1000,
  5: 2000,
};

const PROP_NAMES: Record<number, string> = {
  [PROP_POLLING_RATE]: 'PollingRate',
  [PROP_BRIGHTNESS]: 'Brightness',
  [PROP_OPERATING_MODE]: 'OperatingMode',
  [PROP_POWER_SAVING]: 'PowerSaving',
  [PROP_SLEEP_ENABLED]: 'SleepEnabled',
  [PROP_SLEEP_TIMEOUT_NORMAL]: 'SleepTimeoutMs',
  [PROP_BATTERY_LEVEL]: 'BatteryLevel',
  [PROP_BATTERY_STATUS]: 'ChargeStatus',
  [PROP_HEARTBEAT_PID]: 'Heartbeat/PID',
  [PROP_FIRMWARE_VERSION]: 'FirmwareVersion',
  [PROP_SIDETONE_MUTED]: 'SidetoneMuted',
  [PROP_SIDETONE_LEVEL]: 'SidetoneLevel',
  [PROP_BATTERY_VOLTAGE]: 'BatteryVoltage',
};

interface BragiReply {
  source: number;
  cmdEcho: number;
  status: number;
  payload: Uint8Array;
  raw: Uint8Array;
}

interface PendingWaiter {
  expectedSource: number;
  expectedCmd: number;
  silentLog: boolean;
  resolve: (reply: BragiReply) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class VirtuosoBragiProtocol implements HeadsetProtocol {
  readonly family: string = 'virtuoso-bragi';
  readonly model: HeadsetModel | null;

  private readonly device: HIDDevice;
  private readonly log: LogCallback;
  private readonly queue = new SerialTaskQueue();

  private outReportId = 0x02;
  private inReportId = 0x01;
  private outPayloadLen = 63;
  private unnumberedFraming = false;

  private activeTarget = EP_HEADSET;
  private operatingMode: OperatingMode = 'hardware';
  private liveRgbActive = false;
  private ledsInitialized = false;
  private lastHwBrightness: number | null = null;
  private disposed = false;
  private animFrameLogCounter = 0;

  private dongleFirmware: string | null = null;
  private headsetFirmware: string | null = null;
  private pollingRateHz: number | null = null;
  private powerSavingSupported = false;
  private sidetoneSupported: boolean | null = null;

  private waiter: PendingWaiter | null = null;
  private readonly boundInputHandler: (event: HIDInputReportEvent) => void;

  constructor(device: HIDDevice, model: HeadsetModel | null, log: LogCallback) {
    this.device = device;
    this.model = model;
    this.log = log;
    this.boundInputHandler = (ev) => this.handleInputReport(ev);
    this.detectFraming();
  }

  isQueueBusy(): boolean {
    return this.queue.pendingCount > 0;
  }

  private detectFraming(): void {
    const col =
      this.device.collections.find(
        (c) => c.usagePage === 0xff42 && c.usage === 0x0001
      ) ??
      this.device.collections.find((c) => c.usagePage === 0xff42) ??
      this.device.collections.find(
        (c) => (c.outputReports?.length ?? 0) > 0 && (c.inputReports?.length ?? 0) > 0
      );
    const outRep =
      col?.outputReports?.find((r) => r.reportId === 0x02) ??
      col?.outputReports?.[0];
    const inRep =
      col?.inputReports?.find((r) => r.reportId === 0x01) ??
      col?.inputReports?.[0];

    if (outRep && outRep.reportId === 0) {
      // Unnumbered 64-byte HID descriptor (some Linux/USB models embed 0x02 in byte[0])
      this.unnumberedFraming = true;
      this.outReportId = 0x00;
      this.inReportId = 0x00;
      this.outPayloadLen = 64;
    } else {
      // Standard Windows/Virtuoso 0x0A42/0x0A4A/0x0A41 descriptor: Out ReportID 0x02 (63B), In ReportID 0x01 (63B)
      this.unnumberedFraming = false;
      this.outReportId = outRep?.reportId ?? 0x02;
      this.inReportId = inRep?.reportId ?? 0x01;
      const bits = (outRep?.items ?? []).reduce(
        (acc, it) => acc + (it.reportSize ?? 0) * (it.reportCount ?? 0),
        0
      );
      this.outPayloadLen = bits > 0 ? Math.ceil(bits / 8) : 63;
    }
  }

  private handleInputReport(event: HIDInputReportEvent): void {
    const raw = new Uint8Array(
      event.data.buffer,
      event.data.byteOffset,
      event.data.byteLength
    );

    // Skip unrelated unsolicited reports (e.g., report 0x0E volume events)
    if (!this.unnumberedFraming && event.reportId !== this.inReportId) {
      this.log({
        direction: 'RX',
        reportId: event.reportId,
        hex: formatHexBytes(raw, 12),
        annotation: `Async/unsolicited report ${formatHex(event.reportId)}`,
      });
      return;
    }

    let source: number;
    let cmdEcho: number;
    let status: number;
    let payload: Uint8Array;

    if (this.unnumberedFraming) {
      if (raw.length < 4 || raw[0] !== 0x01) return;
      source = raw[1];
      cmdEcho = raw[2];
      status = raw[3];
      payload = raw.slice(4);
    } else {
      if (raw.length < 3) return;
      source = raw[0];
      cmdEcho = raw[1];
      status = raw[2];
      payload = raw.slice(3);
    }

    const statusLabel =
      status === STATUS_OK
        ? 'OK'
        : status === STATUS_ALREADY_OPEN
          ? 'ALREADY_OPEN (0x03)'
          : status === STATUS_NO_PROPERTY
            ? 'UNSUPPORTED (0x05)'
            : status === STATUS_SUBDEVICE_OFFLINE
              ? 'NO_SUBDEVICE (0x06)'
              : status === STATUS_WRITE_REFUSED
                ? 'WRITE_REFUSED (0x09)'
                : `ERR ${formatHex(status)}`;

    const matchesWaiter = Boolean(
      this.waiter &&
        source === this.waiter.expectedSource &&
        cmdEcho === this.waiter.expectedCmd
    );

    const suppressLog = Boolean(
      matchesWaiter && this.waiter?.silentLog && status === STATUS_OK
    );

    if (!suppressLog) {
      this.log({
        direction: 'RX',
        reportId: event.reportId,
        hex: formatHexBytes(raw, 14),
        annotation: matchesWaiter
          ? `Reply src=${source === REPLY_FROM_HEADSET ? 'HS' : 'RX'} cmd=${formatHex(cmdEcho)}`
          : `Late/unsolicited src=${source === REPLY_FROM_HEADSET ? 'HS' : 'RX'} cmd=${formatHex(cmdEcho)}`,
        status: statusLabel,
      });
    }

    if (matchesWaiter && this.waiter) {
      const current = this.waiter;
      this.waiter = null;
      clearTimeout(current.timer);
      current.resolve({ source, cmdEcho, status, payload, raw });
    }
  }

  private clearWaiter(reason?: Error): void {
    if (!this.waiter) return;
    const current = this.waiter;
    this.waiter = null;
    clearTimeout(current.timer);
    if (reason) {
      current.reject(reason);
    }
  }

  private buildPacket(target: number, cmd: number, extra: number[]): Uint8Array {
    const buf = new Uint8Array(this.outPayloadLen);
    if (this.unnumberedFraming) {
      buf[0] = 0x02;
      buf[1] = target;
      buf[2] = cmd;
      for (let i = 0; i < extra.length && i + 3 < buf.length; i++) {
        buf[i + 3] = extra[i] & 0xff;
      }
    } else {
      buf[0] = target;
      buf[1] = cmd;
      for (let i = 0; i < extra.length && i + 2 < buf.length; i++) {
        buf[i + 2] = extra[i] & 0xff;
      }
    }
    return buf;
  }

  private async sendCommand(
    target: number,
    cmd: number,
    extra: number[],
    annotation: string,
    waitReply = true,
    timeoutMs = 500,
    silentLog = false
  ): Promise<BragiReply | null> {
    if (this.disposed || !this.device.opened) {
      throw new Error('HID device is not open');
    }

    const packet = this.buildPacket(target, cmd, extra);
    const expectedSource =
      target === EP_RECEIVER ? REPLY_FROM_RECEIVER : REPLY_FROM_HEADSET;

    let replyPromise: Promise<BragiReply> | null = null;
    if (waitReply) {
      replyPromise = new Promise<BragiReply>((resolve, reject) => {
        this.clearWaiter(new Error('Superseded HID request'));
        const timer = setTimeout(() => {
          this.waiter = null;
          reject(new Error(`Timeout waiting for ${annotation}`));
        }, timeoutMs);
        this.waiter = {
          expectedSource,
          expectedCmd: cmd,
          silentLog,
          resolve,
          reject,
          timer,
        };
      });
    }

    if (!silentLog) {
      this.log({
        direction: 'TX',
        reportId: this.outReportId,
        hex: formatHexBytes(packet, 14),
        annotation,
      });
    }

    try {
      await this.device.sendReport(this.outReportId, packet as BufferSource);
    } catch (err) {
      // Prevent unhandled promise rejection if sendReport fails before replyPromise is awaited
      replyPromise?.catch(() => undefined);
      this.clearWaiter(err instanceof Error ? err : new Error(String(err)));
      throw err;
    }

    if (!replyPromise) {
      await delay(12);
      return null;
    }

    try {
      return await replyPromise;
    } catch (err) {
      if (!silentLog && !this.disposed) {
        this.log({
          direction: 'ERR',
          reportId: this.outReportId,
          hex: '',
          annotation: err instanceof Error ? err.message : `Timeout: ${annotation}`,
        });
      }
      // Drain cool-down window (~200ms matches Slipstream RF RTT) so any straggling
      // late reply arrives with waiter=null instead of shifting the next GET/SET on the queue.
      if (!this.disposed) {
        await delay(200);
      }
      return null;
    }
  }

  private async getProperty(
    target: number,
    propId: number,
    timeoutMs = 500
  ): Promise<BragiReply | null> {
    const label = `${target === EP_RECEIVER ? 'RX' : 'HS'} GET ${PROP_NAMES[propId] ?? formatHex(propId)} (${formatHex(propId)})`;
    return this.sendCommand(target, CMD_GET_PROP, [propId], label, true, timeoutMs);
  }

  private async setProperty(
    target: number,
    propId: number,
    valueBytes: number[],
    timeoutMs = 550
  ): Promise<BragiReply | null> {
    const label = `${target === EP_RECEIVER ? 'RX' : 'HS'} SET ${PROP_NAMES[propId] ?? formatHex(propId)} (${formatHex(propId)})`;
    return this.sendCommand(
      target,
      CMD_SET_PROP,
      [propId, 0x00, ...valueBytes],
      label,
      true,
      timeoutMs
    );
  }

  private async ensureSoftwareMode(): Promise<boolean> {
    if (this.operatingMode === 'software') return true;
    const reply = await this.setProperty(this.activeTarget, PROP_OPERATING_MODE, [
      MODE_SOFTWARE,
    ]);
    if (reply && reply.status === STATUS_OK) {
      this.operatingMode = 'software';
      return true;
    }
    return false;
  }

  private async restoreHardwareModeInternal(): Promise<boolean> {
    const reply = await this.setProperty(this.activeTarget, PROP_OPERATING_MODE, [
      MODE_HARDWARE,
    ]);
    this.ledsInitialized = false;
    this.liveRgbActive = false;
    if (reply && reply.status === STATUS_OK) {
      this.operatingMode = 'hardware';
      return true;
    }
    this.operatingMode = 'hardware';
    return false;
  }

  private async withSoftwareMode<T>(fn: () => Promise<T>): Promise<T> {
    const alreadyLive = this.liveRgbActive;
    await this.ensureSoftwareMode();
    try {
      return await fn();
    } finally {
      if (!alreadyLive) {
        await this.restoreHardwareModeInternal();
      }
    }
  }

  private parseFirmware(payload: Uint8Array): string | null {
    if (payload.length < 4) return null;
    const major = payload[0];
    const minor = payload[1];
    const build = payload[2] | (payload[3] << 8);
    if (major === 0 && minor === 0 && build === 0) return null;
    return `v${major}.${minor}.${build}`;
  }

  private readUint16LE(payload: Uint8Array): number {
    if (payload.length < 2) return 0;
    return payload[0] | (payload[1] << 8);
  }

  private readUint32LE(payload: Uint8Array): number {
    if (payload.length < 4) return 0;
    return (
      (payload[0] |
        (payload[1] << 8) |
        (payload[2] << 16) |
        (payload[3] << 24)) >>>
      0
    );
  }

  private async resolveTargetAndReadBattery(): Promise<{
    headsetOnline: boolean;
    battery: BatteryReading;
  }> {
    // Wired Virtuoso RGB (0x0A41) answers directly on target 0x08 (self) and returns
    // status 0x06 on 0x09; Wireless dongle (0x0A42) relays to headset on 0x09.
    const candidates =
      this.model?.connectionMode === 'wired'
        ? [EP_RECEIVER, EP_HEADSET]
        : [EP_HEADSET, EP_RECEIVER];

    let rawLevel: number | null = null;
    let resolvedTarget: number | null = null;

    for (const target of candidates) {
      // Retry up to 3 times to filter out 0 / >1000 stale dongle packets
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await this.getProperty(target, PROP_BATTERY_LEVEL, 500);
        if (!res) break;
        if (
          res.status === STATUS_NO_PROPERTY ||
          res.status === STATUS_SUBDEVICE_OFFLINE
        ) {
          break;
        }
        if (res.status !== STATUS_OK) continue;

        const val = this.readUint16LE(res.payload);
        // Filter phantom 0% and stale >1000 readings documented in VirtuosoControl & HeadsetControl
        if (val >= 10 && val <= 1000) {
          rawLevel = val;
          resolvedTarget = target;
          break;
        }
        await delay(30);
      }
      if (resolvedTarget !== null) break;
    }

    if (resolvedTarget === null) {
      return {
        headsetOnline: false,
        battery: {
          percent: null,
          charging: null,
          voltageMv: null,
          threshold: 'unknown',
          updatedAt: Date.now(),
        },
      };
    }

    this.activeTarget = resolvedTarget;
    const percent = Math.min(100, Math.max(0, Math.round(rawLevel! / 10)));

    // Charge state (0x10): 1 = charging, 2 = discharging
    let charging: boolean | null = null;
    const chargeRes = await this.getProperty(this.activeTarget, PROP_BATTERY_STATUS, 500);
    if (chargeRes && chargeRes.status === STATUS_OK) {
      const stateVal = this.readUint16LE(chargeRes.payload);
      if (stateVal === CHARGE_CHARGING) charging = true;
      else if (stateVal === CHARGE_DISCHARGING) charging = false;
    }

    // Battery voltage (0x53): 2500..5000 mV
    let voltageMv: number | null = null;
    const voltRes = await this.getProperty(this.activeTarget, PROP_BATTERY_VOLTAGE, 500);
    if (voltRes && voltRes.status === STATUS_OK) {
      const mv = this.readUint16LE(voltRes.payload);
      if (mv >= 2500 && mv <= 5000) {
        voltageMv = mv;
      }
    }

    return {
      headsetOnline: true,
      battery: {
        percent,
        charging,
        voltageMv,
        threshold: computeBatteryThreshold(percent),
        updatedAt: Date.now(),
      },
    };
  }

  private async readHeadsetSettingsInternal(): Promise<SyncedHeadsetSettings> {
    let brightness = this.lastHwBrightness ?? 100;
    const sleepTimer: SleepTimerState = { enabled: true, minutes: 10 };
    let powerSaving: boolean | null = null;
    let sidetoneEnabled = false;
    let sidetoneLevel = 50;

    // Headset firmware
    const hsFw = await this.getProperty(this.activeTarget, PROP_FIRMWARE_VERSION, 500);
    if (hsFw && hsFw.status === STATUS_OK) {
      this.headsetFirmware = this.parseFirmware(hsFw.payload);
    }

    // Operating mode
    const modeRes = await this.getProperty(this.activeTarget, PROP_OPERATING_MODE, 500);
    if (modeRes && modeRes.status === STATUS_OK) {
      const m = modeRes.payload[0];
      this.operatingMode =
        m === MODE_HARDWARE ? 'hardware' : m === MODE_SOFTWARE ? 'software' : 'unknown';
      if (this.operatingMode === 'software') {
        this.liveRgbActive = true;
      }
    }

    // Polling rate
    const pollRes = await this.getProperty(this.activeTarget, PROP_POLLING_RATE, 500);
    if (pollRes && pollRes.status === STATUS_OK) {
      const code = pollRes.payload[0];
      this.pollingRateHz = POLLING_RATE_MAP[code] ?? null;
    }

    // Brightness (0-1000 -> 0-100%)
    const brRes = await this.getProperty(this.activeTarget, PROP_BRIGHTNESS, 500);
    if (brRes && brRes.status === STATUS_OK) {
      const rawBr = this.readUint16LE(brRes.payload);
      brightness = Math.max(0, Math.min(100, Math.round(rawBr / 10)));
      this.lastHwBrightness = brightness;
    }

    // Sleep timer (0x0D enabled + 0x0E timeout ms)
    const sleepEnRes = await this.getProperty(this.activeTarget, PROP_SLEEP_ENABLED, 500);
    const sleepToRes = await this.getProperty(
      this.activeTarget,
      PROP_SLEEP_TIMEOUT_NORMAL,
      500
    );
    if (sleepEnRes && sleepEnRes.status === STATUS_OK) {
      sleepTimer.enabled = sleepEnRes.payload[0] !== 0;
    }
    if (sleepToRes && sleepToRes.status === STATUS_OK) {
      const ms = this.readUint32LE(sleepToRes.payload);
      const mins = Math.round(ms / 60000);
      if (mins >= 1 && mins <= 99) {
        sleepTimer.minutes = mins;
      }
    }

    // Power saving mode (0x0B)
    const psRes = await this.getProperty(this.activeTarget, PROP_POWER_SAVING, 500);
    if (psRes && psRes.status === STATUS_OK) {
      this.powerSavingSupported = true;
      powerSaving = psRes.payload[0] !== 0;
    } else {
      this.powerSavingSupported = false;
    }

    // Safe read-only Sidetone probe (0x46 / 0x47 — NEVER sends 0xD1!)
    const stMuteRes = await this.getProperty(this.activeTarget, PROP_SIDETONE_MUTED, 500);
    const stLvlRes = await this.getProperty(this.activeTarget, PROP_SIDETONE_LEVEL, 500);
    if (
      stMuteRes &&
      stMuteRes.status === STATUS_OK &&
      stLvlRes &&
      stLvlRes.status === STATUS_OK
    ) {
      this.sidetoneSupported = true;
      const rawLvl = this.readUint16LE(stLvlRes.payload);
      sidetoneLevel = Math.max(0, Math.min(100, Math.round(rawLvl / 10)));
      sidetoneEnabled = stMuteRes.payload[0] === 1 && sidetoneLevel > 0;
    } else {
      this.sidetoneSupported = false;
    }

    return {
      headsetFirmware: this.headsetFirmware,
      operatingMode: this.operatingMode,
      pollingRateHz: this.pollingRateHz,
      brightness,
      sleepTimer,
      powerSaving,
      sidetone: {
        supported: this.sidetoneSupported,
        enabled: sidetoneEnabled,
        level: sidetoneLevel,
      },
    };
  }

  async connect(): Promise<HeadsetTelemetry> {
    return this.queue.enqueue(async () => {
      this.disposed = false;
      if (!this.device.opened) {
        await this.device.open();
      }
      this.device.addEventListener('inputreport', this.boundInputHandler);

      try {
        this.log({
          direction: 'INFO',
          reportId: null,
          hex: '',
          annotation: `Opened ${this.device.productName || 'Corsair HID'} (PID ${formatHex(this.device.productId, 4)}, outRID=${formatHex(this.outReportId)}, inRID=${formatHex(this.inReportId)}, len=${this.outPayloadLen}B)`,
        });

        // 1. Read receiver firmware only in wireless mode (in wired mode 0x08 IS the headset itself)
        if (this.model?.connectionMode !== 'wired') {
          const rxFw = await this.getProperty(EP_RECEIVER, PROP_FIRMWARE_VERSION, 300);
          if (rxFw && rxFw.status === STATUS_OK) {
            this.dongleFirmware = this.parseFirmware(rxFw.payload);
          }
        } else {
          this.dongleFirmware = null;
        }

        // 2. Resolve headset endpoint & read battery (stays in Hardware Mode — no audio pop!)
        const { headsetOnline, battery } = await this.resolveTargetAndReadBattery();

        let synced: SyncedHeadsetSettings = {
          headsetFirmware: null,
          operatingMode: this.operatingMode,
          pollingRateHz: null,
          brightness: 100,
          sleepTimer: { enabled: true, minutes: 10 },
          powerSaving: null,
          sidetone: {
            supported: null,
            enabled: false,
            level: 50,
          },
        };

        if (headsetOnline) {
          synced = await this.readHeadsetSettingsInternal();
        }

        return {
          connected: true,
          headsetOnline,
          connectionMode: this.model?.connectionMode ?? 'wireless',
          model: this.model,
          productName: this.device.productName || this.model?.name || 'Corsair Headset',
          vendorId: this.device.vendorId,
          productId: this.device.productId,
          operatingMode: synced.operatingMode,
          dongleFirmware: this.dongleFirmware,
          headsetFirmware: synced.headsetFirmware,
          pollingRateHz: synced.pollingRateHz,
          battery,
          sleepTimer: synced.sleepTimer,
          powerSaving: synced.powerSaving,
          sidetone: synced.sidetone,
          rgb: {
            preset: synced.brightness === 0 ? 'off' : 'static',
            logoColor: { r: 245, g: 224, b: 39 },
            secondaryColor: { r: 168, g: 85, b: 247 },
            customColors: [
              { r: 0, g: 229, b: 255 },
              { r: 168, g: 85, b: 247 },
              { r: 245, g: 224, b: 39 },
            ],
            customTransition: 'fade',
            speed: 1,
            micColor: { r: 34, g: 197, b: 94 },
            micLedEnabled: synced.brightness > 0 || synced.operatingMode !== 'software',
            brightness: synced.brightness,
            liveModeActive: synced.operatingMode === 'software',
          },
        };
      } catch (err) {
        this.disposed = true;
        this.device.removeEventListener('inputreport', this.boundInputHandler);
        this.clearWaiter(err instanceof Error ? err : new Error(String(err)));
        if (this.device.opened) {
          await this.device.close().catch(() => undefined);
        }
        throw err;
      }
    });
  }

  async syncHeadsetSettings(): Promise<SyncedHeadsetSettings | null> {
    return this.queue.enqueue(async () => {
      if (this.disposed || !this.device.opened) return null;
      return this.readHeadsetSettingsInternal();
    });
  }

  async disconnect(): Promise<void> {
    await this.queue.enqueue(async () => {
      const wasSoftware = this.operatingMode === 'software';
      try {
        if (!this.disposed && this.device.opened && wasSoftware) {
          await this.restoreHardwareModeInternal();
        }
      } catch {
        // Best-effort restore
      } finally {
        this.disposed = true;
        this.device.removeEventListener('inputreport', this.boundInputHandler);
        this.clearWaiter(new Error('HID device disconnected'));
        if (this.device.opened) {
          await this.device.close().catch(() => undefined);
        }
        this.log({
          direction: 'INFO',
          reportId: null,
          hex: '',
          annotation: wasSoftware
            ? 'Disconnected cleanly (Hardware Mode restored)'
            : 'Disconnected cleanly',
        });
      }
    });
  }

  returnToHardwareModeImmediate(): void {
    if (this.disposed || !this.device.opened || this.operatingMode !== 'software') {
      return;
    }
    try {
      const packet = this.buildPacket(this.activeTarget, CMD_SET_PROP, [
        PROP_OPERATING_MODE,
        0x00,
        MODE_HARDWARE,
      ]);
      void this.device
        .sendReport(this.outReportId, packet as BufferSource)
        .catch(() => undefined);
      this.operatingMode = 'hardware';
      this.ledsInitialized = false;
      this.liveRgbActive = false;
    } catch {
      // Ignore unload errors
    }
  }

  async refreshBattery(): Promise<{
    headsetOnline: boolean;
    battery: BatteryReading;
  }> {
    return this.queue.enqueue(() => this.resolveTargetAndReadBattery());
  }

  async setBrightness(percent: number): Promise<boolean> {
    return this.queue.enqueue(async () => {
      const pct = Math.max(0, Math.min(100, Math.round(percent)));
      const rawVal = pct * 10;
      return this.withSoftwareMode(async () => {
        const res = await this.setProperty(this.activeTarget, PROP_BRIGHTNESS, [
          rawVal & 0xff,
          (rawVal >> 8) & 0xff,
        ]);
        if (res && res.status === STATUS_OK) {
          this.lastHwBrightness = pct;
          return true;
        }
        return false;
      });
    });
  }

  async setRgbZones(
    params: {
      logoColor: RgbColor;
      logoBrightness: number;
      micColor: RgbColor;
      micBrightness: number;
      batteryColor: RgbColor;
      batteryBrightness: number;
    },
    options?: RgbWriteOptions
  ): Promise<boolean> {
    // Drop animation frame if queue is already busy with user commands or battery polling
    if (options?.isAnimationFrame && this.queue.pendingCount > 0) {
      return true;
    }

    return this.queue.enqueue(async () => {
      if (this.disposed || !this.device.opened) return false;
      const swOk = await this.ensureSoftwareMode();
      if (!swOk) return false;
      this.liveRgbActive = true;

      if (!this.ledsInitialized) {
        await this.sendCommand(
          this.activeTarget,
          CMD_UNBIND_BUFFERS,
          [0x00],
          'HS UNBIND_BUFFERS (RGB init)',
          true,
          500
        );
        await this.sendCommand(
          this.activeTarget,
          CMD_OPEN_FILE,
          [0x00, 0x01],
          'HS OPEN_FILE 0x0001 (RealTimeRGB)',
          true,
          500
        );
        this.ledsInitialized = true;
      }

      const logoPct = Math.max(0, Math.min(100, Math.round(params.logoBrightness)));
      if (this.lastHwBrightness !== logoPct) {
        const rawBr = logoPct * 10;
        const brRes = await this.setProperty(this.activeTarget, PROP_BRIGHTNESS, [
          rawBr & 0xff,
          (rawBr >> 8) & 0xff,
        ]);
        if (brRes && brRes.status === STATUS_OK) {
          this.lastHwBrightness = logoPct;
        }
      }

      // 9-byte RRRGGGBBB zone layout: 0=Logo, 1=Battery LED, 2=Mic LED
      const data = new Array<number>(9).fill(0);

      if (logoPct > 0) {
        data[0] = clampByte(params.logoColor.r);
        data[3] = clampByte(params.logoColor.g);
        data[6] = clampByte(params.logoColor.b);
      }

      const applyProtected = (idx: number, c: RgbColor, br: number) => {
        const scale = Math.pow(Math.max(0, Math.min(100, br)) / 100, 2);
        data[idx] = clampByte(Math.round(c.r * scale));
        data[idx + 3] = clampByte(Math.round(c.g * scale));
        data[idx + 6] = clampByte(Math.round(c.b * scale));
      };

      applyProtected(1, params.batteryColor, params.batteryBrightness);
      applyProtected(2, params.micColor, params.micBrightness);

      // Throttle verbose animation-frame logs (log 1st frame + every 12th frame + all errors)
      let silentLog = false;
      if (options?.isAnimationFrame) {
        silentLog = this.animFrameLogCounter % 12 !== 0;
        this.animFrameLogCounter = (this.animFrameLogCounter + 1) % 12;
      } else {
        this.animFrameLogCounter = 0;
      }

      const writeRes = await this.sendCommand(
        this.activeTarget,
        CMD_WRITE_BUF_BEGIN,
        [0x00, 0x09, 0x00, 0x00, 0x00, ...data],
        `HS WRITE_RGB Logo(#${hexRgb(params.logoColor)}) Mic(#${hexRgb(params.micColor)})${options?.isAnimationFrame ? ' [anim]' : ''}`,
        true,
        500,
        silentLog
      );

      return Boolean(writeRes && writeRes.status === STATUS_OK);
    });
  }

  async turnOffLeds(): Promise<boolean> {
    return this.queue.enqueue(async () => {
      const swOk = await this.ensureSoftwareMode();
      if (!swOk) return false;

      // 1. Set persistent hardware brightness to 0% (keeps Logo LEDs off even after HW restore)
      const res = await this.setProperty(this.activeTarget, PROP_BRIGHTNESS, [0x00, 0x00]);
      this.lastHwBrightness = 0;

      // 2. Initialize RealTimeRGB buffer if needed and zero all 3 zones (Logo, Battery, Mic LED).
      // Protected zones (Mic + Battery LEDs) ignore OP_BRIGHTNESS=0 in Hardware Mode, so staying
      // in Software Mode with an all-zero RGB frame keeps the physical Mic LED ring fully OFF.
      if (!this.ledsInitialized) {
        await this.sendCommand(
          this.activeTarget,
          CMD_UNBIND_BUFFERS,
          [0x00],
          'HS UNBIND_BUFFERS (LEDs Off)',
          true,
          500
        );
        await this.sendCommand(
          this.activeTarget,
          CMD_OPEN_FILE,
          [0x00, 0x01],
          'HS OPEN_FILE 0x0001 (RealTimeRGB)',
          true,
          500
        );
        this.ledsInitialized = true;
      }

      const writeRes = await this.sendCommand(
        this.activeTarget,
        CMD_WRITE_BUF_BEGIN,
        [0x00, 0x09, 0x00, 0x00, 0x00, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        'HS WRITE_RGB All Off (Logo + Battery + Mic LED)',
        true,
        500
      );

      this.liveRgbActive = true;
      return Boolean(
        (res && res.status === STATUS_OK) || (writeRes && writeRes.status === STATUS_OK)
      );
    });
  }

  async setSleepTimer(minutes: number): Promise<SleepTimerState | null> {
    return this.queue.enqueue(async () => {
      const clamped = Math.max(0, Math.min(90, Math.round(minutes)));
      const enabled = clamped > 0;
      return this.withSoftwareMode(async () => {
        const enRes = await this.setProperty(this.activeTarget, PROP_SLEEP_ENABLED, [
          enabled ? 0x01 : 0x00,
        ]);
        if (!enRes || enRes.status !== STATUS_OK) return null;

        if (enabled) {
          const ms = clamped * 60 * 1000;
          const toRes = await this.setProperty(
            this.activeTarget,
            PROP_SLEEP_TIMEOUT_NORMAL,
            [ms & 0xff, (ms >> 8) & 0xff, (ms >> 16) & 0xff, (ms >> 24) & 0xff]
          );
          if (!toRes || toRes.status !== STATUS_OK) return null;
        }
        return { enabled, minutes: clamped };
      });
    });
  }

  async setPowerSaving(enabled: boolean): Promise<boolean> {
    return this.queue.enqueue(async () => {
      return this.withSoftwareMode(async () => {
        const res = await this.setProperty(this.activeTarget, PROP_POWER_SAVING, [
          enabled ? 0x01 : 0x00,
        ]);
        return Boolean(res && res.status === STATUS_OK);
      });
    });
  }

  async setSidetone(enabled: boolean, level: number): Promise<boolean> {
    return this.queue.enqueue(async () => {
      if (this.sidetoneSupported === false) return false;
      const pct = Math.max(0, Math.min(100, Math.round(level)));
      const rawLevel = Math.round(pct) * 10; // 0..1000 step 10

      // SAFETY: Never send ANC opcode 0xD1 on Virtuoso (known to lock up MCU firmware)
      return this.withSoftwareMode(async () => {
        const toggleRes = await this.setProperty(this.activeTarget, PROP_SIDETONE_MUTED, [
          enabled && pct > 0 ? 0x01 : 0x00,
        ]);
        if (!toggleRes || toggleRes.status !== STATUS_OK) return false;

        if (enabled && pct > 0) {
          const lvlRes = await this.setProperty(this.activeTarget, PROP_SIDETONE_LEVEL, [
            rawLevel & 0xff,
            (rawLevel >> 8) & 0xff,
          ]);
          return Boolean(lvlRes && lvlRes.status === STATUS_OK);
        }
        return true;
      });
    });
  }

  async sendHeartbeat(): Promise<boolean> {
    return this.queue.enqueue(async () => {
      if (this.disposed || !this.device.opened) return false;
      if (this.operatingMode !== 'software') return true;
      const res = await this.getProperty(this.activeTarget, PROP_HEARTBEAT_PID, 500);
      return Boolean(res && res.status === STATUS_OK);
    });
  }

  async returnToHardwareMode(): Promise<boolean> {
    return this.queue.enqueue(() => this.restoreHardwareModeInternal());
  }

  async resetToDefaults(): Promise<{
    brightness: number;
    sleepTimer: SleepTimerState;
    powerSaving: boolean | null;
    sidetoneEnabled: boolean;
    sidetoneLevel: number;
  }> {
    return this.queue.enqueue(async () => {
      this.log({
        direction: 'INFO',
        reportId: null,
        hex: '',
        annotation: 'Resetting headset hardware settings to factory defaults...',
      });

      await this.ensureSoftwareMode();
      try {
        // 1. Hardware brightness -> 100% (1000 = 0x03E8)
        await this.setProperty(this.activeTarget, PROP_BRIGHTNESS, [0xe8, 0x03]);
        this.lastHwBrightness = 100;

        // 2. Sleep timer -> enabled, 10 minutes (600,000 ms = 0x000927C0)
        await this.setProperty(this.activeTarget, PROP_SLEEP_ENABLED, [0x01]);
        const defaultMs = 10 * 60 * 1000;
        await this.setProperty(this.activeTarget, PROP_SLEEP_TIMEOUT_NORMAL, [
          defaultMs & 0xff,
          (defaultMs >> 8) & 0xff,
          (defaultMs >> 16) & 0xff,
          (defaultMs >> 24) & 0xff,
        ]);

        // 3. Power saving -> OFF (if supported)
        if (this.powerSavingSupported) {
          await this.setProperty(this.activeTarget, PROP_POWER_SAVING, [0x00]);
        }

        // 4. Sidetone -> OFF (if supported via HID)
        if (this.sidetoneSupported === true) {
          await this.setProperty(this.activeTarget, PROP_SIDETONE_MUTED, [0x00]);
        }
      } finally {
        // 5. Return to Hardware Mode so factory onboard lighting & mic-mute button take over
        await this.restoreHardwareModeInternal();
      }

      return {
        brightness: 100,
        sleepTimer: { enabled: true, minutes: 10 },
        powerSaving: this.powerSavingSupported ? false : null,
        sidetoneEnabled: false,
        sidetoneLevel: 0,
      };
    });
  }

  async scanProperties(): Promise<PropertyScanResult[]> {
    return this.queue.enqueue(async () => {
      // Strictly read-only GET scan of documented Corsair Bragi properties
      const propsToScan: { id: number; name: string }[] = [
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

      const results: PropertyScanResult[] = [];
      for (const p of propsToScan) {
        const res = await this.getProperty(this.activeTarget, p.id, 500);
        if (!res) {
          results.push({
            propId: p.id,
            name: p.name,
            supported: false,
            statusCode: null,
            rawHex: '',
            decoded: 'Timeout',
          });
          continue;
        }
        const ok = res.status === STATUS_OK;
        const u16 = this.readUint16LE(res.payload);
        const u32 = this.readUint32LE(res.payload);
        let decoded = String(u16);
        if (p.id === 0x0f) decoded = `${Math.round(u16 / 10)}% (${u16})`;
        else if (p.id === 0x10) decoded = u16 === 1 ? 'Charging (1)' : u16 === 2 ? 'Discharging (2)' : String(u16);
        else if (p.id === 0x02) decoded = `${Math.round(u16 / 10)}% (${u16})`;
        else if (p.id === 0x03) decoded = res.payload[0] === 1 ? 'Hardware (1)' : res.payload[0] === 2 ? 'Software (2)' : String(res.payload[0]);
        else if (p.id === 0x0e || p.id === 0x37) decoded = `${Math.round(u32 / 60000)} min (${u32} ms)`;
        else if (p.id === 0x13 || p.id === 0x14) decoded = this.parseFirmware(res.payload) ?? formatHexBytes(res.payload, 4);
        else if (p.id === 0x53) decoded = `${u16} mV`;
        else if (p.id === 0x11 || p.id === 0x12) decoded = formatHex(u16, 4);

        results.push({
          propId: p.id,
          name: p.name,
          supported: ok,
          statusCode: res.status,
          rawHex: formatHexBytes(res.payload, 4),
          decoded: ok ? decoded : '—',
        });
      }
      return results;
    });
  }

  getDiagnostics(): HidDeviceDiagnostics {
    return {
      vendorId: formatHex(this.device.vendorId, 4),
      productId: formatHex(this.device.productId, 4),
      productName: this.device.productName || 'Unknown Corsair Device',
      opened: this.device.opened,
      modelName: this.model?.name ?? 'Unlisted Corsair Model',
      supportStatus: this.model?.status ?? 'Unknown',
      protocol: this.family,
      dongleFirmware: this.dongleFirmware,
      headsetFirmware: this.headsetFirmware,
      userAgent: navigator.userAgent,
      collections: dumpHidCollections(this.device),
    };
  }
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function hexRgb(c: RgbColor): string {
  return [c.r, c.g, c.b]
    .map((v) => clampByte(v).toString(16).toUpperCase().padStart(2, '0'))
    .join('');
}

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
