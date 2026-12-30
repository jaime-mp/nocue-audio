# Contributing to NoCUE Audio

Thank you for helping expand **NoCUE Audio**! This project is built so the community can collaboratively test, verify, and add support for more Corsair headsets (Virtuoso, HS, VOID, and newer models) without requiring Corsair iCUE.

You are welcome to **open an issue**, **fork the repository**, or **submit a pull request**.

---

## Way 1: Test & Report Your Headset (No Coding Required)

If you own an `Experimental` or unlisted Corsair headset, you can help promote it to `Verified` or get it added in two minutes:

1. Close Corsair iCUE so it does not compete for the HID interface.
2. Open [NoCUE Audio](https://nocue-audio.jaimemartin.dev) in Chrome, Edge, Brave, or Opera and click **Scan All Corsair HID**.
3. Expand **HID Console & Protocol Inspector** at the bottom and click **Scan Supported Properties (Read-Only)**.
4. Click **Copy HID Info for GitHub Issue** (this only includes USB VID/PID, HID report descriptors, firmware version, and read-only property scan results — no personal data or serial numbers).
5. Open a new issue using the [Headset Support template](.github/ISSUE_TEMPLATE/new-headset.md) and note what worked (battery, charging, brightness/LEDs off, live RGB, auto-sleep, sidetone).

---

## Way 2: Fork & Open a Pull Request

Developers are encouraged to fork the repository and submit PRs to:
- Promote an `Experimental` model to `Verified` after live hardware testing.
- Add new USB PIDs and capability definitions in `src/devices/registry.ts`.
- Extend or add protocol adapters in `src/protocols/` (`virtuoso.ts`, `hs.ts`, `void.ts`, etc.).
- Improve UI/UX, translations (`src/i18n/translations.ts`), or unit tests (`*.test.ts`).

### Local Setup & Checks

```bash
npm install
npm run dev
```

Before opening a pull request, make sure all CI checks pass locally:

```bash
npm run typecheck
npm test
npm run build
```

### Mandatory Safety & Privacy Rules

All pull requests **must** adhere to these non-negotiable rules:
- **No dangerous hardware commands:** Never add firmware flashing, bootloader entry, Slipstream pairing/encryption-key commands (`RES_PAIRINGID`, `RES_ENCRYPTIONKEY`), or VOID v2 ANC opcode `0xD1` (known to lock up Virtuoso MCU firmware).
- **100% client-side / zero telemetry:** Do not add analytics, tracking scripts, external backend API calls, or secrets/tokens.
- **Keep translations in sync:** Any new UI copy must be added to both `en` and `es` in `src/i18n/translations.ts` (enforced by `src/i18n/translations.test.ts`).
- **Include tests for protocol changes:** Add or update unit tests in `src/protocols/` or `src/utils/` using mock `HIDDevice` objects so CI validates your changes automatically.
