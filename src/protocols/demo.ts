import { DEMO_MODEL } from '../devices/registry';
import {
  CORSAIR_VID,
  type BatteryReading,
  type HeadsetModel,
  type HeadsetTelemetry,
  type HidDeviceDiagnostics,
  type OperatingMode,
  type PropertyScanResult,
  type RgbColor,
  type SleepTimerState,
} from '../devices/types';
import {
  computeBatteryThreshold,
  type HeadsetProtocol,
  type LogCallback,
  type RgbWriteOptions,
} from './base';

/**
 * Interactive WebHID simulator so anyone visiting GitHub Pages without a
 * physical Corsair headset connected can test the entire UI and HID Inspector.
 */
export class DemoHeadsetProtocol implements HeadsetProtocol {
  readonly family = 'demo';
  readonly model: HeadsetModel = DEMO_MODEL;

  private readonly log: LogCallback;
  private percent = 82;
  private charging = false;
  private brightness = 85;
  private operatingMode: OperatingMode = 'hardware';
  private sleepTimer: SleepTimerState = { enabled: true, minutes: 15 };
  private powerSaving = false;
  private sidetoneEnabled = true;
  private sidetoneLevel = 35;
  private animLogCounter = 0;

  constructor(log: LogCallback) {
    this.log = log;
  }

  isQueueBusy(): boolean {
    return false;
  }

  private emitFakeExchange(txHex: string, rxHex: string, annotation: string): void {
    this.log({
      direction: 'TX',
      reportId: 0x02,
      hex: txHex,
      annotation: `[DEMO] ${annotation}`,
    });
    this.log({
      direction: 'RX',
      reportId: 0x01,
      hex: rxHex,
      annotation: `[DEMO] Reply OK`,
      status: 'OK',
    });
  }

  async connect(): Promise<HeadsetTelemetry> {
    this.log({
      direction: 'INFO',
      reportId: null,
      hex: '',
      annotation: '[DEMO] Connected virtual Corsair Virtuoso RGB Wireless (PID 0x0A4A)',
    });
    this.emitFakeExchange(
      '08 02 13 00 00 00 00 00',
      '00 02 00 05 0B 3B 00 00',
      'RX GET FirmwareVersion (0x13)'
    );
    this.emitFakeExchange(
      '09 02 0F 00 00 00 00 00',
      '01 02 00 34 03 00 00 00',
      'HS GET BatteryLevel (0x0F) -> 820 (82%)'
    );

    return {
      connected: true,
      headsetOnline: true,
      connectionMode: 'demo',
      model: this.model,
      productName: 'CORSAIR VIRTUOSO Wireless Gaming Headset (Simulated)',
      vendorId: CORSAIR_VID,
      productId: 0x0a4a,
      operatingMode: 'hardware',
      dongleFirmware: 'v5.11.59',
      headsetFirmware: 'v5.17.130',
      pollingRateHz: 1000,
      battery: this.currentBattery(),
      sleepTimer: { ...this.sleepTimer },
      powerSaving: this.powerSaving,
      sidetone: {
        supported: true,
        enabled: this.sidetoneEnabled,
        level: this.sidetoneLevel,
      },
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
        brightness: this.brightness,
        liveModeActive: false,
      },
    };
  }

  private currentBattery(): BatteryReading {
    return {
      percent: this.percent,
      charging: this.charging,
      voltageMv: 3820 + Math.round(this.percent * 3.8),
      threshold: computeBatteryThreshold(this.percent),
      updatedAt: Date.now(),
    };
  }

  async disconnect(): Promise<void> {
    this.log({
      direction: 'INFO',
      reportId: null,
      hex: '',
      annotation: '[DEMO] Simulator disconnected',
    });
  }

  async refreshBattery(): Promise<{ headsetOnline: boolean; battery: BatteryReading }> {
    // Gently drift battery on manual refresh in demo mode so users see live updates
    if (this.charging) {
      this.percent = Math.min(100, this.percent + 2);
      if (this.percent >= 100) this.charging = false;
    } else {
      this.percent = Math.max(12, this.percent - 1);
      if (this.percent <= 14) this.charging = true;
    }
    const raw = this.percent * 10;
    const lo = (raw & 0xff).toString(16).toUpperCase().padStart(2, '0');
    const hi = ((raw >> 8) & 0xff).toString(16).toUpperCase().padStart(2, '0');
    this.emitFakeExchange(
      '09 02 0F 00 00 00 00 00',
      `01 02 00 ${lo} ${hi} 00 00 00`,
      `HS GET BatteryLevel (0x0F) -> ${raw} (${this.percent}%)`
    );
    return { headsetOnline: true, battery: this.currentBattery() };
  }

  async setBrightness(percent: number): Promise<boolean> {
    this.brightness = Math.max(0, Math.min(100, Math.round(percent)));
    const raw = this.brightness * 10;
    const lo = (raw & 0xff).toString(16).toUpperCase().padStart(2, '0');
    const hi = ((raw >> 8) & 0xff).toString(16).toUpperCase().padStart(2, '0');
    this.emitFakeExchange(
      `09 01 02 00 ${lo} ${hi} 00 00`,
      '01 01 00 00 00 00 00 00',
      `HS SET Brightness (0x02) -> ${this.brightness}%`
    );
    return true;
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
    this.brightness = params.logoBrightness;
    this.operatingMode = 'software';
    const shouldLog = !options?.isAnimationFrame || this.animLogCounter % 12 === 0;
    this.animLogCounter = options?.isAnimationFrame ? (this.animLogCounter + 1) % 12 : 0;

    if (shouldLog) {
      const r = params.logoColor.r.toString(16).toUpperCase().padStart(2, '0');
      const g = params.logoColor.g.toString(16).toUpperCase().padStart(2, '0');
      const b = params.logoColor.b.toString(16).toUpperCase().padStart(2, '0');
      this.log({
        direction: 'TX',
        reportId: 0x02,
        hex: `09 06 00 09 00 00 00 ${r} 00 00 ${g} 00 00 ${b}`,
        annotation: `[DEMO] HS WRITE_RGB Logo(#${r}${g}${b})${options?.isAnimationFrame ? ' [anim]' : ''}`,
      });
    }
    return true;
  }

  async turnOffLeds(): Promise<boolean> {
    this.brightness = 0;
    this.operatingMode = 'software';
    this.emitFakeExchange(
      '09 06 00 09 00 00 00 00 00 00 00 00 00 00',
      '01 06 00 00 00 00 00 00',
      'HS Brightness 0% + WRITE_RGB All Off (Logo + Battery + Mic LED in SW Mode)'
    );
    return true;
  }

  async setSleepTimer(minutes: number): Promise<SleepTimerState | null> {
    const mins = Math.max(0, Math.min(90, Math.round(minutes)));
    this.sleepTimer = { enabled: mins > 0, minutes: mins };
    this.emitFakeExchange(
      `09 01 0D 00 ${mins > 0 ? '01' : '00'} 00 00 00`,
      '01 01 00 00 00 00 00 00',
      `HS SET SleepTimer -> ${mins > 0 ? `${mins} min` : 'Disabled'}`
    );
    return { ...this.sleepTimer };
  }

  async setPowerSaving(enabled: boolean): Promise<boolean> {
    this.powerSaving = enabled;
    this.emitFakeExchange(
      `09 01 0B 00 ${enabled ? '01' : '00'} 00 00 00`,
      '01 01 00 00 00 00 00 00',
      `HS SET PowerSaving -> ${enabled ? 'ON' : 'OFF'}`
    );
    return true;
  }

  async setSidetone(enabled: boolean, level: number): Promise<boolean> {
    this.sidetoneEnabled = enabled;
    this.sidetoneLevel = Math.max(0, Math.min(100, Math.round(level)));
    this.emitFakeExchange(
      `09 01 47 00 ${((this.sidetoneLevel * 10) & 0xff).toString(16).toUpperCase().padStart(2, '0')} 00`,
      '01 01 00 00 00 00 00 00',
      `HS SET Sidetone -> ${enabled ? `${this.sidetoneLevel}%` : 'Muted'}`
    );
    return true;
  }

  async sendHeartbeat(): Promise<boolean> {
    return true;
  }

  async returnToHardwareMode(): Promise<boolean> {
    this.operatingMode = 'hardware';
    this.emitFakeExchange(
      '09 01 03 00 01 00 00 00',
      '01 01 00 00 00 00 00 00',
      'HS SET OperatingMode -> Hardware (0x01)'
    );
    return true;
  }

  returnToHardwareModeImmediate(): void {
    this.operatingMode = 'hardware';
  }

  async resetToDefaults(): Promise<{
    brightness: number;
    sleepTimer: SleepTimerState;
    powerSaving: boolean | null;
    sidetoneEnabled: boolean;
    sidetoneLevel: number;
  }> {
    this.brightness = 100;
    this.operatingMode = 'hardware';
    this.sleepTimer = { enabled: true, minutes: 10 };
    this.powerSaving = false;
    this.sidetoneEnabled = false;
    this.sidetoneLevel = 0;
    this.emitFakeExchange(
      '09 01 02 00 E8 03 00 00',
      '01 01 00 00 00 00 00 00',
      'RESET DEFAULTS -> Brightness 100%, Sleep 10m, HW Mode'
    );
    return {
      brightness: 100,
      sleepTimer: { enabled: true, minutes: 10 },
      powerSaving: false,
      sidetoneEnabled: false,
      sidetoneLevel: 0,
    };
  }

  async scanProperties(): Promise<PropertyScanResult[]> {
    this.log({
      direction: 'INFO',
      reportId: null,
      hex: '',
      annotation: '[DEMO] Completed read-only Bragi GET property scan (12 properties)',
    });
    return [
      { propId: 0x01, name: 'PollingRate', supported: false, statusCode: 0x05, rawHex: '00 00 00 00', decoded: '—' },
      { propId: 0x02, name: 'Brightness', supported: true, statusCode: 0x00, rawHex: 'E8 03 00 00', decoded: `${this.brightness}% (${this.brightness * 10})` },
      {
        propId: 0x03,
        name: 'OperatingMode',
        supported: true,
        statusCode: 0x00,
        rawHex: this.operatingMode === 'software' ? '02 00 00 00' : '01 00 00 00',
        decoded: this.operatingMode === 'software' ? 'Software (2)' : 'Hardware (1)',
      },
      { propId: 0x0b, name: 'PowerSaving', supported: false, statusCode: 0x05, rawHex: '00 00 00 00', decoded: '—' },
      { propId: 0x0d, name: 'SleepEnabled', supported: true, statusCode: 0x00, rawHex: '01 00 00 00', decoded: this.sleepTimer.enabled ? '1' : '0' },
      { propId: 0x0e, name: 'SleepTimeoutNormal', supported: true, statusCode: 0x00, rawHex: 'C0 27 09 00', decoded: `${this.sleepTimer.minutes} min` },
      { propId: 0x0f, name: 'BatteryLevel', supported: true, statusCode: 0x00, rawHex: '34 03 00 00', decoded: `${this.percent}% (${this.percent * 10})` },
      { propId: 0x10, name: 'ChargeStatus', supported: true, statusCode: 0x00, rawHex: '02 00 00 00', decoded: this.charging ? 'Charging (1)' : 'Discharging (2)' },
      { propId: 0x13, name: 'FirmwareVersion', supported: true, statusCode: 0x00, rawHex: '00 11 95 00', decoded: 'v0.17.149' },
      { propId: 0x46, name: 'SidetoneMuted', supported: true, statusCode: 0x00, rawHex: '01 00 00 00', decoded: this.sidetoneEnabled ? '1' : '0' },
      { propId: 0x47, name: 'SidetoneLevel', supported: true, statusCode: 0x00, rawHex: '5E 01 00 00', decoded: `${this.sidetoneLevel}%` },
      { propId: 0x53, name: 'BatteryVoltageMv', supported: true, statusCode: 0x00, rawHex: 'C1 0E 00 00', decoded: '3777 mV' },
    ];
  }

  getDiagnostics(): HidDeviceDiagnostics {
    return {
      vendorId: '0x1B1C',
      productId: '0x0A4A',
      productName: 'CORSAIR VIRTUOSO Wireless Gaming Headset (Demo)',
      opened: true,
      modelName: this.model.name,
      supportStatus: 'Verified',
      protocol: 'demo (virtuoso-bragi simulator)',
      dongleFirmware: 'v5.11.59',
      headsetFirmware: 'v5.17.130',
      userAgent: navigator.userAgent,
      collections: [
        {
          usagePage: '0xFF42',
          usage: '0x0001',
          inputReports: [{ reportId: '0x01', byteLength: 63 }],
          outputReports: [{ reportId: '0x02', byteLength: 63 }],
          featureReports: [{ reportId: '0x0C', byteLength: 63 }],
        },
      ],
    };
  }
}
