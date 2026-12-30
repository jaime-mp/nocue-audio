import { findHeadsetModel } from '../devices/registry';
import type { HeadsetProtocol, LogCallback } from './base';
import { DemoHeadsetProtocol } from './demo';
import { HsBragiProtocol } from './hs';
import { VirtuosoBragiProtocol } from './virtuoso';
import { VoidLegacyProtocol, VoidV2WProtocol } from './void';

export function createProtocolForDevice(
  device: HIDDevice,
  log: LogCallback
): HeadsetProtocol {
  const model = findHeadsetModel(device.productId);

  if (model) {
    switch (model.protocol) {
      case 'virtuoso-bragi':
        return new VirtuosoBragiProtocol(device, model, log);
      case 'hs-bragi':
        return new HsBragiProtocol(device, model, log);
      case 'void-v2w':
        return new VoidV2WProtocol(device, model, log);
      case 'void-legacy':
        return new VoidLegacyProtocol(device, model, log);
    }
  }

  // Fallback for unlisted Corsair headsets: inspect usagePage
  const hasBragi = device.collections.some((c) => c.usagePage === 0xff42);
  if (hasBragi) {
    return new VirtuosoBragiProtocol(device, null, log);
  }
  const hasLegacyVoid = device.collections.some((c) => c.usagePage === 0xffc5);
  if (hasLegacyVoid) {
    return new VoidLegacyProtocol(device, null, log);
  }
  return new VirtuosoBragiProtocol(device, null, log);
}

export function createDemoProtocol(log: LogCallback): HeadsetProtocol {
  return new DemoHeadsetProtocol(log);
}
