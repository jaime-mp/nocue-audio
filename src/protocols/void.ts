import type {
  BatteryReading,
  HeadsetModel,
  HeadsetTelemetry,
  HidDeviceDiagnostics,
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
} from './base';
import { VirtuosoBragiProtocol } from './virtuoso';

/**
 * Experimental protocol adapter for legacy Corsair VOID & HS70 headsets
 * (UsagePage 0xFFC5, 0xC9 0x64 battery query, 0xC8 lights toggle, 0xCA 0x02 sound).
 * Based on Sapd/HeadsetControl `corsair_void_rich.hpp`.
 */
export class VoidLegacyProtocol implements HeadsetProtocol {
  readonly family = 'void-legacy';
  readonly model: HeadsetModel | null;

  private readonly device: HIDDevice;
  private readonly log: LogCallback;
  private readonly queue = new SerialTaskQueue();

  private waiter: { resolve: (raw: Uint8Array | null) => void; timer: ReturnType<typeof setTimeout> } | null = null;
  private disposed = false;
  private readonly boundInputHandler: (event: HIDInputReportEvent) => void;

  constructor(device: HIDDevice, model: HeadsetModel | null, log: LogCallback) {
    this.device = device;
    this.model = model;
    this.log = log;
    this.boundInputHandler = (ev) => this.handleInput(ev);
  }

  isQueueBusy(): boolean {
    return this.queue.pendingCount > 0;
  }

  private clearWaiter(value: Uint8Array | null = null): void {
    if (!this.waiter) return;
    const current = this.waiter;
    this.waiter = null;
    clearTimeout(current.timer);
    current.resolve(value);
  }

  private handleInput(event: HIDInputReportEvent): void {
    const raw = new Uint8Array(
      event.data.buffer,
      event.data.byteOffset,
      event.data.byteLength
    );
    this.log({
      direction: 'RX',
      reportId: event.reportId,
      hex: formatHexBytes(raw, 12),
      annotation: 'VOID Legacy Input Report',
    });
    if (this.waiter) {
      this.clearWaiter(raw);
    }
  }

  private async queryBatteryLegacy(): Promise<{
    headsetOnline: boolean;
    battery: BatteryReading;
  }> {
    if (this.disposed || !this.device.opened) {
      throw new Error('HID device is not open');
    }
    const req = new Uint8Array([0x64]);
    const replyPromise = new Promise<Uint8Array | null>((resolve) => {
      this.clearWaiter(null);
      const timer = setTimeout(() => {
        this.waiter = null;
        resolve(null);
      }, 450);
      this.waiter = { resolve, timer };
    });

    this.log({
      direction: 'TX',
      reportId: 0xc9,
      hex: formatHexBytes(req),
      annotation: 'VOID GET Battery (0xC9 0x64)',
    });
    try {
      await this.device.sendReport(0xc9, req as BufferSource);
    } catch (err) {
      this.clearWaiter(null);
      throw err;
    }

    const raw = await replyPromise;
    if (!raw || raw.length < 4) {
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

    const statusByte = raw[3];
    if (statusByte === 0) {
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

    const percent = Math.min(100, raw[1] & 0x7f);
    const charging = statusByte === 4 || statusByte === 5;
    return {
      headsetOnline: true,
      battery: {
        percent,
        charging,
        voltageMv: null,
        threshold: computeBatteryThreshold(percent),
        updatedAt: Date.now(),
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
        const { headsetOnline, battery } = await this.queryBatteryLegacy();

        return {
          connected: true,
          headsetOnline,
          connectionMode: this.model?.connectionMode ?? 'wireless',
          model: this.model,
          productName: this.device.productName || this.model?.name || 'Corsair VOID',
          vendorId: this.device.vendorId,
          productId: this.device.productId,
          operatingMode: 'hardware',
          dongleFirmware: null,
          headsetFirmware: null,
          pollingRateHz: null,
          battery,
          sleepTimer: { enabled: false, minutes: 10 },
          powerSaving: null,
          sidetone: { supported: false, enabled: false, level: 0 },
          rgb: {
            preset: 'static',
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
            micLedEnabled: true,
            brightness: 100,
            liveModeActive: false,
          },
        };
      } catch (err) {
        this.disposed = true;
        this.device.removeEventListener('inputreport', this.boundInputHandler);
        this.clearWaiter(null);
        if (this.device.opened) {
          await this.device.close().catch(() => undefined);
        }
        throw err;
      }
    });
  }

  async disconnect(): Promise<void> {
    await this.queue.enqueue(async () => {
      this.disposed = true;
      this.device.removeEventListener('inputreport', this.boundInputHandler);
      this.clearWaiter(null);
      if (this.device.opened) {
        await this.device.close().catch(() => undefined);
      }
    });
  }

  async refreshBattery(): Promise<{ headsetOnline: boolean; battery: BatteryReading }> {
    return this.queue.enqueue(() => this.queryBatteryLegacy());
  }

  async setBrightness(percent: number): Promise<boolean> {
    return this.queue.enqueue(async () => {
      if (this.disposed || !this.device.opened) return false;
      const on = percent > 0;
      const payload = new Uint8Array([on ? 0x00 : 0x01, 0x00]);
      this.log({
        direction: 'TX',
        reportId: 0xc8,
        hex: formatHexBytes(payload),
        annotation: `VOID Lights ${on ? 'ON' : 'OFF'} (0xC8)`,
      });
      await this.device.sendReport(0xc8, payload as BufferSource);
      return true;
    });
  }

  async setRgbZones(_params: {
    logoColor: RgbColor;
    logoBrightness: number;
    micColor: RgbColor;
    micBrightness: number;
    batteryColor: RgbColor;
    batteryBrightness: number;
  }): Promise<boolean> {
    return this.setBrightness(_params.logoBrightness);
  }

  async turnOffLeds(): Promise<boolean> {
    return this.setBrightness(0);
  }

  async setSleepTimer(_minutes: number): Promise<SleepTimerState | null> {
    return null;
  }

  async setPowerSaving(_enabled: boolean): Promise<boolean> {
    return false;
  }

  async setSidetone(_enabled: boolean, _level: number): Promise<boolean> {
    return false;
  }

  async sendHeartbeat(): Promise<boolean> {
    return true;
  }

  async returnToHardwareMode(): Promise<boolean> {
    return true;
  }

  async resetToDefaults(): Promise<{
    brightness: number;
    sleepTimer: SleepTimerState;
    powerSaving: boolean | null;
    sidetoneEnabled: boolean;
    sidetoneLevel: number;
  }> {
    await this.setBrightness(100);
    return {
      brightness: 100,
      sleepTimer: { enabled: false, minutes: 10 },
      powerSaving: null,
      sidetoneEnabled: false,
      sidetoneLevel: 0,
    };
  }

  async scanProperties(): Promise<PropertyScanResult[]> {
    return [];
  }

  getDiagnostics(): HidDeviceDiagnostics {
    return {
      vendorId: formatHex(this.device.vendorId, 4),
      productId: formatHex(this.device.productId, 4),
      productName: this.device.productName || 'Corsair VOID',
      opened: this.device.opened,
      modelName: this.model?.name ?? 'Corsair VOID (Experimental)',
      supportStatus: this.model?.status ?? 'Experimental',
      protocol: this.family,
      dongleFirmware: null,
      headsetFirmware: null,
      userAgent: navigator.userAgent,
      collections: dumpHidCollections(this.device),
    };
  }
}

/**
 * Experimental protocol adapter for Corsair VOID Wireless v2 (0x2A08) and
 * Virtuoso MAX (0x2A02), which use Corsair's V2W / Bragi property transport.
 */
export class VoidV2WProtocol extends VirtuosoBragiProtocol {
  override readonly family = 'void-v2w';

  constructor(device: HIDDevice, model: HeadsetModel | null, log: LogCallback) {
    super(device, model, log);
  }
}
