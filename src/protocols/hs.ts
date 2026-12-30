import type { HeadsetModel } from '../devices/types';
import type { LogCallback } from './base';
import { VirtuosoBragiProtocol } from './virtuoso';

/**
 * Experimental protocol adapter for Corsair HS series (e.g., HS80 MAX 0x0A97)
 * that share the Corsair Bragi/V2W property transport (UsagePage 0xFF42).
 *
 * Extends VirtuosoBragiProtocol so future HS-specific property overrides
 * (such as flip-to-mute mic status 0xA6 or EQ slot selection) can be added cleanly.
 */
export class HsBragiProtocol extends VirtuosoBragiProtocol {
  override readonly family = 'hs-bragi';

  constructor(device: HIDDevice, model: HeadsetModel | null, log: LogCallback) {
    super(device, model, log);
  }
}
