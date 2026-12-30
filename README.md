<div align="center">

<a href="https://nocue-audio.jaimemartin.dev">
  <img src="public/og-preview.png" alt="NoCUE Audio — WebHID Configurator for Corsair Headsets" width="100%" />
</a>

<br />

# NoCUE Audio

**Control your Corsair headset straight from your browser — zero installation, zero background bloat, zero telemetry.**

<p>
  <a href="https://nocue-audio.jaimemartin.dev">
    <img src="https://img.shields.io/badge/Live_App-nocue--audio.jaimemartin.dev-F5E027?style=flat-square&logo=googlechrome&logoColor=0B0B0D" alt="Live App" />
  </a>
  <a href="https://github.com/jaime-mp/nocue-audio/actions/workflows/ci.yml">
    <img src="https://github.com/jaime-mp/nocue-audio/actions/workflows/ci.yml/badge.svg" alt="CI Tests" />
  </a>
  <a href="https://github.com/jaime-mp/nocue-audio/actions/workflows/deploy.yml">
    <img src="https://github.com/jaime-mp/nocue-audio/actions/workflows/deploy.yml/badge.svg" alt="Deploy to GitHub Pages" />
  </a>
  <a href="#compatibility">
    <img src="https://img.shields.io/badge/Hardware_Verified-Corsair_Virtuoso_RGB-22C55E?style=flat-square" alt="Verified Hardware" />
  </a>
  <a href="#safety-guarantees">
    <img src="https://img.shields.io/badge/100%25_Client--Side-Zero_Telemetry-141418?style=flat-square" alt="Zero Telemetry" />
  </a>
  <a href="https://www.npmjs.com/package/nocue-audio-mcp">
    <img src="https://img.shields.io/npm/v/nocue-audio-mcp?style=flat-square&logo=npm&label=MCP%20npm&color=CB3837" alt="MCP on npm" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-3B82F6?style=flat-square" alt="MIT License" />
  </a>
</p>

<p>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=0B0B0D" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.8" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 6" />
  <img src="https://img.shields.io/badge/WebHID_API-Bragi%20%2F%20V2W-F5E027?style=flat-square" alt="WebHID API" />
  <img src="https://img.shields.io/badge/PWA-Installable-22C55E?style=flat-square" alt="Installable PWA" />
</p>

<p>
  <a href="https://nocue-audio.jaimemartin.dev"><strong>Launch Web App</strong></a>
  &nbsp;·&nbsp;
  <a href="#screenshots">Screenshots</a>
  &nbsp;·&nbsp;
  <a href="#features">Features</a>
  &nbsp;·&nbsp;
  <a href="#compatibility">Compatibility</a>
  &nbsp;·&nbsp;
  <a href="#mcp-server-for-ai-agents">MCP Server</a>
  &nbsp;·&nbsp;
  <a href="#contributing--adding-corsair-headsets">Add Your Headset</a>
</p>

</div>

---

**NoCUE Audio** is a lightweight, 100% client-side **WebHID** configurator for Corsair gaming headsets. It talks directly to Corsair's 64-byte Bragi/V2W HID protocol (`UsagePage 0xFF42`, `Usage 0x0001`) from Chromium-based browsers — giving you live battery telemetry, RGB & mic LED control, firmware-persisted sleep timers, quick profiles, audio checks, and a built-in HID protocol inspector without installing Corsair iCUE.

> **No headset plugged in?** Open [nocue-audio.jaimemartin.dev](https://nocue-audio.jaimemartin.dev) and click **Launch Demo Simulator** to explore the full UI and simulated Bragi HID traffic right away.

> **Disclaimer:** NoCUE Audio is an independent open-source community project. It is **not affiliated with, endorsed by, or sponsored by Corsair Memory, Inc.** All product names and trademarks belong to their respective owners.

---

## Screenshots

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="NoCUE Audio Dashboard connected to Corsair Virtuoso RGB Wireless" width="100%" />
  <em>Live WebHID connection to a Corsair Virtuoso RGB Wireless (PID <code>0x0A42</code>) — industrial CNC telemetry dial, HW/SW Quick Profiles, battery &amp; voltage readout, Auto-Stealth saver, and RGB engine.</em>
</p>

<br />

<p align="center">
  <img src="docs/screenshots/hid-inspector.png" alt="NoCUE Audio Quick Audio Check and Bragi HID Console" width="100%" />
  <em>Local Web Audio stereo &amp; 3-second mic playback test alongside the built-in HID Console and read-only Bragi property scanner.</em>
</p>

---

## Features

### Battery & Power Telemetry
- **Accurate Live Percentage (`0x0F`):** Filters known Slipstream dongle phantom `0%` and stale `>1000` packets automatically.
- **Charging & Voltage (`0x10`, `0x53`):** Real-time charging state, live millivolt reading, and dongle/headset firmware versions (`0x13`).
- **Session Trend & Estimate:** Sparkline discharge graph with remaining time estimation over the active discharging segment.
- **Dynamic Tab Status & OS Alerts:** Live percentage + charging bolt in the browser tab title, dynamic SVG battery ring favicon, and optional OS notifications for low battery and 100% full charge.
- **Auto-Stealth Saver:** Optional low-battery automation that drops earcup logo brightness to `0%` in Hardware Mode when battery falls below your threshold.

### RGB Lighting Engine & Battery Saver
- **Hardware Brightness (`0x02`):** Persists directly in headset firmware memory (`0–100%`).
- **8 Lighting Modes:** **Static**, **Breathing**, **Spectrum**, **Dual Fade** (2-color blend), **Custom Sequence** (2–6 keyframe gradient editor with Smooth Fade or Hard Step + curated templates), **Voice Reactive** (100% local Web Audio mic input), **Battery Sync** (yellow charging pulse / emerald at 100%), and **Off**.
- **Effect Speed (`0.5× / 1× / 2×`):** Adjusts animation cadence for Breathing, Spectrum, Dual Fade, and Custom Sequences without increasing RF packet rate.
- **Independent Mic Ring LED Control:** Customize or shut off the protected Mic Ring LED zone, plus one-click **Turn Off LEDs (Max Battery)**.
- **RF Queue Backpressure & Safe HW Restore:** Self-scheduling async loops prevent wireless queue pile-ups, maintain the 40s Software Mode heartbeat (`0x12`), and synchronously restore **Hardware Mode (`0x03 = 1`)** on disconnect or tab close.

### HW / SW-Aware Quick Profiles
- **4 Built-in Scenarios:**
  - **Gaming (`HW` · 100% · 30m):** Full hardware brightness, 30-minute auto-sleep, native physical mic-mute active.
  - **Stealth (`HW` · 0% · 15m):** Earcup logos completely off in firmware memory while keeping the physical mic-mute button active (zero tab dependency).
  - **Max Battery (`SW` · 0% · 10m):** Shuts off all 3 LED zones including the protected Mic Ring LED.
  - **Night (`SW` · 20% · 15m):** Low warm amber glow with Mic Ring LED off.
- **Custom Profiles, Auto-Apply on Connect & JSON Backup:** Pin any profile to auto-apply whenever NoCUE Audio opens or your headset wakes up, save unlimited setups (remembering HW/SW mode, colors, sequence stops, speed, and sleep timer) in `localStorage` with validated JSON export/import, plus an in-app **Run on Startup** PWA guide and a dismissible Software Mode confirmation dialog.

### Hardware Settings, Audio Check & HID Diagnostics
- **Firmware Auto-Sleep Timer (`0x0D` / `0x0E`) & Power Saving (`0x0B`):** Written directly to headset firmware, plus one-click **Reset to Defaults**.
- **Auto-Probed Sidetone (`0x46` / `0x47`):** Automatically enabled on firmwares that expose Bragi sidetone; provides native OS mixer guidance otherwise.
- **Equalizer APO Reference Presets:** Official 10-band Corsair Virtuoso EQ curves with one-click Equalizer APO config copy and Dolby Access link.
- **Quick Stereo & Mic Check:** 100% local Web Audio L/R/Both balance test, throttled live VU meter, and **3-second local mic record & playback** (stored only in RAM).
- **HID Console & Property Scanner:** Live 64-byte TX/RX hex trace, strictly read-only Bragi `GET` property scanner, and one-click **Copy HID Info for GitHub Issue** Markdown export.
- **Bilingual & Installable PWA:** Full **English / Spanish (`EN / ES`)** localization and standalone desktop PWA support via Service Worker.

---

## Hardware Mode vs. Software Mode

Corsair Bragi headsets operate in two firmware states:

| Mode | Lighting Control | Physical Mic-Mute Button | Needs Tab Open? |
| :--- | :--- | :--- | :--- |
| **Hardware (`HW`)** | Onboard firmware brightness (`0–100%`, including `0%` Stealth) & onboard effect | **Fully active** (native green/red mic LED) | **No** — settings persist in firmware |
| **Software (`SW`)** | Live per-zone custom RGB (Static, Breathing, Spectrum, Dual Fade, Voice Reactive) or Mic Ring LED completely off | Paused while host controls LEDs (same behavior as iCUE) | **Yes** — automatically returns to `HW` on close/disconnect |

---

## Safety Guarantees

> [!IMPORTANT]
> NoCUE Audio **strictly avoids** firmware flashing, bootloader commands, Slipstream pairing/encryption-key commands (`RES_PAIRINGID`, `RES_ENCRYPTIONKEY`), and VOID v2 ANC opcode `0xD1` (known to lock up Virtuoso MCU firmware). Persistent property writes are bracketed in a safe Hardware Mode restore guard, and tab teardown fires a synchronous Hardware Mode restore packet so your physical mic-mute button stays responsive.

---

## Compatibility

Seamless hot-plug and automatic PID switching (`0x0A4A` ↔ `0x0A42` ↔ `0x0A41`) are supported for previously authorized devices via `navigator.hid.getDevices()`.

| Model | USB PID (`VID 0x1B1C`) | Mode | Protocol | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Corsair Virtuoso RGB Wireless (Active Dongle)** | `0x0A42` | Wireless | `virtuoso-bragi` | **Verified** |
| **Corsair Virtuoso RGB Wireless (Standby Dongle)** | `0x0A4A` | Wireless | `virtuoso-bragi` | **Verified** |
| **Corsair Virtuoso RGB** | `0x0A41` | USB Wired | `virtuoso-bragi` | **Verified** |
| Corsair Virtuoso SE / White / XT / Hi-Fi | `0x0A3D`, `0x0A3E`, `0x0A3F`, `0x0A45`, `0x0A46`, `0x0A49`, `0x0A62`, `0x0A63`, `0x0A64` | Wireless / Wired | `virtuoso-bragi` | Experimental |
| Corsair Virtuoso MAX | `0x2A02` | Wireless | `void-v2w` | Experimental |
| Corsair HS80 MAX | `0x0A97` | Wireless | `hs-bragi` | Experimental |
| Corsair HS70 / HS70 Pro | `0x0A38`, `0x0A4F` | Wireless | `void-legacy` | Experimental |
| Corsair VOID Wireless v2 | `0x2A08` | Wireless | `void-v2w` | Experimental |
| Corsair VOID Pro / Elite Wireless | `0x1B27`, `0x1B2A`, `0x0A55` | Wireless | `void-legacy` | Experimental |

### Browser Requirements
WebHID requires a Chromium-based browser over HTTPS (or `localhost`):
- **Google Chrome / Chromium** 89+
- **Microsoft Edge** 89+
- **Brave / Opera** 75+

> **Tip:** Close Corsair iCUE before connecting so it does not compete for the same HID interface.
> **Install as Desktop App (PWA):** Click **Install App** in the top bar (or your browser's address bar) to run NoCUE Audio in its own standalone window with zero background processes when closed.

### Linux Permissions (`udev`)
On Linux, grant your user non-root read/write access to Corsair HID devices (`VID 1b1c`):

```bash
echo 'SUBSYSTEM=="hidraw", ATTRS{idVendor}=="1b1c", MODE="0660", TAG+="uaccess"' | sudo tee /etc/udev/rules.d/99-corsair-nocue.rules
sudo udevadm control --reload-rules && sudo udevadm trigger
```

Unplug and replug your dongle or headset once after reloading udev rules.

---

## MCP Server for AI Agents

NoCUE Audio also ships a standalone local **Model Context Protocol (MCP)** server in [`mcp/`](mcp/README.md) (`nocue-audio-mcp`) so AI assistants (Claude Desktop, Cursor, Antigravity, VS Code Copilot, etc.) can inspect and control your Corsair headset directly over USB HID — completely separate from the static web app.

### Available MCP Tools
- **`get_headset_status`** — Live battery percentage, voltage (`mV`), charging state, firmware versions, HW/SW mode, brightness, and sleep timer.
- **`set_profile`** — Apply hardware-persisted presets (`gaming`, `stealth`) or software battery-saver presets (`max_battery`, `night`).
- **`set_brightness`** — Set firmware-persisted earcup LED brightness (`0–100%`) in Hardware Mode.
- **`set_sleep_timer`** — Configure or disable hardware auto-sleep timeout (`1–90` min).
- **`flash_notification_rgb`** — Flash a temporary RGB visual alert on your headset (e.g., when a long build or test suite finishes) and automatically restore your previous brightness and Hardware Mode.
- **`scan_bragi_properties`** — Strictly read-only Bragi `GET` scanner for community hardware diagnostics.

Each tool call opens the HID handle only for the duration of the command and releases it immediately afterwards so it never blocks the browser WebHID app. Uses native `node-hid` on Windows/macOS/Linux and falls back automatically to a Win32 HID bridge when running inside WSL2.

```json
{
  "mcpServers": {
    "nocue-audio": {
      "command": "npx",
      "args": ["-y", "nocue-audio-mcp"]
    }
  }
}
```

See [`mcp/README.md`](mcp/README.md) for full setup instructions, tool parameters, and Linux `udev` rules.

---

## Architecture

```text
mcp/                       # Standalone local MCP server for AI agents (stdio + node-hid / WSL2 bridge)
├── src/
│   ├── bragi.ts           # Bragi protocol builders/parsers & strict runtime safety allowlist
│   ├── transport.ts       # AutoHidTransport (native node-hid + zero-setup WSL2 Win32 fallback)
│   ├── headset.ts         # Open-operate-close CorsairHeadsetController with HW restore guard
│   ├── server.ts          # 6 MCP tools with Zod schemas & tool annotations
│   └── index.ts           # Stdio CLI entrypoint
src/
├── devices/
│   ├── registry.ts        # Model catalog (Verified vs. Experimental), PIDs, capabilities & WebHID filters
│   └── types.ts           # Telemetry, RGB, capability, and diagnostic TypeScript models
├── protocols/
│   ├── base.ts            # HeadsetProtocol interface, SerialTaskQueue, HID collection & Markdown dumpers
│   ├── virtuoso.ts        # Verified Corsair Bragi / V2W transport (wireless 0x09 & wired 0x08)
│   ├── hs.ts              # Experimental HS series Bragi adapter
│   ├── void.ts            # Experimental VOID Legacy (0xFFC5) & VOID v2W adapters
│   └── demo.ts            # Full offline WebHID simulator for GitHub Pages preview
├── components/
│   ├── HeadsetVisualizer.tsx   # Industrial CNC telemetry dial (Mic Ring LED + Corsair Sails RGB)
│   ├── BatteryCard.tsx         # Telemetry, discharge sparkline, OS alerts & Auto-Stealth
│   ├── RgbControlCard.tsx      # 8 RGB modes, speed control, custom sequence editor & Mic LED switch
│   ├── ProfilesBar.tsx         # HW/SW Quick Profiles & validated JSON import/export
│   ├── SwModeConfirmModal.tsx  # Dismissible Software Mode confirmation dialog
│   ├── AudioSettingsCard.tsx   # Auto-sleep, power saving, sidetone, Reset & Equalizer APO presets
│   ├── AudioTestCard.tsx       # Local Web Audio L/R test, VU meter & 3s mic record/playback
│   ├── HidInspector.tsx        # Raw TX/RX packet stream & read-only Bragi property scanner
│   └── CompatibilityTable.tsx  # Supported & community device matrix
├── i18n/
│   └── translations.ts    # Complete EN / ES dictionaries
└── utils/
    ├── profiles.ts        # Sanitized localStorage persistence & HSL/RGB utilities
    └── tabStatus.ts       # Dynamic browser tab title, SVG battery favicon & Notifications API
```

---

## Local Development

Requires **Node.js 20+** (tested on Node 22 LTS & Node 24).

```bash
git clone https://github.com/jaime-mp/nocue-audio.git
cd nocue-audio
npm install
npm run dev
```

Type-check, run the unit test suite (Vitest), and build the static bundle for production:

```bash
npm run typecheck
npm test
npm run build
npm run preview
```

---

## Contributing & Adding Corsair Headsets

NoCUE Audio is a community-driven open-source project — **forks, hardware test reports, and pull requests are very welcome!** The goal is to progressively test, verify, and expand support across the entire Corsair headset lineup together.

### 1. Test Your Headset (No Coding — 2 Minutes)
Have an `Experimental` or unlisted Corsair headset? Help us verify or add it:
1. Open [nocue-audio.jaimemartin.dev](https://nocue-audio.jaimemartin.dev) in Chrome or Edge and click **Scan All Corsair HID**.
2. Expand **HID Console & Protocol Inspector** at the bottom and run **Scan Supported Properties (Read-Only)**.
3. Click **Copy HID Info for GitHub Issue** and submit a new issue using our [Headset Support template](.github/ISSUE_TEMPLATE/new-headset.md).

### 2. Fork & Submit a Pull Request
Want to add a new USB PID, promote an `Experimental` model to `Verified`, or implement a protocol adapter?
1. **Fork** the repo and create a feature branch (`git checkout -b feat/support-hs80-rgb`).
2. Update `src/devices/registry.ts` and/or `src/protocols/`, plus unit tests in `*.test.ts`.
3. Verify all checks pass locally (`npm run typecheck && npm test && npm run build`).
4. Open a **Pull Request** — GitHub Actions CI will validate types, unit tests, and the production build automatically.

See [CONTRIBUTING.md](CONTRIBUTING.md) for full guidelines and our strict hardware safety rules.

---

## Acknowledgments

Protocol research informed by the open-source community:
- [AlejandroSocas/VirtuosoControl](https://github.com/AlejandroSocas/VirtuosoControl)
- [Sapd/HeadsetControl](https://github.com/Sapd/HeadsetControl)
- [OpenRGB](https://gitlab.com/CalcProgrammer1/OpenRGB)
- [ckb-next](https://github.com/ckb-next/ckb-next)

---

## License

Released under the [MIT License](LICENSE).
