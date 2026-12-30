import {
  buildBragiReport,
  buildRgbZonePayload,
  CHARGE_CHARGING,
  CHARGE_DISCHARGING,
  CMD_GET_PROP,
  CMD_OPEN_FILE,
  CMD_SET_PROP,
  CMD_UNBIND_BUFFERS,
  CMD_WRITE_BUF_BEGIN,
  EP_HEADSET,
  EP_RECEIVER,
  formatHex,
  formatHexBytes,
  MODE_HARDWARE,
  MODE_SOFTWARE,
  parseColorInput,
  parseFirmwareVersion,
  PROP_BATTERY_LEVEL,
  PROP_BATTERY_STATUS,
  PROP_BATTERY_VOLTAGE,
  PROP_BRIGHTNESS,
  PROP_FIRMWARE_VERSION,
  PROP_OPERATING_MODE,
  PROP_POLLING_RATE,
  PROP_POWER_SAVING,
  PROP_SIDETONE_LEVEL,
  PROP_SIDETONE_MUTED,
  PROP_SLEEP_ENABLED,
  PROP_SLEEP_TIMEOUT_NORMAL,
  readUint16LE,
  readUint32LE,
  SCAN_PROPERTIES,
  STATUS_NO_PROPERTY,
  STATUS_OK,
  STATUS_SUBDEVICE_OFFLINE,
  type BragiReply,
  type RgbColor,
} from './bragi.js';
import type { HidSession, HidTransport } from './transport.js';

export type ProfileName = 'gaming' | 'stealth' | 'max_battery' | 'night';

export interface HeadsetStatus {
  model: string;
  vendorId: string;
  productId: string;
  connectionMode: 'wireless' | 'wired';
  backend: string;
  headsetOnline: boolean;
  dongleFirmware: string | null;
  headsetFirmware: string | null;
  operatingMode: 'hardware' | 'software' | 'unknown';
  battery: {
    percent: number | null;
    charging: boolean | null;
    voltageMv: number | null;
    threshold: 'critical' | 'low' | 'medium' | 'high' | 'charged' | 'unknown';
  };
  brightnessPercent: number | null;
  sleepTimer: {
    enabled: boolean;
    minutes: number;
  } | null;
  powerSaving: boolean | null;
  sidetoneSupported: boolean;
}

export interface PropertyScanEntry {
  propId: string;
  name: string;
  supported: boolean;
  statusCode: string | null;
  rawHex: string;
  decoded: string;
}

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function computeThreshold(pct: number | null): HeadsetStatus['battery']['threshold'] {
  if (pct === null) return 'unknown';
  if (pct <= 15) return 'critical';
  if (pct <= 30) return 'low';
  if (pct <= 50) return 'medium';
  if (pct <= 97) return 'high';
  return 'charged';
}

export class CorsairHeadsetController {
  private readonly transport: HidTransport;

  constructor(transport: HidTransport) {
    this.transport = transport;
  }

  private async getProp(
    session: HidSession,
    target: number,
    propId: number,
    timeoutMs = 750
  ): Promise<BragiReply | null> {
    return session.exchange({
      target,
      cmd: CMD_GET_PROP,
      report: buildBragiReport(target, CMD_GET_PROP, [propId]),
      timeoutMs,
    });
  }

  private async setProp(
    session: HidSession,
    target: number,
    propId: number,
    valueBytes: number[],
    timeoutMs = 800
  ): Promise<BragiReply | null> {
    return session.exchange({
      target,
      cmd: CMD_SET_PROP,
      report: buildBragiReport(target, CMD_SET_PROP, [propId, 0x00, ...valueBytes]),
      timeoutMs,
    });
  }

  private async sendCmd(
    session: HidSession,
    target: number,
    cmd: number,
    extra: number[],
    timeoutMs = 750
  ): Promise<BragiReply | null> {
    return session.exchange({
      target,
      cmd,
      report: buildBragiReport(target, cmd, extra),
      timeoutMs,
    });
  }

  private async resolveTargetAndBattery(session: HidSession): Promise<{
    target: number | null;
    percent: number | null;
  }> {
    const candidates =
      session.device.connectionMode === 'wired'
        ? [EP_RECEIVER, EP_HEADSET]
        : [EP_HEADSET, EP_RECEIVER];

    for (const target of candidates) {
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await this.getProp(session, target, PROP_BATTERY_LEVEL, 500);
        if (!res) break;
        if (res.status === STATUS_NO_PROPERTY || res.status === STATUS_SUBDEVICE_OFFLINE) {
          break;
        }
        if (res.status !== STATUS_OK) continue;
        const raw = readUint16LE(res.payload);
        // Filter documented phantom 0% and stale >1000 Slipstream readings
        if (raw >= 10 && raw <= 1000) {
          return { target, percent: Math.min(100, Math.max(0, Math.round(raw / 10))) };
        }
        await delay(35);
      }
    }
    return { target: null, percent: null };
  }

  async getStatus(): Promise<HeadsetStatus> {
    return this.transport.withDevice(async (session) => {
      let dongleFirmware: string | null = null;
      if (session.device.connectionMode !== 'wired') {
        const rxFw = await this.getProp(session, EP_RECEIVER, PROP_FIRMWARE_VERSION, 400);
        if (rxFw && rxFw.status === STATUS_OK) {
          dongleFirmware = parseFirmwareVersion(rxFw.payload);
        }
      }

      const { target, percent } = await this.resolveTargetAndBattery(session);
      if (target === null) {
        return {
          model: session.device.modelName,
          vendorId: formatHex(session.device.vendorId, 4),
          productId: formatHex(session.device.productId, 4),
          connectionMode: session.device.connectionMode,
          backend: session.device.backend,
          headsetOnline: false,
          dongleFirmware,
          headsetFirmware: null,
          operatingMode: 'unknown',
          battery: { percent: null, charging: null, voltageMv: null, threshold: 'unknown' },
          brightnessPercent: null,
          sleepTimer: null,
          powerSaving: null,
          sidetoneSupported: false,
        };
      }

      const [chgRes, voltRes, fwRes, modeRes, brRes, slpEnRes, slpToRes, psRes, stRes] = [
        await this.getProp(session, target, PROP_BATTERY_STATUS),
        await this.getProp(session, target, PROP_BATTERY_VOLTAGE),
        await this.getProp(session, target, PROP_FIRMWARE_VERSION),
        await this.getProp(session, target, PROP_OPERATING_MODE),
        await this.getProp(session, target, PROP_BRIGHTNESS),
        await this.getProp(session, target, PROP_SLEEP_ENABLED),
        await this.getProp(session, target, PROP_SLEEP_TIMEOUT_NORMAL),
        await this.getProp(session, target, PROP_POWER_SAVING),
        await this.getProp(session, target, PROP_SIDETONE_MUTED),
      ];

      let charging: boolean | null = null;
      if (chgRes && chgRes.status === STATUS_OK) {
        const val = readUint16LE(chgRes.payload);
        if (val === CHARGE_CHARGING) charging = true;
        else if (val === CHARGE_DISCHARGING) charging = false;
      }

      let voltageMv: number | null = null;
      if (voltRes && voltRes.status === STATUS_OK) {
        const mv = readUint16LE(voltRes.payload);
        if (mv >= 2500 && mv <= 5000) voltageMv = mv;
      }

      const headsetFirmware =
        fwRes && fwRes.status === STATUS_OK ? parseFirmwareVersion(fwRes.payload) : null;

      const operatingMode: HeadsetStatus['operatingMode'] =
        modeRes && modeRes.status === STATUS_OK
          ? modeRes.payload[0] === MODE_HARDWARE
            ? 'hardware'
            : modeRes.payload[0] === MODE_SOFTWARE
              ? 'software'
              : 'unknown'
          : 'unknown';

      const brightnessPercent =
        brRes && brRes.status === STATUS_OK
          ? Math.max(0, Math.min(100, Math.round(readUint16LE(brRes.payload) / 10)))
          : null;

      let sleepTimer: HeadsetStatus['sleepTimer'] = null;
      if (slpEnRes && slpEnRes.status === STATUS_OK) {
        const enabled = slpEnRes.payload[0] !== 0;
        let minutes = 10;
        if (slpToRes && slpToRes.status === STATUS_OK) {
          const mins = Math.round(readUint32LE(slpToRes.payload) / 60000);
          if (mins >= 1 && mins <= 99) minutes = mins;
        }
        sleepTimer = { enabled, minutes: enabled ? minutes : 0 };
      }

      const powerSaving =
        psRes && psRes.status === STATUS_OK ? psRes.payload[0] !== 0 : null;

      return {
        model: session.device.modelName,
        vendorId: formatHex(session.device.vendorId, 4),
        productId: formatHex(session.device.productId, 4),
        connectionMode: session.device.connectionMode,
        backend: session.device.backend,
        headsetOnline: true,
        dongleFirmware,
        headsetFirmware,
        operatingMode,
        battery: {
          percent,
          charging,
          voltageMv,
          threshold: computeThreshold(percent),
        },
        brightnessPercent,
        sleepTimer,
        powerSaving,
        sidetoneSupported: Boolean(stRes && stRes.status === STATUS_OK),
      };
    });
  }

  async setBrightness(percent: number): Promise<{ brightnessPercent: number; operatingMode: 'hardware' }> {
    const pct = Math.max(0, Math.min(100, Math.round(percent)));
    const rawVal = pct * 10;

    return this.transport.withDevice(async (session) => {
      const { target } = await this.resolveTargetAndBattery(session);
      if (target === null) {
        throw new Error('Headset is offline or asleep. Power on the headset and try again.');
      }

      await this.setProp(session, target, PROP_OPERATING_MODE, [MODE_SOFTWARE]);
      try {
        const res = await this.setProp(session, target, PROP_BRIGHTNESS, [
          rawVal & 0xff,
          (rawVal >> 8) & 0xff,
        ]);
        if (!res || res.status !== STATUS_OK) {
          throw new Error('Headset rejected brightness update.');
        }
      } finally {
        await this.setProp(session, target, PROP_OPERATING_MODE, [MODE_HARDWARE]);
      }

      return { brightnessPercent: pct, operatingMode: 'hardware' };
    });
  }

  async setSleepTimer(minutes: number): Promise<{ enabled: boolean; minutes: number; operatingMode: 'hardware' }> {
    const clamped = Math.max(0, Math.min(90, Math.round(minutes)));
    const enabled = clamped > 0;

    return this.transport.withDevice(async (session) => {
      const { target } = await this.resolveTargetAndBattery(session);
      if (target === null) {
        throw new Error('Headset is offline or asleep. Power on the headset and try again.');
      }

      await this.setProp(session, target, PROP_OPERATING_MODE, [MODE_SOFTWARE]);
      try {
        const enRes = await this.setProp(session, target, PROP_SLEEP_ENABLED, [enabled ? 0x01 : 0x00]);
        if (!enRes || enRes.status !== STATUS_OK) {
          throw new Error('Headset rejected sleep timer enable flag.');
        }
        if (enabled) {
          const ms = clamped * 60 * 1000;
          const toRes = await this.setProp(session, target, PROP_SLEEP_TIMEOUT_NORMAL, [
            ms & 0xff,
            (ms >> 8) & 0xff,
            (ms >> 16) & 0xff,
            (ms >> 24) & 0xff,
          ]);
          if (!toRes || toRes.status !== STATUS_OK) {
            throw new Error('Headset rejected sleep timer timeout duration.');
          }
        }
      } finally {
        await this.setProp(session, target, PROP_OPERATING_MODE, [MODE_HARDWARE]);
      }

      return { enabled, minutes: clamped, operatingMode: 'hardware' };
    });
  }

  async setProfile(profile: ProfileName): Promise<{
    profile: ProfileName;
    operatingMode: 'hardware' | 'software';
    brightnessPercent: number;
    sleepMinutes: number;
    note?: string;
  }> {
    const presets: Record<
      ProfileName,
      { mode: 'hardware' | 'software'; brightness: number; sleepMinutes: number; logo?: RgbColor; mic?: RgbColor }
    > = {
      gaming: { mode: 'hardware', brightness: 100, sleepMinutes: 30 },
      stealth: { mode: 'hardware', brightness: 0, sleepMinutes: 15 },
      max_battery: {
        mode: 'software',
        brightness: 0,
        sleepMinutes: 10,
        logo: { r: 0, g: 0, b: 0 },
        mic: { r: 0, g: 0, b: 0 },
      },
      night: {
        mode: 'software',
        brightness: 20,
        sleepMinutes: 15,
        logo: { r: 249, g: 115, b: 22 },
        mic: { r: 0, g: 0, b: 0 },
      },
    };

    const cfg = presets[profile];
    return this.transport.withDevice(async (session) => {
      const { target } = await this.resolveTargetAndBattery(session);
      if (target === null) {
        throw new Error('Headset is offline or asleep. Power on the headset and try again.');
      }

      await this.setProp(session, target, PROP_OPERATING_MODE, [MODE_SOFTWARE]);

      const rawBr = cfg.brightness * 10;
      await this.setProp(session, target, PROP_BRIGHTNESS, [rawBr & 0xff, (rawBr >> 8) & 0xff]);
      await this.setProp(session, target, PROP_SLEEP_ENABLED, [cfg.sleepMinutes > 0 ? 0x01 : 0x00]);
      if (cfg.sleepMinutes > 0) {
        const ms = cfg.sleepMinutes * 60 * 1000;
        await this.setProp(session, target, PROP_SLEEP_TIMEOUT_NORMAL, [
          ms & 0xff,
          (ms >> 8) & 0xff,
          (ms >> 16) & 0xff,
          (ms >> 24) & 0xff,
        ]);
      }

      if (cfg.mode === 'hardware') {
        await this.setProp(session, target, PROP_OPERATING_MODE, [MODE_HARDWARE]);
        return {
          profile,
          operatingMode: 'hardware',
          brightnessPercent: cfg.brightness,
          sleepMinutes: cfg.sleepMinutes,
        };
      }

      // Software Mode profile: write real-time RGB frame
      await this.sendCmd(session, target, CMD_UNBIND_BUFFERS, [0x00]);
      await this.sendCmd(session, target, CMD_OPEN_FILE, [0x00, 0x01]);
      const payload = buildRgbZonePayload({
        logo: cfg.logo ?? { r: 0, g: 0, b: 0 },
        mic: cfg.mic ?? { r: 0, g: 0, b: 0 },
        battery: { r: 0, g: 0, b: 0 },
      });
      await this.sendCmd(session, target, CMD_WRITE_BUF_BEGIN, payload);

      return {
        profile,
        operatingMode: 'software',
        brightnessPercent: cfg.brightness,
        sleepMinutes: cfg.sleepMinutes,
        note: 'Software Mode reverts automatically to Hardware Mode after ~60s without a continuous heartbeat (brightness and sleep timer remain persisted in firmware). For continuous SW Mode, open https://nocue-audio.jaimemartin.dev.',
      };
    });
  }

  /**
   * Flashes a temporary RGB visual alert (e.g. build success = green, failure = red)
   * and ALWAYS restores original hardware brightness and Hardware Mode in `finally`.
   */
  async flashNotificationRgb(params: {
    color: string;
    durationSeconds?: number;
    pulses?: number;
  }): Promise<{ color: RgbColor; pulses: number; restoredMode: 'hardware'; restoredBrightnessPercent: number }> {
    const rgb = parseColorInput(params.color);
    const pulses = Math.max(1, Math.min(6, Math.round(params.pulses ?? 3)));
    const durationMs = Math.max(1000, Math.min(10_000, Math.round((params.durationSeconds ?? 3) * 1000)));
    const halfStepMs = Math.max(180, Math.round(durationMs / (pulses * 2)));

    return this.transport.withDevice(async (session) => {
      const { target } = await this.resolveTargetAndBattery(session);
      if (target === null) {
        throw new Error('Headset is offline or asleep. Power on the headset and try again.');
      }

      // Preserve original firmware brightness before flashing
      let origRawBr = 1000;
      const brRes = await this.getProp(session, target, PROP_BRIGHTNESS);
      if (brRes && brRes.status === STATUS_OK) {
        origRawBr = readUint16LE(brRes.payload);
      }

      await this.setProp(session, target, PROP_OPERATING_MODE, [MODE_SOFTWARE]);
      try {
        await this.setProp(session, target, PROP_BRIGHTNESS, [0xe8, 0x03]); // 100% visibility for alert
        await this.sendCmd(session, target, CMD_UNBIND_BUFFERS, [0x00]);
        await this.sendCmd(session, target, CMD_OPEN_FILE, [0x00, 0x01]);

        const onPayload = buildRgbZonePayload({
          logo: rgb,
          mic: rgb,
          battery: rgb,
        });
        const offPayload = buildRgbZonePayload({
          logo: { r: 0, g: 0, b: 0 },
          mic: { r: 0, g: 0, b: 0 },
          battery: { r: 0, g: 0, b: 0 },
        });

        for (let i = 0; i < pulses; i++) {
          await this.sendCmd(session, target, CMD_WRITE_BUF_BEGIN, onPayload);
          await delay(halfStepMs);
          await this.sendCmd(session, target, CMD_WRITE_BUF_BEGIN, offPayload);
          if (i < pulses - 1) {
            await delay(Math.round(halfStepMs * 0.7));
          }
        }
      } finally {
        // ALWAYS restore original brightness and Hardware Mode so physical mic-mute works immediately
        await this.setProp(session, target, PROP_BRIGHTNESS, [
          origRawBr & 0xff,
          (origRawBr >> 8) & 0xff,
        ]).catch(() => undefined);
        await this.setProp(session, target, PROP_OPERATING_MODE, [MODE_HARDWARE]).catch(
          () => undefined
        );
        // Allow Virtuoso MCU to settle its internal HW LED pipeline before closing handle
        await delay(180);
      }

      return {
        color: rgb,
        pulses,
        restoredMode: 'hardware',
        restoredBrightnessPercent: Math.round(origRawBr / 10),
      };
    });
  }

  async scanProperties(): Promise<{
    device: { model: string; vendorId: string; productId: string; backend: string };
    properties: PropertyScanEntry[];
  }> {
    return this.transport.withDevice(async (session) => {
      const { target } = await this.resolveTargetAndBattery(session);
      if (target === null) {
        throw new Error('Headset is offline or asleep. Power on the headset and try again.');
      }

      const properties: PropertyScanEntry[] = [];
      for (const p of SCAN_PROPERTIES) {
        const res = await this.getProp(session, target, p.id, 500);
        if (!res) {
          properties.push({
            propId: formatHex(p.id),
            name: p.name,
            supported: false,
            statusCode: null,
            rawHex: '',
            decoded: 'Timeout',
          });
          continue;
        }
        const ok = res.status === STATUS_OK;
        const u16 = readUint16LE(res.payload);
        const u32 = readUint32LE(res.payload);
        let decoded = String(u16);
        if (p.id === PROP_BATTERY_LEVEL || p.id === PROP_BRIGHTNESS) {
          decoded = `${Math.round(u16 / 10)}% (${u16})`;
        } else if (p.id === PROP_BATTERY_STATUS) {
          decoded = u16 === 1 ? 'Charging (1)' : u16 === 2 ? 'Discharging (2)' : String(u16);
        } else if (p.id === PROP_OPERATING_MODE) {
          decoded = res.payload[0] === 1 ? 'Hardware (1)' : res.payload[0] === 2 ? 'Software (2)' : String(res.payload[0]);
        } else if (p.id === PROP_SLEEP_TIMEOUT_NORMAL || p.id === 0x37) {
          decoded = `${Math.round(u32 / 60000)} min (${u32} ms)`;
        } else if (p.id === PROP_FIRMWARE_VERSION || p.id === 0x14) {
          decoded = parseFirmwareVersion(res.payload) ?? formatHexBytes(res.payload, 4);
        } else if (p.id === PROP_BATTERY_VOLTAGE) {
          decoded = `${u16} mV`;
        } else if (p.id === 0x11 || p.id === 0x12) {
          decoded = formatHex(u16, 4);
        } else if (p.id === PROP_POLLING_RATE) {
          decoded = String(res.payload[0]);
        } else if (p.id === PROP_SIDETONE_LEVEL) {
          decoded = `${Math.round(u16 / 10)}%`;
        }

        properties.push({
          propId: formatHex(p.id),
          name: p.name,
          supported: ok,
          statusCode: formatHex(res.status),
          rawHex: formatHexBytes(res.payload, 4),
          decoded: ok ? decoded : '—',
        });
      }

      return {
        device: {
          model: session.device.modelName,
          vendorId: formatHex(session.device.vendorId, 4),
          productId: formatHex(session.device.productId, 4),
          backend: session.device.backend,
        },
        properties,
      };
    });
  }
}
