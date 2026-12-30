import { describe, expect, it } from 'vitest';
import { findHeadsetModel } from '../devices/registry';
import { VirtuosoBragiProtocol } from './virtuoso';
import type { HidLogEntry } from '../devices/types';

type ReplyFactory = (
  reportId: number,
  packet: Uint8Array
) => { reportId: number; data: Uint8Array } | null;

class MockHidDevice {
  vendorId = 0x1b1c;
  productId: number;
  productName: string;
  opened = false;
  collections: HIDCollectionInfo[];
  sentPackets: { reportId: number; bytes: Uint8Array }[] = [];
  failNextSend = false;

  private listeners = new Set<(ev: HIDInputReportEvent) => void>();
  private replyFactory: ReplyFactory;

  constructor(
    productId: number,
    replyFactory: ReplyFactory,
    options?: { unnumbered?: boolean }
  ) {
    this.productId = productId;
    this.productName = 'CORSAIR VIRTUOSO Wireless Gaming Headset';
    this.replyFactory = replyFactory;
    this.collections = [
      {
        usagePage: 0xff42,
        usage: 0x0001,
        type: 1,
        children: [],
        inputReports: [
          {
            reportId: options?.unnumbered ? 0x00 : 0x01,
            items: [{ reportSize: 8, reportCount: options?.unnumbered ? 64 : 63 } as HIDReportItem],
          },
        ],
        outputReports: [
          {
            reportId: options?.unnumbered ? 0x00 : 0x02,
            items: [{ reportSize: 8, reportCount: options?.unnumbered ? 64 : 63 } as HIDReportItem],
          },
        ],
        featureReports: [],
      },
    ];
  }

  async open(): Promise<void> {
    this.opened = true;
  }

  async close(): Promise<void> {
    this.opened = false;
  }

  addEventListener(type: string, cb: (ev: HIDInputReportEvent) => void): void {
    if (type === 'inputreport') this.listeners.add(cb);
  }

  removeEventListener(type: string, cb: (ev: HIDInputReportEvent) => void): void {
    if (type === 'inputreport') this.listeners.delete(cb);
  }

  get listenerCount(): number {
    return this.listeners.size;
  }

  async sendReport(reportId: number, data: BufferSource): Promise<void> {
    if (this.failNextSend) {
      this.failNextSend = false;
      throw new Error('Simulated USB disconnect during sendReport');
    }
    const bytes =
      data instanceof ArrayBuffer
        ? new Uint8Array(data.slice(0))
        : new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
    this.sentPackets.push({ reportId, bytes });

    const reply = this.replyFactory(reportId, bytes);
    if (reply) {
      queueMicrotask(() => {
        const event = {
          device: this as unknown as HIDDevice,
          reportId: reply.reportId,
          data: new DataView(reply.data.buffer, reply.data.byteOffset, reply.data.byteLength),
        } as HIDInputReportEvent;
        for (const cb of this.listeners) {
          cb(event);
        }
      });
    }
  }
}

function makeBragiReply(
  source: number,
  cmd: number,
  status: number,
  payload: number[] = []
): { reportId: number; data: Uint8Array } {
  const buf = new Uint8Array(63);
  buf[0] = source;
  buf[1] = cmd;
  buf[2] = status;
  for (let i = 0; i < payload.length; i++) {
    buf[3 + i] = payload[i] & 0xff;
  }
  return { reportId: 0x01, data: buf };
}

function createWirelessVirtuosoMock(options?: {
  batterySequence?: number[];
  initialMode?: number;
}) {
  let mode = options?.initialMode ?? 0x01;
  let brightness = 1000;
  let sleepEnabled = 1;
  let sleepMs = 10 * 60 * 1000;
  let batteryIdx = 0;
  const batterySeq = options?.batterySequence ?? [660];

  const dev = new MockHidDevice(0x0a42, (_rid, pkt) => {
    const target = pkt[0];
    const cmd = pkt[1];
    const src = target === 0x08 ? 0x00 : 0x01;

    if (cmd === 0x02) {
      const prop = pkt[2];
      if (target === 0x08) {
        if (prop === 0x13) return makeBragiReply(src, cmd, 0x00, [0, 16, 80, 0]); // v0.16.80
        return makeBragiReply(src, cmd, 0x05);
      }
      switch (prop) {
        case 0x02:
          return makeBragiReply(src, cmd, 0x00, [brightness & 0xff, (brightness >> 8) & 0xff]);
        case 0x03:
          return makeBragiReply(src, cmd, 0x00, [mode]);
        case 0x0d:
          return makeBragiReply(src, cmd, 0x00, [sleepEnabled]);
        case 0x0e:
          return makeBragiReply(src, cmd, 0x00, [
            sleepMs & 0xff,
            (sleepMs >> 8) & 0xff,
            (sleepMs >> 16) & 0xff,
            (sleepMs >> 24) & 0xff,
          ]);
        case 0x0f: {
          const val = batterySeq[Math.min(batteryIdx++, batterySeq.length - 1)];
          return makeBragiReply(src, cmd, 0x00, [val & 0xff, (val >> 8) & 0xff]);
        }
        case 0x10:
          return makeBragiReply(src, cmd, 0x00, [0x02, 0x00]); // Discharging
        case 0x12:
          return makeBragiReply(src, cmd, 0x00, [0x41, 0x0a]);
        case 0x13:
          return makeBragiReply(src, cmd, 0x00, [0, 17, 149, 0]); // v0.17.149
        case 0x53:
          return makeBragiReply(src, cmd, 0x00, [0xf5, 0x0e]); // 3829 mV
        default:
          return makeBragiReply(src, cmd, 0x05);
      }
    }

    if (cmd === 0x01) {
      const prop = pkt[2];
      if (prop === 0x03) mode = pkt[4];
      if (prop === 0x02) brightness = pkt[4] | (pkt[5] << 8);
      if (prop === 0x0d) sleepEnabled = pkt[4];
      if (prop === 0x0e) {
        sleepMs = (pkt[4] | (pkt[5] << 8) | (pkt[6] << 16) | (pkt[7] << 24)) >>> 0;
      }
      return makeBragiReply(src, cmd, 0x00);
    }

    if (cmd === 0x05 || cmd === 0x06 || cmd === 0x0d) {
      return makeBragiReply(src, cmd, 0x00);
    }

    return makeBragiReply(src, cmd, 0x05);
  });

  return {
    dev,
    getMode: () => mode,
    getBrightness: () => brightness,
  };
}

describe('VirtuosoBragiProtocol', () => {
  it('connects to wireless 0x0A42, reads telemetry cleanly, and stays in Hardware Mode', async () => {
    const { dev, getMode } = createWirelessVirtuosoMock();
    const logs: Omit<HidLogEntry, 'id' | 'timestamp'>[] = [];
    const model = findHeadsetModel(0x0a42);
    const proto = new VirtuosoBragiProtocol(
      dev as unknown as HIDDevice,
      model,
      (e) => logs.push(e)
    );

    const state = await proto.connect();
    expect(state.connected).toBe(true);
    expect(state.headsetOnline).toBe(true);
    expect(state.dongleFirmware).toBe('v0.16.80');
    expect(state.headsetFirmware).toBe('v0.17.149');
    expect(state.battery.percent).toBe(66);
    expect(state.battery.charging).toBe(false);
    expect(state.battery.voltageMv).toBe(3829);
    expect(state.sleepTimer).toEqual({ enabled: true, minutes: 10 });
    expect(state.operatingMode).toBe('hardware');
    expect(getMode()).toBe(0x01);

    await proto.disconnect();
    expect(dev.opened).toBe(false);
    expect(dev.listenerCount).toBe(0);
  });

  it('filters phantom 0% and stale >1000 battery readings on retry', async () => {
    const { dev } = createWirelessVirtuosoMock({
      batterySequence: [0, 1500, 740],
    });
    const proto = new VirtuosoBragiProtocol(
      dev as unknown as HIDDevice,
      findHeadsetModel(0x0a42),
      () => undefined
    );

    const state = await proto.connect();
    expect(state.headsetOnline).toBe(true);
    expect(state.battery.percent).toBe(74);
    await proto.disconnect();
  });

  it('resolves wired 0x0A41 directly on target 0x08 without probing receiver FW', async () => {
    const dev = new MockHidDevice(0x0a41, (_rid, pkt) => {
      const target = pkt[0];
      const cmd = pkt[1];
      if (target === 0x09) {
        return makeBragiReply(0x01, cmd, 0x06); // NO_SUBDEVICE
      }
      if (cmd === 0x02) {
        switch (pkt[2]) {
          case 0x0f:
            return makeBragiReply(0x00, cmd, 0x00, [0x94, 0x02]); // 66%
          case 0x10:
            return makeBragiReply(0x00, cmd, 0x00, [0x01, 0x00]); // Charging
          case 0x53:
            return makeBragiReply(0x00, cmd, 0x00, [0x60, 0x10]); // 4192 mV
          case 0x13:
            return makeBragiReply(0x00, cmd, 0x00, [0, 17, 149, 0]);
          case 0x03:
            return makeBragiReply(0x00, cmd, 0x00, [0x01]);
          case 0x02:
            return makeBragiReply(0x00, cmd, 0x00, [0xe8, 0x03]);
          default:
            return makeBragiReply(0x00, cmd, 0x05);
        }
      }
      return makeBragiReply(0x00, cmd, 0x00);
    });

    const proto = new VirtuosoBragiProtocol(
      dev as unknown as HIDDevice,
      findHeadsetModel(0x0a41),
      () => undefined
    );
    const state = await proto.connect();
    expect(state.connectionMode).toBe('wired');
    expect(state.dongleFirmware).toBeNull();
    expect(state.headsetFirmware).toBe('v0.17.149');
    expect(state.battery.percent).toBe(66);
    expect(state.battery.charging).toBe(true);
    expect(state.battery.voltageMv).toBe(4192);
    // Wired mode should never even send to target 0x09 once 0x08 answers
    expect(dev.sentPackets.every((p) => p.bytes[0] === 0x08)).toBe(true);
    await proto.disconnect();
  });

  it('zeros all 3 RGB zones (including protected Mic LED) in turnOffLeds and restores HW mode cleanly', async () => {
    const { dev, getMode, getBrightness } = createWirelessVirtuosoMock();
    const proto = new VirtuosoBragiProtocol(
      dev as unknown as HIDDevice,
      findHeadsetModel(0x0a42),
      () => undefined
    );
    await proto.connect();

    const offOk = await proto.turnOffLeds();
    expect(offOk).toBe(true);
    expect(getMode()).toBe(0x02);
    expect(getBrightness()).toBe(0);

    // Find the WRITE_BUF_BEGIN (0x06) packet and verify 9 zero RGB bytes
    const rgbWrite = dev.sentPackets.find((p) => p.bytes[1] === 0x06);
    expect(rgbWrite).toBeDefined();
    expect(Array.from(rgbWrite!.bytes.slice(7, 16))).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);

    // Immediate unload restore dispatches Hardware Mode synchronously
    proto.returnToHardwareModeImmediate();
    expect(getMode()).toBe(0x01);

    await proto.disconnect();
  });

  it('resets to factory defaults and restores Hardware Mode', async () => {
    const { dev, getMode, getBrightness } = createWirelessVirtuosoMock();
    const proto = new VirtuosoBragiProtocol(
      dev as unknown as HIDDevice,
      findHeadsetModel(0x0a42),
      () => undefined
    );
    await proto.connect();
    await proto.turnOffLeds();
    expect(getMode()).toBe(0x02);

    const defaults = await proto.resetToDefaults();
    expect(defaults.brightness).toBe(100);
    expect(defaults.sleepTimer).toEqual({ enabled: true, minutes: 10 });
    expect(getBrightness()).toBe(1000);
    expect(getMode()).toBe(0x01);
    await proto.disconnect();
  });

  it('handles sendReport failures without leaking listeners or unhandled rejections', async () => {
    const { dev } = createWirelessVirtuosoMock();
    const proto = new VirtuosoBragiProtocol(
      dev as unknown as HIDDevice,
      findHeadsetModel(0x0a42),
      () => undefined
    );
    await proto.connect();

    dev.failNextSend = true;
    await expect(proto.refreshBattery()).rejects.toThrow('Simulated USB disconnect');
    await proto.disconnect();
    expect(dev.listenerCount).toBe(0);
  });

  it('never emits unsafe firmware-flash, bootloader, pairing, or VOID v2 ANC 0xD1 opcodes', async () => {
    const { dev } = createWirelessVirtuosoMock();
    const proto = new VirtuosoBragiProtocol(
      dev as unknown as HIDDevice,
      findHeadsetModel(0x0a42),
      () => undefined
    );

    await proto.connect();
    await proto.setBrightness(75);
    await proto.setRgbZones({
      logoColor: { r: 0, g: 229, b: 255 },
      logoBrightness: 75,
      micColor: { r: 34, g: 197, b: 94 },
      micBrightness: 100,
      batteryColor: { r: 34, g: 197, b: 94 },
      batteryBrightness: 75,
    });
    await proto.setSleepTimer(20);
    await proto.setSidetone(true, 50);
    await proto.scanProperties();
    await proto.turnOffLeds();
    await proto.resetToDefaults();
    await proto.disconnect();

    const SAFE_COMMANDS = new Set([0x01, 0x02, 0x05, 0x06, 0x0d]);
    for (const pkt of dev.sentPackets) {
      const cmd = pkt.bytes[1];
      const prop = pkt.bytes[2];
      // Only documented safe Bragi commands may ever be transmitted
      expect(SAFE_COMMANDS.has(cmd)).toBe(true);
      // Never emit VOID v2 ANC opcode 0xD1 (locks up Virtuoso MCU)
      expect(cmd).not.toBe(0xd1);
      expect(prop).not.toBe(0xd1);
    }
  });
});
