# NoCUE Audio MCP Server (`nocue-audio-mcp`)

Local **Model Context Protocol (MCP)** server for Corsair Bragi/V2W headsets — lets AI coding agents (Antigravity, Claude Desktop, Cursor, VS Code, Gemini CLI) check your headset battery, switch HW/SW profiles, configure firmware auto-sleep timers, run read-only HID diagnostics, and **flash visual RGB alerts** on your headset when builds or tests finish.

- **Zero background daemon:** Opens the USB HID interface only for the duration of a single tool call and releases it immediately (safe to use alongside [nocue-audio.jaimemartin.dev](https://nocue-audio.jaimemartin.dev)).
- **Cross-platform:** Uses native `node-hid` on Windows, macOS, and Linux — plus an automatic zero-setup Win32 HID bridge when running inside **WSL2**.
- **Strict hardware safety:** Hardcoded command whitelist — **never** sends firmware flash, bootloader, pairing/encryption-key commands, or VOID v2 ANC opcode `0xD1`.

---

## Available Tools

| Tool | Read-Only | Description |
| :--- | :---: | :--- |
| `get_headset_status` | Yes | Live battery %, charging state, voltage (mV), dongle/headset FW, brightness, sleep timer, and HW/SW mode. |
| `set_profile` | No | Applies `gaming` (HW, 100%, 30m), `stealth` (HW, 0% logo + mic mute active, 15m), `max_battery` (SW), or `night` (SW). |
| `set_brightness` | No | Sets persistent firmware LED brightness (`0–100%`) and restores Hardware Mode. |
| `set_sleep_timer` | No | Sets firmware auto-sleep timeout (`0` = disabled, `1–90` min) and restores Hardware Mode. |
| `flash_notification_rgb` | No | Pulses earcup + mic LEDs in a notification color (`green`, `red`, `yellow`, `cyan`, `purple`, `orange`, `white`, or `#RRGGBB`) for 1–10s and **always restores original brightness and Hardware Mode**. |
| `scan_bragi_properties` | Yes | Strictly read-only `GET` scan of 19 documented Corsair Bragi properties for diagnostics and new-headset PRs. |

---

## Setup

### Local build (from this repository)

```bash
cd mcp
npm install
npm run build
```

Then add the server to your MCP client config (Antigravity, Claude Desktop, Cursor, VS Code, Gemini CLI):

```json
{
  "mcpServers": {
    "nocue-audio": {
      "command": "node",
      "args": ["/absolute/path/to/nocue-audio/mcp/dist/index.js"]
    }
  }
}
```

> **If published to npm:** you can use `"command": "npx", "args": ["-y", "nocue-audio-mcp"]` with zero manual cloning.

### Example Prompts
- *"How much battery is left on my Corsair headset?"*
- *"Put my headset in stealth mode so the logos are off and the physical mute button works."*
- *"Run the test suite and flash my headset green if it passes, or red if it fails."*
- *"Scan my headset's Bragi properties so I can open a support issue."*
