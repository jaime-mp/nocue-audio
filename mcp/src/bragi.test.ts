import { describe, expect, it } from 'vitest';
import {
  assertSafeBragiPacket,
  buildBragiReport,
  CMD_GET_PROP,
  CMD_OPEN_FILE,
  CMD_SET_PROP,
  EP_HEADSET,
  EP_RECEIVER,
  parseColorInput,
  PROP_BRIGHTNESS,
  PROP_OPERATING_MODE,
  STATUS_OK,
} from './bragi.js';
import { CorsairHeadsetController } from './headset.js';
import type { HidExchange, HidSession, HidTransport } from './transport.js';

function createMockTransport(options?: {
  connectionMode?: 'wireless' | 'wired';
  initialBrightness?: number;
  batterySeq?: number[];
}) {
  const modeMode = options?.connectionMode ?? 'wireless';
  let operatingMode = 0x01;
  let brightness = options?.initialBrightness ?? 800;
  let sleepEnabled = 1;
  let sleepMs = 15 * 60 * 1000;
  let batIdx = 0;
  const batSeq = options?.batterySeq ?? [640];
  const sent: HidExchange[] = [];
  let closedCount = 0;

  const transport: HidTransport = {
    async withDevice<T>(fn: (session: HidSession) => Promise<T>): Promise<T> {
      const session: HidSession = {
        device: {
          vendorId: 0x1b1c,
          productId: modeMode === 'wired' ? 0x0a41 : 0x0a42,
          productName: 'Corsair Virtuoso RGB',
          connectionMode: modeMode,
          modelName:
            modeMode === 'wired'
              ? 'Corsair Virtuoso RGB (USB Wired)'
              : 'Corsair Virtuoso RGB Wireless (Active Dongle)',
          backend: 'mock',
          path: 'mock://hid',
        },
        async exchange(req: HidExchange) {
          sent.push(req);
          const target = req.target;
          const cmd = req.cmd;
          const src = target === EP_RECEIVER ? 0x00 : 0x01;

          if (cmd === CMD_GET_PROP) {
            const prop = req.report[3];
            if (modeMode === 'wireless' && target === EP_RECEIVER) {
              if (prop === 0x13) {
                return { source: src, cmdEcho: cmd, status: STATUS_OK, payload: Uint8Array.from([0, 16, 80, 0]) };
              }
              return { source: src, cmdEcho: cmd, status: 0x05, payload: new Uint8Array(4) };
            }
            switch (prop) {
              case 0x02:
                return {
                  source: src,
                  cmdEcho: cmd,
                  status: STATUS_OK,
                  payload: Uint8Array.from([brightness & 0xff, (brightness >> 8) & 0xff]),
                };
              case 0x03:
                return { source: src, cmdEcho: cmd, status: STATUS_OK, payload: Uint8Array.from([operatingMode]) };
              case 0x0d:
                return { source: src, cmdEcho: cmd, status: STATUS_OK, payload: Uint8Array.from([sleepEnabled]) };
              case 0x0e:
                return {
                  source: src,
                  cmdEcho: cmd,
                  status: STATUS_OK,
                  payload: Uint8Array.from([
                    sleepMs & 0xff,
                    (sleepMs >> 8) & 0xff,
                    (sleepMs >> 16) & 0xff,
                    (sleepMs >> 24) & 0xff,
                  ]),
                };
              case 0x0f: {
                const v = batSeq[Math.min(batIdx++, batSeq.length - 1)];
                return {
                  source: src,
                  cmdEcho: cmd,
                  status: STATUS_OK,
                  payload: Uint8Array.from([v & 0xff, (v >> 8) & 0xff]),
                };
              }
              case 0x10:
                return { source: src, cmdEcho: cmd, status: STATUS_OK, payload: Uint8Array.from([0x02, 0x00]) };
              case 0x13:
                return { source: src, cmdEcho: cmd, status: STATUS_OK, payload: Uint8Array.from([0, 17, 149, 0]) };
              case 0x53:
                return { source: src, cmdEcho: cmd, status: STATUS_OK, payload: Uint8Array.from([0xf5, 0x0e]) };
              default:
                return { source: src, cmdEcho: cmd, status: 0x05, payload: new Uint8Array(4) };
            }
          }

          if (cmd === CMD_SET_PROP) {
            const prop = req.report[3];
            if (prop === PROP_OPERATING_MODE) operatingMode = req.report[5];
            if (prop === PROP_BRIGHTNESS) brightness = req.report[5] | (req.report[6] << 8);
            if (prop === 0x0d) sleepEnabled = req.report[5];
            if (prop === 0x0e) {
              sleepMs =
                (req.report[5] |
                  (req.report[6] << 8) |
                  (req.report[7] << 16) |
                  (req.report[8] << 24)) >>>
                0;
            }
            return { source: src, cmdEcho: cmd, status: STATUS_OK, payload: new Uint8Array(4) };
          }

          return { source: src, cmdEcho: cmd, status: STATUS_OK, payload: new Uint8Array(4) };
        },
        async close() {
          closedCount++;
        },
      };

      try {
        return await fn(session);
      } finally {
        await session.close();
      }
    },
  };

  return {
    transport,
    sent,
    getState: () => ({ operatingMode, brightness, sleepEnabled, sleepMs, closedCount }),
  };
}

describe('Bragi MCP safety & protocol guards', () => {
  it('blocks VOID v2 ANC 0xD1, firmware flash, bootloader, and pairing commands', () => {
    expect(() => assertSafeBragiPacket(EP_HEADSET, 0xd1, [0x01])).toThrow(/unsafe/i);
    expect(() => assertSafeBragiPacket(EP_HEADSET, CMD_SET_PROP, [0xd1, 0x00, 0x01])).toThrow(/unsafe/i);
    expect(() => assertSafeBragiPacket(EP_HEADSET, 0x10, [])).toThrow(/unsafe/i);
    expect(() => assertSafeBragiPacket(EP_HEADSET, CMD_OPEN_FILE, [0x01, 0x02])).toThrow(/unsafe/i);
    expect(() => buildBragiReport(EP_HEADSET, CMD_GET_PROP, [0x0f])).not.toThrow();
  });

  it('parses named and hex colors and rejects malformed values', () => {
    expect(parseColorInput('green')).toEqual({ r: 34, g: 197, b: 94 });
    expect(parseColorInput('#F5E027')).toEqual({ r: 245, g: 224, b: 39 });
    expect(() => parseColorInput('not-a-color')).toThrow(/Invalid color/);
  });

  it('reads telemetry, filters phantom 0% battery, and closes handle immediately', async () => {
    const mock = createMockTransport({ batterySeq: [0, 1500, 640] });
    const ctrl = new CorsairHeadsetController(mock.transport);

    const status = await ctrl.getStatus();
    expect(status.headsetOnline).toBe(true);
    expect(status.dongleFirmware).toBe('v0.16.80');
    expect(status.headsetFirmware).toBe('v0.17.149');
    expect(status.battery.percent).toBe(64);
    expect(status.battery.voltageMv).toBe(3829);
    expect(status.brightnessPercent).toBe(80);
    expect(status.sleepTimer).toEqual({ enabled: true, minutes: 15 });
    expect(mock.getState().closedCount).toBe(1);
  });

  it('applies Stealth HW profile and leaves headset in Hardware Mode with 0% brightness', async () => {
    const mock = createMockTransport({ initialBrightness: 1000 });
    const ctrl = new CorsairHeadsetController(mock.transport);

    const res = await ctrl.setProfile('stealth');
    expect(res.operatingMode).toBe('hardware');
    expect(res.brightnessPercent).toBe(0);
    expect(mock.getState().operatingMode).toBe(0x01);
    expect(mock.getState().brightness).toBe(0);
  });

  it('flashes RGB notification and ALWAYS restores original brightness and Hardware Mode', async () => {
    const mock = createMockTransport({ initialBrightness: 300 }); // 30%
    const ctrl = new CorsairHeadsetController(mock.transport);

    const res = await ctrl.flashNotificationRgb({
      color: 'green',
      durationSeconds: 1,
      pulses: 1,
    });
    expect(res.restoredMode).toBe('hardware');
    expect(res.restoredBrightnessPercent).toBe(30);
    expect(mock.getState().operatingMode).toBe(0x01);
    expect(mock.getState().brightness).toBe(300);
    expect(mock.getState().closedCount).toBe(1);
  });

  it('runs strictly read-only 19-property Bragi scan', async () => {
    const mock = createMockTransport();
    const ctrl = new CorsairHeadsetController(mock.transport);

    const scan = await ctrl.scanProperties();
    expect(scan.properties).toHaveLength(19);
    expect(mock.sent.every((pkt) => pkt.cmd === CMD_GET_PROP)).toBe(true);
  });
});
