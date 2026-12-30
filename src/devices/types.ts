export const CORSAIR_VID = 0x1b1c;

export type SupportStatus = 'Verified' | 'Experimental';

export type ConnectionMode = 'wireless' | 'wired' | 'demo';

export type ProtocolFamily =
  | 'virtuoso-bragi'
  | 'hs-bragi'
  | 'void-v2w'
  | 'void-legacy'
  | 'demo';

export type RgbPreset =
  | 'static'
  | 'breathing'
  | 'spectrum'
  | 'dual'
  | 'custom'
  | 'voice'
  | 'battery'
  | 'off';

export type RgbSpeed = 0.5 | 1 | 2;

export type RgbSequenceTransition = 'fade' | 'step';

export type OperatingMode = 'hardware' | 'software' | 'unknown';

export type BatteryThreshold =
  | 'critical'
  | 'low'
  | 'medium'
  | 'high'
  | 'charged'
  | 'unknown';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface HeadsetCapabilities {
  battery: boolean;
  chargingState: boolean;
  batteryVoltage: boolean;
  brightness: boolean;
  rgbLogo: boolean;
  rgbMicLed: boolean;
  rgbBatteryLed: boolean;
  sleepTimer: boolean;
  powerSaving: boolean;
  sidetone: 'hid' | 'probe' | 'os-mixer';
  voicePrompts: 'hid' | 'software-only';
  hardwareEq: boolean;
}

export type HeadsetSeries = 'Virtuoso' | 'HS' | 'VOID';

export interface HeadsetModel {
  id: string;
  name: string;
  series: HeadsetSeries;
  pid: number;
  connectionMode: Exclude<ConnectionMode, 'demo'>;
  protocol: Exclude<ProtocolFamily, 'demo'>;
  status: SupportStatus;
  usagePage: number;
  usage: number;
  capabilities: HeadsetCapabilities;
  notes?: string;
}

export interface BatteryReading {
  percent: number | null;
  charging: boolean | null;
  voltageMv: number | null;
  threshold: BatteryThreshold;
  updatedAt: number | null;
}

export interface SleepTimerState {
  enabled: boolean;
  minutes: number;
}

export interface SidetoneState {
  supported: boolean | null;
  enabled: boolean;
  level: number; // 0-100
}

export interface RgbState {
  preset: RgbPreset;
  logoColor: RgbColor;
  secondaryColor: RgbColor;
  customColors: RgbColor[];
  customTransition: RgbSequenceTransition;
  speed: RgbSpeed;
  micColor: RgbColor;
  micLedEnabled: boolean;
  brightness: number; // 0-100
  liveModeActive: boolean;
}

export interface HeadsetTelemetry {
  connected: boolean;
  headsetOnline: boolean;
  connectionMode: ConnectionMode;
  model: HeadsetModel | null;
  productName: string;
  vendorId: number;
  productId: number;
  operatingMode: OperatingMode;
  dongleFirmware: string | null;
  headsetFirmware: string | null;
  pollingRateHz: number | null;
  battery: BatteryReading;
  sleepTimer: SleepTimerState;
  powerSaving: boolean | null;
  sidetone: SidetoneState;
  rgb: RgbState;
}

export interface BatterySample {
  ts: number;
  percent: number;
  voltageMv: number | null;
  charging: boolean | null;
}

export interface PropertyScanResult {
  propId: number;
  name: string;
  supported: boolean;
  statusCode: number | null;
  rawHex: string;
  decoded: string;
}

export interface HidLogEntry {
  id: number;
  timestamp: string;
  direction: 'TX' | 'RX' | 'INFO' | 'ERR';
  reportId: number | null;
  hex: string;
  annotation: string;
  status?: string;
}

export interface HidCollectionDump {
  usagePage: string;
  usage: string;
  inputReports: { reportId: string; byteLength: number }[];
  outputReports: { reportId: string; byteLength: number }[];
  featureReports: { reportId: string; byteLength: number }[];
}

export interface HidDeviceDiagnostics {
  vendorId: string;
  productId: string;
  productName: string;
  opened: boolean;
  modelName: string;
  supportStatus: SupportStatus | 'Unknown';
  protocol: string;
  dongleFirmware: string | null;
  headsetFirmware: string | null;
  userAgent: string;
  collections: HidCollectionDump[];
}

export const OFFICIAL_EQ_FREQUENCIES = [
  32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000,
] as const;

export const OFFICIAL_EQ_PRESETS: Record<string, readonly number[]> = {
  'Pure Direct': [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Movie Theater': [-1, 2, 1, 1, 3, 4, 3, 1, 1, 3],
  'FPS Competition': [-2, -2, 1, 2, 1, 2, 4, 5, 2, 4],
  'Clear Chat': [-2, -1, 1, 4, 5, 4, 2, 2, 1, 1],
  'Bass Boost': [4, 6, 4, 0, -3, -3, -2, 1, 2, 2],
};
