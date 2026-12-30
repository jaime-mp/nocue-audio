import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { CorsairHeadsetController } from './headset.js';
import { AutoHidTransport, type HidTransport } from './transport.js';

export function createNoCueMcpServer(transport: HidTransport = new AutoHidTransport()): McpServer {
  const controller = new CorsairHeadsetController(transport);

  const server = new McpServer({
    name: 'nocue-audio-mcp',
    version: '0.1.0',
  });

  server.registerTool(
    'get_headset_status',
    {
      title: 'Get Corsair Headset Status',
      description:
        'Read live battery percentage, charging state, voltage (mV), dongle/headset firmware versions, hardware brightness, auto-sleep timer, and Hardware/Software operating mode from a connected Corsair Bragi headset (e.g. Virtuoso RGB Wireless/Wired).',
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async () => {
      try {
        const status = await controller.getStatus();
        return {
          content: [{ type: 'text', text: JSON.stringify(status, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
        };
      }
    }
  );

  server.registerTool(
    'set_profile',
    {
      title: 'Apply Headset Quick Profile',
      description:
        'Apply a preset profile to the Corsair headset: "gaming" (HW Mode, 100% brightness, 30m sleep), "stealth" (HW Mode, 0% logo LEDs, 15m sleep, physical mic-mute active), "max_battery" (SW Mode, all LEDs including Mic LED off, 10m sleep), or "night" (SW Mode, 20% warm amber, Mic LED off, 15m sleep).',
      inputSchema: {
        profile: z.enum(['gaming', 'stealth', 'max_battery', 'night']),
      },
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ profile }) => {
      try {
        const result = await controller.setProfile(profile);
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
        };
      }
    }
  );

  server.registerTool(
    'set_brightness',
    {
      title: 'Set Hardware LED Brightness',
      description:
        'Set persistent hardware LED brightness (0–100%) on the Corsair headset and return cleanly to Hardware Mode so the physical mic-mute button remains active.',
      inputSchema: {
        percent: z.number().int().min(0).max(100),
      },
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ percent }) => {
      try {
        const result = await controller.setBrightness(percent);
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
        };
      }
    }
  );

  server.registerTool(
    'set_sleep_timer',
    {
      title: 'Set Auto-Sleep Timer',
      description:
        'Configure the firmware-persisted auto-sleep timer in minutes (0 disables auto-sleep; 1–90 sets inactivity shutdown timeout) and return cleanly to Hardware Mode.',
      inputSchema: {
        minutes: z.number().int().min(0).max(90),
      },
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ minutes }) => {
      try {
        const result = await controller.setSleepTimer(minutes);
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
        };
      }
    }
  );

  server.registerTool(
    'flash_notification_rgb',
    {
      title: 'Flash RGB Visual Alert on Headset',
      description:
        'Briefly pulse the headset earcup and mic LEDs in a notification color (e.g. "green" for build success, "red" for error, "yellow", "cyan", "purple", "orange", "white", or "#RRGGBB") and automatically restore original brightness and Hardware Mode afterwards.',
      inputSchema: {
        color: z.string().min(1).max(32),
        duration_seconds: z.number().min(1).max(10).optional().default(3),
        pulses: z.number().int().min(1).max(6).optional().default(3),
      },
      annotations: {
        readOnlyHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ color, duration_seconds, pulses }) => {
      try {
        const result = await controller.flashNotificationRgb({
          color,
          durationSeconds: duration_seconds,
          pulses,
        });
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
        };
      }
    }
  );

  server.registerTool(
    'scan_bragi_properties',
    {
      title: 'Scan Supported Bragi HID Properties (Read-Only)',
      description:
        'Run a strictly read-only GET scan of 19 documented Corsair Bragi properties to diagnose headset firmware capabilities or prepare a new-headset GitHub issue.',
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async () => {
      try {
        const result = await controller.scanProperties();
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
        };
      }
    }
  );

  return server;
}
