import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildWebHidFilters,
  DEMO_SERIES_MODELS,
  findHeadsetModel,
  isMatchingControlCollection,
} from './devices/registry';
import type {
  BatterySample,
  HeadsetSeries,
  HeadsetTelemetry,
  HidDeviceDiagnostics,
  HidLogEntry,
  PropertyScanResult,
  RgbColor,
  RgbPreset,
  RgbSequenceTransition,
  RgbSpeed,
} from './devices/types';
import { createDemoProtocol, createProtocolForDevice } from './protocols';
import {
  getBatteryIndicatorColor,
  type HeadsetProtocol,
  type LogCallback,
} from './protocols/base';
import { TRANSLATIONS } from './i18n/translations';
import {
  DEFAULT_CUSTOM_SEQUENCE,
  findProfileById,
  hslToRgb,
  loadPreferences,
  MAX_CUSTOM_PROFILES,
  mixRgb,
  profileRequiresSoftwareMode,
  sampleSequenceColor,
  savePreferences,
  type HeadsetProfile,
  type PersistedPreferences,
} from './utils/profiles';
import {
  requestNotificationPermission,
  sendBatteryNotification,
  updateDynamicTabStatus,
} from './utils/tabStatus';
import { HeadsetVisualizer } from './components/HeadsetVisualizer';
import { ProfilesBar } from './components/ProfilesBar';
import { BatteryCard } from './components/BatteryCard';
import { RgbControlCard } from './components/RgbControlCard';
import { AudioSettingsCard } from './components/AudioSettingsCard';
import { AudioTestCard } from './components/AudioTestCard';
import { HidInspector } from './components/HidInspector';
import { CompatibilityTable } from './components/CompatibilityTable';
import { SwModeConfirmModal } from './components/SwModeConfirmModal';
import {
  AlertCircle,
  Download,
  ExternalLink,
  Github,
  Languages,
  LogOut,
  PlugZap,
  Search,
  Shield,
  Sparkles,
  Terminal,
  Usb,
} from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const MAX_LOGS = 250;
const MAX_HISTORY = 60;
const ANIM_INTERVAL_MS = 160;
const BATTERY_PULSE_INTERVAL_MS = 200;
const COLOR_THROTTLE_MS = 95;

function nowTimestamp(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8) + '.' + String(d.getMilliseconds()).padStart(3, '0');
}

function devicePriority(dev: HIDDevice): number {
  const model = findHeadsetModel(dev.productId);
  // Prefer wired headset (0x0A41) > active wireless dongle (0x0A42) > standby dongle (0x0A4A)
  if (dev.productId === 0x0a4a) return 1;
  if (model?.connectionMode === 'wired') return 3;
  if (model) return 2;
  return 0;
}

export function App() {
  const webHidSupported = typeof navigator !== 'undefined' && 'hid' in navigator;

  const [prefs, setPrefs] = useState<PersistedPreferences>(() => loadPreferences());
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const locale = prefs.locale;
  const t = TRANSLATIONS[locale];

  const localeRef = useRef(locale);
  localeRef.current = locale;

  const protocolRef = useRef<HeadsetProtocol | null>(null);
  const hidDeviceRef = useRef<HIDDevice | null>(null);
  const logIdRef = useRef(1);
  const logPausedRef = useRef(false);
  const connectBusyRef = useRef(false);
  const manualDisconnectRef = useRef(false);
  const refreshingRef = useRef(false);
  const lastVisibilityRefreshRef = useRef(0);

  const [telemetry, setTelemetry] = useState<HeadsetTelemetry | null>(null);
  const telemetryRef = useRef<HeadsetTelemetry | null>(null);
  telemetryRef.current = telemetry;

  const [diagnostics, setDiagnostics] = useState<HidDeviceDiagnostics | null>(null);
  const [logs, setLogs] = useState<HidLogEntry[]>([]);
  const [logPaused, setLogPaused] = useState(false);

  const [batteryHistory, setBatteryHistory] = useState<BatterySample[]>([]);
  const [scanResults, setScanResults] = useState<PropertyScanResult[]>([]);
  const [scanning, setScanning] = useState(false);

  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  const [pendingSwProfile, setPendingSwProfile] = useState<HeadsetProfile | null>(null);
  const [liveDisplayColor, setLiveDisplayColor] = useState<RgbColor | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const [connecting, setConnecting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const brightnessDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sleepDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sidetoneDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const colorThrottleRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingColorPushRef = useRef<(() => void) | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notifiedLowRef = useRef(false);
  const notifiedFullRef = useRef(false);
  const autoSaverTriggeredRef = useRef(false);
  const autoAppliedForOnlineRef = useRef(false);

  const clearPendingControlTimers = useCallback(() => {
    if (brightnessDebounceRef.current) {
      clearTimeout(brightnessDebounceRef.current);
      brightnessDebounceRef.current = null;
    }
    if (sleepDebounceRef.current) {
      clearTimeout(sleepDebounceRef.current);
      sleepDebounceRef.current = null;
    }
    if (sidetoneDebounceRef.current) {
      clearTimeout(sidetoneDebounceRef.current);
      sidetoneDebounceRef.current = null;
    }
    if (colorThrottleRef.current) {
      clearTimeout(colorThrottleRef.current);
      colorThrottleRef.current = null;
    }
    pendingColorPushRef.current = null;
  }, []);

  // Cleanup all timers on unmount
  useEffect(() => {
    return () => {
      clearPendingControlTimers();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    };
  }, [clearPendingControlTimers]);

  // Persist user preferences in localStorage and sync <html lang>
  useEffect(() => {
    savePreferences(prefs);
    document.documentElement.lang = prefs.locale;
  }, [prefs]);

  // Listen for PWA install prompt
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  };

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  const appendLog: LogCallback = useCallback((entry) => {
    if (logPausedRef.current) return;
    const item: HidLogEntry = {
      ...entry,
      id: logIdRef.current++,
      timestamp: nowTimestamp(),
    };
    setLogs((prev) => {
      const next = [...prev, item];
      return next.length > MAX_LOGS ? next.slice(next.length - MAX_LOGS) : next;
    });
  }, []);

  const recordBatterySample = useCallback(
    (percent: number | null, voltageMv: number | null, charging: boolean | null) => {
      if (percent === null) return;
      setBatteryHistory((prev) => {
        const next = [...prev, { ts: Date.now(), percent, voltageMv, charging }];
        return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
      });
    },
    []
  );

  // Sync dynamic tab title, dynamic SVG battery favicon, and OS notifications
  useEffect(() => {
    const connected = Boolean(telemetry?.connected && telemetry.headsetOnline);
    const pct = telemetry?.battery.percent ?? null;
    const charging = telemetry?.battery.charging ?? null;

    updateDynamicTabStatus(connected, pct, charging);

    if (!connected || pct === null || !prefs.notifyEnabled) return;

    if (!charging && pct <= prefs.notifyLowThreshold) {
      if (!notifiedLowRef.current) {
        notifiedLowRef.current = true;
        sendBatteryNotification(
          `NoCUE Audio — ${pct}%`,
          locale === 'es'
            ? `Batería baja (${pct}%). Conecta el cable USB-C pronto.`
            : `Low headset battery (${pct}%). Plug in USB-C soon.`
        );
      }
    } else if (pct > prefs.notifyLowThreshold + 3 || charging) {
      notifiedLowRef.current = false;
    }

    if (prefs.notifyOnFull && charging && pct >= 100) {
      if (!notifiedFullRef.current) {
        notifiedFullRef.current = true;
        sendBatteryNotification(
          'NoCUE Audio — 100%',
          locale === 'es'
            ? 'Carga completa. Ya puedes desconectar tus auriculares.'
            : 'Headset fully charged (100%). Ready to unplug.'
        );
      }
    } else if (!charging || pct < 98) {
      notifiedFullRef.current = false;
    }
  }, [
    telemetry?.connected,
    telemetry?.headsetOnline,
    telemetry?.battery.percent,
    telemetry?.battery.charging,
    prefs.notifyEnabled,
    prefs.notifyLowThreshold,
    prefs.notifyOnFull,
    locale,
  ]);

  const disconnectActive = useCallback(
    async (isManual = false) => {
      if (isManual) {
        manualDisconnectRef.current = true;
      }
      clearPendingControlTimers();
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }

      const proto = protocolRef.current;
      protocolRef.current = null;
      hidDeviceRef.current = null;
      if (proto) {
        try {
          await proto.disconnect();
        } catch {
          // Ignore close errors
        }
      }
      setTelemetry(null);
      setDiagnostics(null);
      setBatteryHistory([]);
      setScanResults([]);
      setActiveProfileId(null);
      setPendingSwProfile(null);
      setLiveDisplayColor(null);
      autoAppliedForOnlineRef.current = false;
    },
    [clearPendingControlTimers]
  );

  const openHidDevice = useCallback(
    async (device: HIDDevice, isAutoReconnect = false) => {
      if (connectBusyRef.current) return;
      connectBusyRef.current = true;
      manualDisconnectRef.current = false;
      setConnecting(true);
      setErrorMsg(null);
      try {
        await disconnectActive(false);
        const proto = createProtocolForDevice(device, appendLog);
        const state = await proto.connect();
        protocolRef.current = proto;
        hidDeviceRef.current = device;
        setTelemetry(state);
        setDiagnostics(proto.getDiagnostics());
        recordBatterySample(
          state.battery.percent,
          state.battery.voltageMv,
          state.battery.charging
        );
        if (isAutoReconnect) {
          showToast(TRANSLATIONS[localeRef.current].reconnectedToast);
        }
      } catch (err) {
        appendLog({
          direction: 'ERR',
          reportId: null,
          hex: '',
          annotation: err instanceof Error ? err.message : String(err),
        });
        if (!isAutoReconnect) {
          setErrorMsg(TRANSLATIONS[localeRef.current].errorConnect);
        }
      } finally {
        connectBusyRef.current = false;
        setConnecting(false);
      }
    },
    [appendLog, disconnectActive, recordBatterySample, showToast]
  );

  const pickBestAuthorizedDevice = useCallback(async (): Promise<HIDDevice | null> => {
    if (!webHidSupported) return null;
    try {
      const devices = await navigator.hid.getDevices();
      if (devices.length === 0) return null;
      const candidates = devices
        .filter((d) => {
          const model = findHeadsetModel(d.productId);
          return d.vendorId === 0x1b1c && isMatchingControlCollection(d, model);
        })
        .sort((a, b) => devicePriority(b) - devicePriority(a));
      return candidates[0] ?? null;
    } catch {
      return null;
    }
  }, [webHidSupported]);

  const handleConnect = async (scanAllCorsair = false) => {
    if (!webHidSupported || connectBusyRef.current) return;
    setErrorMsg(null);
    try {
      const devices = await navigator.hid.requestDevice({
        filters: buildWebHidFilters(scanAllCorsair),
      });
      if (!devices || devices.length === 0) return;

      const sorted = [...devices].sort((a, b) => devicePriority(b) - devicePriority(a));
      const chosen =
        sorted.find((d) => isMatchingControlCollection(d, findHeadsetModel(d.productId))) ??
        sorted[0];
      await openHidDevice(chosen, false);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        return;
      }
      setErrorMsg(t.errorConnect);
    }
  };

  const handleStartDemo = async () => {
    if (connectBusyRef.current) return;
    connectBusyRef.current = true;
    setConnecting(true);
    setErrorMsg(null);
    try {
      await disconnectActive(false);
      const proto = createDemoProtocol(appendLog);
      const state = await proto.connect();
      protocolRef.current = proto;
      setTelemetry(state);
      setDiagnostics(proto.getDiagnostics());
      // Seed 3 realistic initial history points so the demo sparkline is immediately visible
      const now = Date.now();
      setBatteryHistory([
        { ts: now - 12 * 60_000, percent: 84, voltageMv: 4140, charging: false },
        { ts: now - 6 * 60_000, percent: 83, voltageMv: 4136, charging: false },
        {
          ts: now,
          percent: state.battery.percent ?? 82,
          voltageMv: state.battery.voltageMv,
          charging: state.battery.charging,
        },
      ]);
    } finally {
      connectBusyRef.current = false;
      setConnecting(false);
    }
  };

  // Auto-reconnect previously authorized Corsair headset on load & hot-plug (handles 0x0A4A <-> 0x0A42 <-> 0x0A41)
  useEffect(() => {
    if (!webHidSupported) return;
    let cancelled = false;

    const tryAutoReconnect = async () => {
      if (cancelled || protocolRef.current || manualDisconnectRef.current) return;
      const candidate = await pickBestAuthorizedDevice();
      if (!cancelled && candidate && !protocolRef.current && !manualDisconnectRef.current) {
        await openHidDevice(candidate, true);
      }
    };

    void tryAutoReconnect();

    const onConnect = (ev: HIDConnectionEvent) => {
      const dev = ev.device;
      const model = findHeadsetModel(dev.productId);
      const isControl =
        dev.vendorId === 0x1b1c && isMatchingControlCollection(dev, model);
      if (!isControl) return;

      const currentDev = hidDeviceRef.current;
      const isDemo = protocolRef.current?.family === 'demo';
      if (isDemo) return;

      const shouldUpgrade =
        currentDev !== null &&
        currentDev !== dev &&
        (devicePriority(dev) > devicePriority(currentDev) ||
          !telemetryRef.current?.headsetOnline);

      if (!protocolRef.current || shouldUpgrade) {
        appendLog({
          direction: 'INFO',
          reportId: null,
          hex: '',
          annotation: `Detected Corsair HID attach (PID 0x${dev.productId.toString(16).toUpperCase().padStart(4, '0')})`,
        });
        void openHidDevice(dev, true);
      }
    };

    const onDisconnect = (ev: HIDConnectionEvent) => {
      if (hidDeviceRef.current && ev.device === hidDeviceRef.current) {
        appendLog({
          direction: 'INFO',
          reportId: null,
          hex: '',
          annotation: 'USB device physically disconnected',
        });
        const wasManual = manualDisconnectRef.current;
        void disconnectActive(false).then(() => {
          if (cancelled || wasManual) return;
          // After a PID switch (e.g. 0x0A42 -> 0x0A4A standby or 0x0A42 -> 0x0A41 wired),
          // check if another authorized Corsair interface is already enumerated.
          reconnectTimerRef.current = setTimeout(async () => {
            reconnectTimerRef.current = null;
            if (cancelled || protocolRef.current || manualDisconnectRef.current) return;
            const fallback = await pickBestAuthorizedDevice();
            if (!cancelled && fallback && !protocolRef.current) {
              await openHidDevice(fallback, true);
            }
          }, 350);
        });
      }
    };

    navigator.hid.addEventListener('connect', onConnect);
    navigator.hid.addEventListener('disconnect', onDisconnect);
    return () => {
      cancelled = true;
      navigator.hid.removeEventListener('connect', onConnect);
      navigator.hid.removeEventListener('disconnect', onDisconnect);
    };
  }, [appendLog, disconnectActive, openHidDevice, pickBestAuthorizedDevice, webHidSupported]);

  // Restore Hardware Mode synchronously on tab unload so physical mic-mute stays active
  useEffect(() => {
    const onUnload = () => {
      const proto = protocolRef.current;
      if (!proto) return;
      if (proto.returnToHardwareModeImmediate) {
        proto.returnToHardwareModeImmediate();
      } else {
        void proto.returnToHardwareMode();
      }
    };
    window.addEventListener('pagehide', onUnload);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('pagehide', onUnload);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, []);

  // Battery refresh helper (also hydrates full headset settings on offline -> online transition)
  const handleRefreshBattery = useCallback(async () => {
    const proto = protocolRef.current;
    if (!proto || refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    try {
      const wasOnline = telemetryRef.current?.headsetOnline ?? false;
      const res = await proto.refreshBattery();
      if (protocolRef.current !== proto) return;

      let synced = null;
      if (!wasOnline && res.headsetOnline && proto.syncHeadsetSettings) {
        synced = await proto.syncHeadsetSettings().catch(() => null);
      }
      if (protocolRef.current !== proto) return;

      setTelemetry((prev) => {
        if (!prev) return prev;
        if (synced) {
          return {
            ...prev,
            headsetOnline: res.headsetOnline,
            battery: res.battery,
            headsetFirmware: synced.headsetFirmware,
            operatingMode: synced.operatingMode,
            pollingRateHz: synced.pollingRateHz,
            sleepTimer: synced.sleepTimer,
            powerSaving: synced.powerSaving,
            sidetone: synced.sidetone,
            rgb: {
              ...prev.rgb,
              brightness: synced.brightness,
              preset: synced.brightness === 0 ? 'off' : prev.rgb.preset === 'off' ? 'static' : prev.rgb.preset,
              liveModeActive: synced.operatingMode === 'software',
            },
          };
        }
        return {
          ...prev,
          headsetOnline: res.headsetOnline,
          battery: res.battery,
        };
      });
      recordBatterySample(
        res.battery.percent,
        res.battery.voltageMv,
        res.battery.charging
      );
      setDiagnostics(proto.getDiagnostics());
    } catch (err) {
      // Handle stale HID handle (e.g. after OS sleep/hibernation)
      appendLog({
        direction: 'ERR',
        reportId: null,
        hex: '',
        annotation: `Battery poll failed: ${err instanceof Error ? err.message : String(err)}`,
      });
      const dev = hidDeviceRef.current;
      if (dev && !dev.opened) {
        await disconnectActive(false);
        const replacement = await pickBestAuthorizedDevice();
        if (replacement && !manualDisconnectRef.current) {
          void openHidDevice(replacement, true);
        }
      }
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  }, [appendLog, disconnectActive, openHidDevice, pickBestAuthorizedDevice, recordBatterySample]);

  // Refresh battery when returning to tab / waking from OS sleep
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastVisibilityRefreshRef.current < 5000) return;
      lastVisibilityRefreshRef.current = now;
      if (protocolRef.current && protocolRef.current.family !== 'demo') {
        void handleRefreshBattery();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [handleRefreshBattery]);

  // Auto-poll battery
  useEffect(() => {
    if (!telemetry?.connected || prefs.pollIntervalSec <= 0) return;
    const id = setInterval(() => {
      void handleRefreshBattery();
    }, prefs.pollIntervalSec * 1000);
    return () => clearInterval(id);
  }, [telemetry?.connected, prefs.pollIntervalSec, handleRefreshBattery]);

  // Heartbeat while in Software Mode (Live RGB or LEDs Off) every 40s
  useEffect(() => {
    if (!telemetry?.connected || telemetry.operatingMode !== 'software') return;
    const id = setInterval(async () => {
      const proto = protocolRef.current;
      if (!proto) return;
      try {
        const ok = await proto.sendHeartbeat();
        if (!ok && protocolRef.current === proto) {
          void handleRefreshBattery();
        }
      } catch {
        // Handled by visibility / next battery poll
      }
    }, 40_000);
    return () => clearInterval(id);
  }, [telemetry?.connected, telemetry?.operatingMode, handleRefreshBattery]);

  // Helper to push live RGB zones without triggering unnecessary React re-renders
  const pushRgbFrame = useCallback(
    async (
      logoColor: RgbColor,
      brightness: number,
      micColor: RgbColor,
      micEnabled: boolean,
      batteryPercent: number | null,
      charging: boolean | null,
      isAnimationFrame = false
    ): Promise<boolean> => {
      const proto = protocolRef.current;
      if (!proto) return false;
      const battLedColor = getBatteryIndicatorColor(batteryPercent, charging);
      try {
        const ok = await proto.setRgbZones(
          {
            logoColor,
            logoBrightness: brightness,
            micColor,
            micBrightness: micEnabled ? 100 : 0,
            batteryColor: battLedColor,
            batteryBrightness: brightness > 0 ? 75 : 0,
          },
          { isAnimationFrame }
        );
        if (ok) {
          setTelemetry((prev) => {
            if (!prev) return prev;
            if (prev.operatingMode === 'software' && prev.rgb.liveModeActive) {
              return prev;
            }
            return {
              ...prev,
              operatingMode: 'software',
              rgb: { ...prev.rgb, liveModeActive: true },
            };
          });
        }
        return ok;
      } catch {
        return false;
      }
    },
    []
  );

  // Coalesced trailing throttle for continuous <input type="color"> drags
  const scheduleColorPush = useCallback((fn: () => void) => {
    pendingColorPushRef.current = fn;
    if (colorThrottleRef.current) return;
    // Execute immediately on leading edge, then throttle trailing updates
    const run = pendingColorPushRef.current;
    pendingColorPushRef.current = null;
    run();
    colorThrottleRef.current = setTimeout(() => {
      colorThrottleRef.current = null;
      const trailing = pendingColorPushRef.current;
      if (trailing) {
        pendingColorPushRef.current = null;
        trailing();
      }
    }, COLOR_THROTTLE_MS);
  }, []);

  // Breathing animation loop (self-scheduling with queue backpressure — zero pile-up!)
  useEffect(() => {
    if (
      !telemetry?.connected ||
      !telemetry.headsetOnline ||
      !telemetry.rgb.liveModeActive ||
      telemetry.rgb.preset !== 'breathing' ||
      telemetry.rgb.brightness === 0
    ) {
      return;
    }

    let cancelled = false;
    let phase = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const step = async () => {
      if (cancelled) return;
      const cur = telemetryRef.current;
      const proto = protocolRef.current;
      if (
        !cur ||
        !proto ||
        !cur.headsetOnline ||
        !cur.rgb.liveModeActive ||
        cur.rgb.preset !== 'breathing' ||
        cur.rgb.brightness === 0
      ) {
        return;
      }

      if (proto.isQueueBusy?.()) {
        timer = setTimeout(step, 120);
        return;
      }

      phase += 0.32 * cur.rgb.speed;
      const wave = 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(phase));
      const base = cur.rgb.logoColor;
      const scaled: RgbColor = {
        r: Math.round(base.r * wave),
        g: Math.round(base.g * wave),
        b: Math.round(base.b * wave),
      };

      const ok = await pushRgbFrame(
        scaled,
        cur.rgb.brightness,
        cur.rgb.micColor,
        cur.rgb.micLedEnabled,
        cur.battery.percent,
        cur.battery.charging,
        true
      );
      if (!cancelled) {
        timer = setTimeout(step, ok ? ANIM_INTERVAL_MS : 1200);
      }
    };

    timer = setTimeout(step, 60);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [
    telemetry?.connected,
    telemetry?.headsetOnline,
    telemetry?.rgb.liveModeActive,
    telemetry?.rgb.preset,
    telemetry?.rgb.brightness === 0,
    pushRgbFrame,
  ]);

  // Spectrum Rainbow Cycle animation loop (self-scheduling with queue backpressure)
  useEffect(() => {
    if (
      !telemetry?.connected ||
      !telemetry.headsetOnline ||
      !telemetry.rgb.liveModeActive ||
      telemetry.rgb.preset !== 'spectrum' ||
      telemetry.rgb.brightness === 0
    ) {
      setLiveDisplayColor(null);
      return;
    }

    let cancelled = false;
    let hue = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const step = async () => {
      if (cancelled) return;
      const cur = telemetryRef.current;
      const proto = protocolRef.current;
      if (
        !cur ||
        !proto ||
        !cur.headsetOnline ||
        !cur.rgb.liveModeActive ||
        cur.rgb.preset !== 'spectrum' ||
        cur.rgb.brightness === 0
      ) {
        return;
      }

      if (proto.isQueueBusy?.()) {
        timer = setTimeout(step, 120);
        return;
      }

      hue = (hue + 8 * cur.rgb.speed) % 360;
      const color = hslToRgb(hue, 1, 0.52);
      setLiveDisplayColor(color);

      const ok = await pushRgbFrame(
        color,
        cur.rgb.brightness,
        cur.rgb.micColor,
        cur.rgb.micLedEnabled,
        cur.battery.percent,
        cur.battery.charging,
        true
      );
      if (!cancelled) {
        timer = setTimeout(step, ok ? ANIM_INTERVAL_MS : 1200);
      }
    };

    void step();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [
    telemetry?.connected,
    telemetry?.headsetOnline,
    telemetry?.rgb.liveModeActive,
    telemetry?.rgb.preset,
    telemetry?.rgb.brightness === 0,
    pushRgbFrame,
  ]);

  // Dual-Color Fade animation loop (blends logoColor <-> secondaryColor with queue backpressure)
  useEffect(() => {
    if (
      !telemetry?.connected ||
      !telemetry.headsetOnline ||
      !telemetry.rgb.liveModeActive ||
      telemetry.rgb.preset !== 'dual' ||
      telemetry.rgb.brightness === 0
    ) {
      return;
    }

    let cancelled = false;
    let phase = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const step = async () => {
      if (cancelled) return;
      const cur = telemetryRef.current;
      const proto = protocolRef.current;
      if (
        !cur ||
        !proto ||
        !cur.headsetOnline ||
        !cur.rgb.liveModeActive ||
        cur.rgb.preset !== 'dual' ||
        cur.rgb.brightness === 0
      ) {
        return;
      }

      if (proto.isQueueBusy?.()) {
        timer = setTimeout(step, 120);
        return;
      }

      phase += 0.24 * cur.rgb.speed;
      const blend = 0.5 + 0.5 * Math.sin(phase);
      const color = mixRgb(cur.rgb.logoColor, cur.rgb.secondaryColor, blend);
      setLiveDisplayColor(color);

      const ok = await pushRgbFrame(
        color,
        cur.rgb.brightness,
        cur.rgb.micColor,
        cur.rgb.micLedEnabled,
        cur.battery.percent,
        cur.battery.charging,
        true
      );
      if (!cancelled) {
        timer = setTimeout(step, ok ? ANIM_INTERVAL_MS : 1200);
      }
    };

    void step();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      setLiveDisplayColor(null);
    };
  }, [
    telemetry?.connected,
    telemetry?.headsetOnline,
    telemetry?.rgb.liveModeActive,
    telemetry?.rgb.preset,
    telemetry?.rgb.brightness === 0,
    pushRgbFrame,
  ]);

  // Custom Keyframe Sequence animation loop (2..6 stops, Smooth Fade or Hard Step)
  useEffect(() => {
    if (
      !telemetry?.connected ||
      !telemetry.headsetOnline ||
      !telemetry.rgb.liveModeActive ||
      telemetry.rgb.preset !== 'custom' ||
      telemetry.rgb.brightness === 0
    ) {
      return;
    }

    let cancelled = false;
    let position = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const step = async () => {
      if (cancelled) return;
      const cur = telemetryRef.current;
      const proto = protocolRef.current;
      if (
        !cur ||
        !proto ||
        !cur.headsetOnline ||
        !cur.rgb.liveModeActive ||
        cur.rgb.preset !== 'custom' ||
        cur.rgb.brightness === 0
      ) {
        return;
      }

      if (proto.isQueueBusy?.()) {
        timer = setTimeout(step, 120);
        return;
      }

      const stops = cur.rgb.customColors;
      position = (position + 0.12 * cur.rgb.speed) % Math.max(1, stops.length);
      const color = sampleSequenceColor(stops, position, cur.rgb.customTransition);
      setLiveDisplayColor(color);

      const ok = await pushRgbFrame(
        color,
        cur.rgb.brightness,
        cur.rgb.micColor,
        cur.rgb.micLedEnabled,
        cur.battery.percent,
        cur.battery.charging,
        true
      );
      if (!cancelled) {
        timer = setTimeout(step, ok ? ANIM_INTERVAL_MS : 1200);
      }
    };

    void step();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      setLiveDisplayColor(null);
    };
  }, [
    telemetry?.connected,
    telemetry?.headsetOnline,
    telemetry?.rgb.liveModeActive,
    telemetry?.rgb.preset,
    telemetry?.rgb.brightness === 0,
    pushRgbFrame,
  ]);

  // Voice-Reactive local Web Audio RGB modulation (only opens mic while preset === 'voice')
  useEffect(() => {
    if (
      !telemetry?.connected ||
      !telemetry.headsetOnline ||
      !telemetry.rgb.liveModeActive ||
      telemetry.rgb.preset !== 'voice' ||
      telemetry.rgb.brightness === 0
    ) {
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (stream) {
        stream.getTracks().forEach((tr) => tr.stop());
        stream = null;
      }
      if (ctx) {
        void ctx.close().catch(() => undefined);
        ctx = null;
      }
      setLiveDisplayColor(null);
    };

    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          cleanup();
          return;
        }
        ctx = new AudioContext();
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        if (cancelled) {
          cleanup();
          return;
        }
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.65;
        source.connect(analyser);

        const data = new Uint8Array(analyser.frequencyBinCount);
        let smoothLevel = 0;

        const step = async () => {
          if (cancelled) return;
          const cur = telemetryRef.current;
          const proto = protocolRef.current;
          if (
            !cur ||
            !proto ||
            !cur.headsetOnline ||
            !cur.rgb.liveModeActive ||
            cur.rgb.preset !== 'voice' ||
            cur.rgb.brightness === 0
          ) {
            return;
          }

          if (proto.isQueueBusy?.()) {
            timer = setTimeout(step, 100);
            return;
          }

          analyser.getByteTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sumSq += v * v;
          }
          const rms = Math.sqrt(sumSq / data.length);
          const instant = Math.min(1, rms * 3.4);
          smoothLevel = instant > smoothLevel ? instant : smoothLevel * 0.72 + instant * 0.28;

          const blended = mixRgb(cur.rgb.logoColor, cur.rgb.secondaryColor, smoothLevel);
          const gain = 0.14 + 0.86 * smoothLevel;
          const modulated: RgbColor = {
            r: Math.round(blended.r * gain),
            g: Math.round(blended.g * gain),
            b: Math.round(blended.b * gain),
          };
          setLiveDisplayColor(modulated);

          const ok = await pushRgbFrame(
            modulated,
            cur.rgb.brightness,
            cur.rgb.micColor,
            cur.rgb.micLedEnabled,
            cur.battery.percent,
            cur.battery.charging,
            true
          );
          if (!cancelled) {
            timer = setTimeout(step, ok ? ANIM_INTERVAL_MS : 1200);
          }
        };

        void step();
      } catch {
        cleanup();
        if (!cancelled) {
          showToast(TRANSLATIONS[localeRef.current].micPermissionErr);
          setTelemetry((prev) =>
            prev && prev.rgb.preset === 'voice'
              ? { ...prev, rgb: { ...prev.rgb, preset: 'static' } }
              : prev
          );
        }
      }
    };

    void start();
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [
    telemetry?.connected,
    telemetry?.headsetOnline,
    telemetry?.rgb.liveModeActive,
    telemetry?.rgb.preset,
    telemetry?.rgb.brightness === 0,
    pushRgbFrame,
    showToast,
  ]);

  // Auto-Stealth Battery Saver: drops Logo LEDs to 0% (HW Mode) below low threshold
  useEffect(() => {
    const connected = Boolean(telemetry?.connected && telemetry.headsetOnline);
    const pct = telemetry?.battery.percent ?? null;
    const charging = telemetry?.battery.charging ?? null;

    if (!connected || pct === null || !prefs.autoBatterySaver) return;

    if (!charging && pct <= prefs.notifyLowThreshold) {
      if (!autoSaverTriggeredRef.current) {
        autoSaverTriggeredRef.current = true;
        const cur = telemetryRef.current;
        const proto = protocolRef.current;
        if (cur && proto && (cur.rgb.brightness > 0 || cur.operatingMode === 'software')) {
          clearPendingControlTimers();
          setLiveDisplayColor(null);
          setActiveProfileId('builtin-stealth');
          setTelemetry((prev) =>
            prev
              ? {
                  ...prev,
                  operatingMode: 'hardware',
                  rgb: {
                    ...prev.rgb,
                    preset: 'off',
                    brightness: 0,
                    micLedEnabled: true,
                    liveModeActive: false,
                  },
                }
              : prev
          );
          void proto
            .setBrightness(0)
            .then(() => proto.returnToHardwareMode())
            .catch(() => undefined);
          showToast(TRANSLATIONS[localeRef.current].autoSaverTriggered);
        }
      }
    } else if (charging || pct > prefs.notifyLowThreshold + 3) {
      autoSaverTriggeredRef.current = false;
    }
  }, [
    telemetry?.connected,
    telemetry?.headsetOnline,
    telemetry?.battery.percent,
    telemetry?.battery.charging,
    prefs.autoBatterySaver,
    prefs.notifyLowThreshold,
    clearPendingControlTimers,
    showToast,
  ]);

  // Battery-sync RGB update (pulses yellow when charging <100%, solid emerald at 100%)
  const isChargingIncomplete =
    Boolean(telemetry?.battery.charging) && (telemetry?.battery.percent ?? 0) < 100;

  useEffect(() => {
    if (
      !telemetry?.connected ||
      !telemetry.headsetOnline ||
      !telemetry.rgb.liveModeActive ||
      telemetry.rgb.preset !== 'battery' ||
      telemetry.rgb.brightness === 0
    ) {
      return;
    }

    if (!isChargingIncomplete) {
      const c =
        telemetry.battery.charging && (telemetry.battery.percent ?? 0) >= 100
          ? { r: 34, g: 197, b: 94 }
          : getBatteryIndicatorColor(
              telemetry.battery.percent,
              telemetry.battery.charging
            );
      void pushRgbFrame(
        c,
        telemetry.rgb.brightness,
        telemetry.rgb.micColor,
        telemetry.rgb.micLedEnabled,
        telemetry.battery.percent,
        telemetry.battery.charging,
        false
      );
      return;
    }

    let cancelled = false;
    let phase = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const step = async () => {
      if (cancelled) return;
      const cur = telemetryRef.current;
      const proto = protocolRef.current;
      if (
        !cur ||
        !proto ||
        !cur.headsetOnline ||
        !cur.rgb.liveModeActive ||
        cur.rgb.preset !== 'battery' ||
        cur.rgb.brightness === 0
      ) {
        return;
      }

      if (proto.isQueueBusy?.()) {
        timer = setTimeout(step, 120);
        return;
      }

      phase += 0.34;
      const wave = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(phase));
      const yellow: RgbColor = {
        r: Math.round(245 * wave),
        g: Math.round(224 * wave),
        b: Math.round(39 * wave),
      };

      const ok = await pushRgbFrame(
        yellow,
        cur.rgb.brightness,
        cur.rgb.micColor,
        cur.rgb.micLedEnabled,
        cur.battery.percent,
        cur.battery.charging,
        true
      );
      if (!cancelled) {
        timer = setTimeout(step, ok ? BATTERY_PULSE_INTERVAL_MS : 1200);
      }
    };

    void step();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [
    telemetry?.connected,
    telemetry?.headsetOnline,
    telemetry?.rgb.liveModeActive,
    telemetry?.rgb.preset,
    telemetry?.rgb.brightness,
    telemetry?.rgb.micColor,
    telemetry?.rgb.micLedEnabled,
    telemetry?.battery.percent,
    telemetry?.battery.charging,
    isChargingIncomplete,
    pushRgbFrame,
  ]);

  // ── UI Action Handlers (stabilized with useCallback for React.memo) ─
  const handleToggleNotifications = useCallback(async () => {
    if (prefs.notifyEnabled) {
      setPrefs((p) => ({ ...p, notifyEnabled: false }));
      return;
    }
    const perm = await requestNotificationPermission();
    if (perm === 'granted') {
      setPrefs((p) => ({ ...p, notifyEnabled: true }));
    } else {
      showToast(TRANSLATIONS[localeRef.current].alertsBlocked);
    }
  }, [prefs.notifyEnabled, showToast]);

  const handleTurnOffLeds = useCallback(async () => {
    if (!telemetryRef.current || !protocolRef.current) return;
    clearPendingControlTimers();
    setActiveProfileId(null);
    const ok = await protocolRef.current.turnOffLeds().catch(() => false);
    if (ok) {
      setTelemetry((prev) =>
        prev
          ? {
              ...prev,
              operatingMode: 'software',
              rgb: {
                ...prev.rgb,
                preset: 'off',
                brightness: 0,
                micLedEnabled: false,
                liveModeActive: true,
              },
            }
          : prev
      );
    }
  }, [clearPendingControlTimers]);

  const handleBrightnessChange = useCallback(
    (percent: number) => {
      const cur = telemetryRef.current;
      if (!cur || !protocolRef.current) return;
      setActiveProfileId(null);
      const wasOff = cur.rgb.preset === 'off' || cur.rgb.brightness === 0;
      const nextPreset: RgbPreset =
        percent === 0 ? 'off' : cur.rgb.preset === 'off' ? 'static' : cur.rgb.preset;

      setTelemetry((prev) =>
        prev
          ? {
              ...prev,
              rgb: {
                ...prev.rgb,
                brightness: percent,
                preset: nextPreset,
                micLedEnabled: percent === 0 ? false : prev.rgb.micLedEnabled,
              },
            }
          : prev
      );

      if (brightnessDebounceRef.current) clearTimeout(brightnessDebounceRef.current);
      brightnessDebounceRef.current = setTimeout(() => {
        brightnessDebounceRef.current = null;
        const latest = telemetryRef.current;
        const proto = protocolRef.current;
        if (!latest || !proto) return;

        if (percent === 0) {
          void proto.turnOffLeds().then((ok) => {
            if (!ok) return;
            setTelemetry((prev) =>
              prev
                ? {
                    ...prev,
                    operatingMode: 'software',
                    rgb: {
                      ...prev.rgb,
                      preset: 'off',
                      brightness: 0,
                      micLedEnabled: false,
                      liveModeActive: true,
                    },
                  }
                : prev
            );
          });
          return;
        }

        // If we are in Software Mode (e.g. recovering from LEDs Off where RGB buffer was 0,0,0),
        // re-push the RGB frame so Logo & Battery zones visibly light back up!
        if (
          (latest.operatingMode === 'software' || wasOff) &&
          (latest.rgb.preset === 'static' || latest.rgb.preset === 'battery')
        ) {
          const targetColor =
            latest.rgb.preset === 'battery'
              ? getBatteryIndicatorColor(latest.battery.percent, latest.battery.charging)
              : latest.rgb.logoColor;
          void pushRgbFrame(
            targetColor,
            percent,
            latest.rgb.micColor,
            latest.rgb.micLedEnabled,
            latest.battery.percent,
            latest.battery.charging
          );
        } else {
          void proto.setBrightness(percent);
        }
      }, 120);
    },
    [pushRgbFrame]
  );

  const handlePresetChange = useCallback(
    async (preset: RgbPreset) => {
      const cur = telemetryRef.current;
      if (!cur || !protocolRef.current) return;
      setActiveProfileId(null);
      if (preset === 'off') {
        await handleTurnOffLeds();
        return;
      }
      const nextBrightness = cur.rgb.brightness === 0 ? 80 : cur.rgb.brightness;
      setTelemetry((prev) =>
        prev
          ? {
              ...prev,
              rgb: {
                ...prev.rgb,
                preset,
                brightness: nextBrightness,
                liveModeActive: true,
              },
            }
          : prev
      );
      // Animated & Voice effects push their own frames cleanly without duplicating
      if (
        preset === 'spectrum' ||
        preset === 'dual' ||
        preset === 'custom' ||
        preset === 'voice' ||
        preset === 'battery'
      ) {
        return;
      }

      await pushRgbFrame(
        cur.rgb.logoColor,
        nextBrightness,
        cur.rgb.micColor,
        cur.rgb.micLedEnabled,
        cur.battery.percent,
        cur.battery.charging
      );
    },
    [handleTurnOffLeds, pushRgbFrame]
  );

  const handleLogoColorChange = useCallback(
    (color: RgbColor) => {
      const cur = telemetryRef.current;
      if (!cur) return;
      setActiveProfileId(null);
      const nextBrightness = cur.rgb.brightness === 0 ? 80 : cur.rgb.brightness;
      const nextPreset: RgbPreset =
        cur.rgb.preset === 'off' ||
        cur.rgb.preset === 'battery' ||
        cur.rgb.preset === 'spectrum' ||
        cur.rgb.preset === 'custom'
          ? 'static'
          : cur.rgb.preset;

      setTelemetry((prev) =>
        prev
          ? {
              ...prev,
              rgb: {
                ...prev.rgb,
                logoColor: color,
                brightness: nextBrightness,
                preset: nextPreset,
                liveModeActive: true,
              },
            }
          : prev
      );

      if (nextPreset === 'dual' || nextPreset === 'voice') return;

      scheduleColorPush(() => {
        const latest = telemetryRef.current;
        if (!latest) return;
        void pushRgbFrame(
          latest.rgb.logoColor,
          latest.rgb.brightness,
          latest.rgb.micColor,
          latest.rgb.micLedEnabled,
          latest.battery.percent,
          latest.battery.charging
        );
      });
    },
    [pushRgbFrame, scheduleColorPush]
  );

  const handleSecondaryColorChange = useCallback((color: RgbColor) => {
    setActiveProfileId(null);
    setTelemetry((prev) =>
      prev ? { ...prev, rgb: { ...prev.rgb, secondaryColor: color } } : prev
    );
  }, []);

  const handleCustomColorsChange = useCallback((colors: RgbColor[]) => {
    if (colors.length < 2 || colors.length > 6) return;
    setActiveProfileId(null);
    setTelemetry((prev) =>
      prev ? { ...prev, rgb: { ...prev.rgb, customColors: colors } } : prev
    );
  }, []);

  const handleCustomTransitionChange = useCallback((transition: RgbSequenceTransition) => {
    setActiveProfileId(null);
    setTelemetry((prev) =>
      prev ? { ...prev, rgb: { ...prev.rgb, customTransition: transition } } : prev
    );
  }, []);

  const handleSpeedChange = useCallback((speed: RgbSpeed) => {
    setActiveProfileId(null);
    setTelemetry((prev) =>
      prev ? { ...prev, rgb: { ...prev.rgb, speed } } : prev
    );
  }, []);

  const handleMicColorChange = useCallback(
    (color: RgbColor) => {
      if (!telemetryRef.current) return;
      setActiveProfileId(null);
      setTelemetry((prev) =>
        prev ? { ...prev, rgb: { ...prev.rgb, micColor: color, micLedEnabled: true } } : prev
      );
      scheduleColorPush(() => {
        const latest = telemetryRef.current;
        if (!latest) return;
        void pushRgbFrame(
          latest.rgb.logoColor,
          latest.rgb.brightness,
          latest.rgb.micColor,
          true,
          latest.battery.percent,
          latest.battery.charging
        );
      });
    },
    [pushRgbFrame, scheduleColorPush]
  );

  const handleMicLedToggle = useCallback(
    async (enabled: boolean) => {
      const cur = telemetryRef.current;
      if (!cur) return;
      setActiveProfileId(null);
      setTelemetry((prev) =>
        prev ? { ...prev, rgb: { ...prev.rgb, micLedEnabled: enabled } } : prev
      );
      await pushRgbFrame(
        cur.rgb.logoColor,
        cur.rgb.brightness,
        cur.rgb.micColor,
        enabled,
        cur.battery.percent,
        cur.battery.charging
      );
    },
    [pushRgbFrame]
  );

  const handleRestoreHwMode = useCallback(async () => {
    const proto = protocolRef.current;
    if (!proto) return;
    clearPendingControlTimers();
    setLiveDisplayColor(null);
    // Stop animated presets first so their effects do not re-enter SW mode!
    setTelemetry((prev) => {
      if (!prev) return prev;
      const isAnimated =
        prev.rgb.preset === 'breathing' ||
        prev.rgb.preset === 'spectrum' ||
        prev.rgb.preset === 'dual' ||
        prev.rgb.preset === 'custom' ||
        prev.rgb.preset === 'voice' ||
        prev.rgb.preset === 'battery';
      return {
        ...prev,
        operatingMode: 'hardware',
        rgb: {
          ...prev.rgb,
          preset: isAnimated ? 'static' : prev.rgb.preset,
          micLedEnabled: prev.rgb.brightness === 0 ? true : prev.rgb.micLedEnabled,
          liveModeActive: false,
        },
      };
    });
    await proto.returnToHardwareMode().catch(() => false);
  }, [clearPendingControlTimers]);

  const handleSleepTimerChange = useCallback((minutes: number) => {
    if (!protocolRef.current) return;
    setActiveProfileId(null);
    setTelemetry((prev) =>
      prev ? { ...prev, sleepTimer: { enabled: minutes > 0, minutes } } : prev
    );
    if (sleepDebounceRef.current) clearTimeout(sleepDebounceRef.current);
    sleepDebounceRef.current = setTimeout(() => {
      sleepDebounceRef.current = null;
      void protocolRef.current?.setSleepTimer(minutes);
    }, 140);
  }, []);

  const handlePowerSavingChange = useCallback(async (enabled: boolean) => {
    if (!protocolRef.current) return;
    setTelemetry((prev) => (prev ? { ...prev, powerSaving: enabled } : prev));
    await protocolRef.current.setPowerSaving(enabled);
  }, []);

  const handleSidetoneChange = useCallback((enabled: boolean, level: number) => {
    if (!protocolRef.current) return;
    setTelemetry((prev) =>
      prev ? { ...prev, sidetone: { ...prev.sidetone, enabled, level } } : prev
    );
    if (sidetoneDebounceRef.current) clearTimeout(sidetoneDebounceRef.current);
    sidetoneDebounceRef.current = setTimeout(() => {
      sidetoneDebounceRef.current = null;
      void protocolRef.current?.setSidetone(enabled, level);
    }, 120);
  }, []);

  const executeApplyProfile = useCallback(
    async (profile: HeadsetProfile, toastPrefix?: string) => {
      const cur = telemetryRef.current;
      const proto = protocolRef.current;
      if (!cur || !proto) return;

      clearPendingControlTimers();
      setActiveProfileId(profile.id);
      const requiresSw = profileRequiresSoftwareMode(profile);
      const isOff = profile.rgbPreset === 'off' || profile.brightness === 0;
      const prefix = toastPrefix ?? TRANSLATIONS[localeRef.current].profileApplied;

      if (!requiresSw) {
        // Hardware Mode profile (e.g. Gaming, Stealth): persists sleep + brightness in firmware
        // and restores Hardware Mode so the physical mic-mute button works natively!
        setLiveDisplayColor(null);
        setTelemetry((prev) =>
          prev
            ? {
                ...prev,
                operatingMode: 'hardware',
                sleepTimer: {
                  enabled: profile.sleepMinutes > 0,
                  minutes: profile.sleepMinutes,
                },
                rgb: {
                  ...prev.rgb,
                  preset: isOff ? 'off' : profile.rgbPreset,
                  logoColor: profile.logoColor,
                  micColor: profile.micColor,
                  micLedEnabled: true,
                  brightness: profile.brightness,
                  liveModeActive: false,
                },
              }
            : prev
        );

        await proto.setSleepTimer(profile.sleepMinutes);
        await proto.setBrightness(profile.brightness);
        await proto.returnToHardwareMode();
        showToast(`${prefix}: ${profile.name}`);
        return;
      }

      setTelemetry((prev) =>
        prev
          ? {
              ...prev,
              sleepTimer: {
                enabled: profile.sleepMinutes > 0,
                minutes: profile.sleepMinutes,
              },
              rgb: {
                ...prev.rgb,
                preset: isOff ? 'off' : profile.rgbPreset,
                logoColor: profile.logoColor,
                secondaryColor: profile.secondaryColor ?? prev.rgb.secondaryColor,
                customColors: profile.customColors ?? prev.rgb.customColors,
                customTransition: profile.customTransition ?? prev.rgb.customTransition,
                speed: profile.speed ?? prev.rgb.speed,
                micColor: profile.micColor,
                micLedEnabled: isOff ? false : profile.micLedEnabled,
                brightness: isOff ? 0 : profile.brightness,
                liveModeActive: true,
              },
            }
          : prev
      );

      await proto.setSleepTimer(profile.sleepMinutes);
      if (isOff) {
        const ok = await proto.turnOffLeds().catch(() => false);
        if (ok) {
          setTelemetry((prev) =>
            prev
              ? {
                  ...prev,
                  operatingMode: 'software',
                  rgb: {
                    ...prev.rgb,
                    preset: 'off',
                    brightness: 0,
                    micLedEnabled: false,
                    liveModeActive: true,
                  },
                }
              : prev
          );
        }
      } else if (profile.rgbPreset === 'static') {
        await pushRgbFrame(
          profile.logoColor,
          profile.brightness,
          profile.micColor,
          profile.micLedEnabled,
          cur.battery.percent,
          cur.battery.charging
        );
      }
      // Note: 'breathing', 'spectrum', 'dual', 'custom', 'voice', and 'battery' SW profiles are driven by their respective effects.
      showToast(`${prefix}: ${profile.name}`);
    },
    [clearPendingControlTimers, pushRgbFrame, showToast]
  );

  // Auto-apply pinned startup profile once whenever a headset connects or wakes up online
  useEffect(() => {
    const online = Boolean(telemetry?.connected && telemetry.headsetOnline);
    if (!online) {
      autoAppliedForOnlineRef.current = false;
      return;
    }
    if (autoAppliedForOnlineRef.current) return;
    autoAppliedForOnlineRef.current = true;

    const pinned = findProfileById(
      prefsRef.current.autoApplyProfileId,
      prefsRef.current.customProfiles
    );
    if (!pinned) return;

    const tCur = TRANSLATIONS[localeRef.current];
    const displayName =
      pinned.id === 'builtin-gaming'
        ? tCur.profileBuiltInGaming
        : pinned.id === 'builtin-stealth'
          ? tCur.profileBuiltInStealth
          : pinned.id === 'builtin-battery'
            ? tCur.profileBuiltInBattery
            : pinned.id === 'builtin-night'
              ? tCur.profileBuiltInNight
              : pinned.name;

    void executeApplyProfile({ ...pinned, name: displayName }, tCur.autoAppliedToast);
  }, [telemetry?.connected, telemetry?.headsetOnline, executeApplyProfile]);

  const handleToggleAutoApplyProfile = useCallback(
    (profile: HeadsetProfile) => {
      const currentlyPinned = prefsRef.current.autoApplyProfileId === profile.id;
      setPrefs((p) => ({
        ...p,
        autoApplyProfileId: currentlyPinned ? null : profile.id,
      }));
      const tCur = TRANSLATIONS[localeRef.current];
      showToast(
        currentlyPinned
          ? tCur.autoApplyClearedToast
          : `${tCur.autoApplyPinnedToast}: ${profile.name}`
      );
    },
    [showToast]
  );

  const handleApplyProfile = useCallback(
    (profile: HeadsetProfile) => {
      const cur = telemetryRef.current;
      if (!cur || !protocolRef.current) return;

      const requiresSw = profileRequiresSoftwareMode(profile);
      if (
        requiresSw &&
        !prefsRef.current.hideSwModeWarning &&
        cur.operatingMode !== 'software'
      ) {
        setPendingSwProfile(profile);
        return;
      }
      void executeApplyProfile(profile);
    },
    [executeApplyProfile]
  );

  const handleConfirmSwProfile = useCallback(
    (dontShowAgain: boolean) => {
      const target = pendingSwProfile;
      setPendingSwProfile(null);
      if (dontShowAgain) {
        setPrefs((p) => ({ ...p, hideSwModeWarning: true }));
      }
      if (target) {
        void executeApplyProfile(target);
      }
    },
    [executeApplyProfile, pendingSwProfile]
  );

  const handleCancelSwProfile = useCallback(() => {
    setPendingSwProfile(null);
  }, []);

  const handleSaveCurrentProfile = useCallback(
    (name: string) => {
      const cur = telemetryRef.current;
      if (!cur) return;
      const item: HeadsetProfile = {
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        operatingMode: cur.operatingMode === 'software' ? 'software' : 'hardware',
        rgbPreset: cur.rgb.preset,
        logoColor: cur.rgb.logoColor,
        secondaryColor: cur.rgb.secondaryColor,
        customColors: cur.rgb.customColors.map((c) => ({ ...c })),
        customTransition: cur.rgb.customTransition,
        speed: cur.rgb.speed,
        micColor: cur.rgb.micColor,
        micLedEnabled: cur.rgb.micLedEnabled,
        brightness: cur.rgb.brightness,
        sleepMinutes: cur.sleepTimer.enabled ? cur.sleepTimer.minutes : 0,
      };
      setPrefs((p) => ({
        ...p,
        customProfiles: [...p.customProfiles, item].slice(0, MAX_CUSTOM_PROFILES),
      }));
      setActiveProfileId(item.id);
      showToast(`${TRANSLATIONS[localeRef.current].profileSaved}: ${name}`);
    },
    [showToast]
  );

  const handleDeleteProfile = useCallback((id: string) => {
    setPrefs((p) => ({
      ...p,
      autoApplyProfileId: p.autoApplyProfileId === id ? null : p.autoApplyProfileId,
      customProfiles: p.customProfiles.filter((item) => item.id !== id),
    }));
    setActiveProfileId((cur) => (cur === id ? null : cur));
  }, []);

  const handleImportProfiles = useCallback(
    (imported: HeadsetProfile[]) => {
      setPrefs((p) => ({
        ...p,
        customProfiles: [...p.customProfiles, ...imported].slice(0, MAX_CUSTOM_PROFILES),
      }));
      showToast(`${TRANSLATIONS[localeRef.current].profilesImported} (${imported.length})`);
    },
    [showToast]
  );

  const handleImportError = useCallback(() => {
    showToast(TRANSLATIONS[localeRef.current].profilesImportError);
  }, [showToast]);

  const handleResetToDefaults = useCallback(async () => {
    const proto = protocolRef.current;
    if (!proto) return;
    clearPendingControlTimers();
    setResetting(true);
    setActiveProfileId(null);
    setLiveDisplayColor(null);
    try {
      const defaults = await proto.resetToDefaults();
      setTelemetry((prev) =>
        prev
          ? {
              ...prev,
              operatingMode: 'hardware',
              sleepTimer: defaults.sleepTimer,
              powerSaving: defaults.powerSaving,
              sidetone: {
                ...prev.sidetone,
                enabled: defaults.sidetoneEnabled,
                level: defaults.sidetoneLevel,
              },
              rgb: {
                preset: 'static',
                logoColor: { r: 245, g: 224, b: 39 },
                secondaryColor: { r: 168, g: 85, b: 247 },
                customColors: DEFAULT_CUSTOM_SEQUENCE.map((c) => ({ ...c })),
                customTransition: 'fade',
                speed: 1,
                micColor: { r: 34, g: 197, b: 94 },
                micLedEnabled: true,
                brightness: defaults.brightness,
                liveModeActive: false,
              },
            }
          : prev
      );
      showToast(TRANSLATIONS[localeRef.current].resetDefaultsDone);
    } finally {
      setResetting(false);
    }
  }, [clearPendingControlTimers, showToast]);

  const handleScanProperties = useCallback(async () => {
    const proto = protocolRef.current;
    if (!proto) return;
    setScanning(true);
    try {
      const res = await proto.scanProperties();
      setScanResults(res);
    } finally {
      setScanning(false);
    }
  }, []);

  const handleSwitchDemoSeries = useCallback((series: HeadsetSeries) => {
    const nextModel = DEMO_SERIES_MODELS[series];
    setTelemetry((prev) =>
      prev && prev.connectionMode === 'demo'
        ? {
            ...prev,
            model: nextModel,
            productName: nextModel.name,
            productId: nextModel.pid,
          }
        : prev
    );
  }, []);

  const handleChangePollInterval = useCallback((sec: number) => {
    setPrefs((p) => ({ ...p, pollIntervalSec: sec }));
  }, []);

  const handleChangeNotifyThreshold = useCallback((th: number) => {
    setPrefs((p) => ({ ...p, notifyLowThreshold: th }));
  }, []);

  const handleToggleNotifyFull = useCallback(() => {
    setPrefs((p) => ({ ...p, notifyOnFull: !p.notifyOnFull }));
  }, []);

  const handleToggleAutoBatterySaver = useCallback(() => {
    setPrefs((p) => ({ ...p, autoBatterySaver: !p.autoBatterySaver }));
  }, []);

  const handleResetWarnings = useCallback(() => {
    setPrefs((p) => ({ ...p, hideSwModeWarning: false }));
    showToast(TRANSLATIONS[localeRef.current].warningsResetToast);
  }, [showToast]);

  const handleToggleLogPause = useCallback(() => {
    setLogPaused((p) => {
      logPausedRef.current = !p;
      return !p;
    });
  }, []);

  const handleClearLogs = useCallback(() => {
    setLogs([]);
  }, []);

  return (
    <div className="flex min-h-screen flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-[#23232A] bg-[#0B0B0D]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="./icon-192.png"
              alt="NoCUE Audio"
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-xl shadow-[0_0_22px_rgba(245,224,39,0.16)]"
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-base font-bold tracking-tight text-white">
                  {t.appName}
                </span>
                <span className="hidden rounded border border-[#23232A] bg-[#141418] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 sm:inline-block">
                  WebHID
                </span>
              </div>
              <p className="hidden text-[11px] text-zinc-500 sm:block">{t.tagline}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* PWA Install Button when eligible */}
            {installPrompt && (
              <button
                type="button"
                onClick={handleInstallPwa}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5E027]/40 bg-[#F5E027]/12 px-2.5 py-1.5 text-xs font-semibold text-[#F5E027] transition hover:bg-[#F5E027] hover:text-[#0B0B0D]"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t.installApp}</span>
              </button>
            )}

            {/* Language Switcher EN / ES */}
            <button
              type="button"
              onClick={() =>
                setPrefs((p) => ({ ...p, locale: p.locale === 'en' ? 'es' : 'en' }))
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#23232A] bg-[#141418] px-2.5 py-1.5 font-mono text-xs font-semibold text-zinc-300 transition hover:border-zinc-600 hover:text-white"
              title={t.switchLangTitle}
              aria-label={t.switchLangTitle}
            >
              <Languages className="h-3.5 w-3.5 text-[#F5E027]" />
              {locale.toUpperCase()}
            </button>

            <a
              href="https://github.com/jaime-mp/nocue-audio/tree/main/mcp#readme"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#23232A] bg-[#141418] px-2.5 font-mono text-xs font-semibold text-zinc-300 transition hover:border-[#F5E027]/50 hover:text-[#F5E027]"
              title={t.mcpNavTitle}
              aria-label={t.mcpNavTitle}
            >
              <Terminal className="h-3.5 w-3.5 text-[#F5E027]" />
              <span className="hidden sm:inline">{t.mcpNavLabel}</span>
            </a>

            <a
              href="https://github.com/jaime-mp/nocue-audio"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#23232A] bg-[#141418] text-zinc-400 transition hover:border-zinc-600 hover:text-white"
              title={t.githubRepoTitle}
              aria-label={t.githubRepoTitle}
            >
              <Github className="h-4 w-4" />
            </a>

            {telemetry ? (
              <button
                type="button"
                onClick={() => void disconnectActive(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-[#141418] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-red-500/50 hover:text-red-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                {telemetry.connectionMode === 'demo' ? t.exitDemo : t.disconnect}
              </button>
            ) : (
              <button
                type="button"
                disabled={!webHidSupported || connecting}
                onClick={() => void handleConnect(false)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#F5E027] px-3.5 py-1.5 text-xs font-bold text-[#0B0B0D] transition hover:bg-[#FFD200] disabled:opacity-40"
              >
                <PlugZap className="h-3.5 w-3.5" />
                {t.connect}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-4 bottom-4 z-50 rounded-xl border border-[#F5E027]/40 bg-[#141418] px-4 py-2.5 text-xs font-medium text-[#F5E027] shadow-2xl"
        >
          {toastMsg}
        </div>
      )}

      {/* Software Mode Confirmation Modal for Quick Profiles */}
      {pendingSwProfile && (
        <SwModeConfirmModal
          profileName={pendingSwProfile.name}
          locale={locale}
          onConfirm={handleConfirmSwProfile}
          onCancel={handleCancelSwProfile}
        />
      )}

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {!webHidSupported && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div>
              <div className="font-display font-semibold">{t.webhidUnsupportedTitle}</div>
              <p className="mt-1 text-xs leading-relaxed text-amber-200/85">
                {t.webhidUnsupportedDesc}
              </p>
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {!telemetry ? (
          /* ── Landing / Connect State ── */
          <div className="space-y-8">
            <section className="relative overflow-hidden rounded-3xl border border-[#23232A] bg-[#141418] p-7 sm:p-10">
              <div className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-[#F5E027]/10 blur-3xl" />

              <div className="relative z-10 max-w-2xl">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F5E027]/35 bg-[#F5E027]/10 px-3 py-1 font-mono text-[11px] font-semibold text-[#F5E027]">
                  <Shield className="h-3.5 w-3.5" />
                  {t.zeroTelemetry}
                </span>

                <h1 className="mt-4 font-display text-3xl font-bold tracking-tight text-white sm:text-5xl">
                  {t.heroTitle}
                </h1>
                <p className="mt-4 text-sm leading-relaxed text-zinc-400 sm:text-base">
                  {t.heroSubtitle}
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={!webHidSupported || connecting}
                    onClick={() => void handleConnect(false)}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#F5E027] px-5 py-3 text-sm font-bold text-[#0B0B0D] shadow-[0_0_25px_rgba(245,224,39,0.22)] transition hover:bg-[#FFD200] disabled:opacity-40"
                  >
                    <Usb className="h-4 w-4" />
                    {t.heroPrimaryCta}
                  </button>

                  <button
                    type="button"
                    disabled={connecting}
                    onClick={() => void handleStartDemo()}
                    className="inline-flex items-center gap-2 rounded-xl border border-[#32323D] bg-[#0B0B0D] px-5 py-3 text-sm font-semibold text-zinc-100 transition hover:border-[#F5E027]/60 hover:text-[#F5E027] disabled:opacity-40"
                  >
                    <Sparkles className="h-4 w-4 text-[#F5E027]" />
                    {t.heroDemoCta}
                  </button>

                  {webHidSupported && (
                    <button
                      type="button"
                      disabled={connecting}
                      onClick={() => void handleConnect(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-transparent px-3 py-3 text-xs font-medium text-zinc-400 transition hover:text-white"
                      title={t.scanAllCorsairTitle}
                    >
                      <Search className="h-3.5 w-3.5" />
                      {t.connectAllCorsair}
                    </button>
                  )}
                </div>

                <p className="mt-4 text-xs text-zinc-500">{t.icueHint}</p>
              </div>
            </section>

            <CompatibilityTable locale={locale} />

            {/* Local MCP Server Callout */}
            <section className="rounded-3xl border border-[#23232A] bg-[#141418] p-6 sm:p-7">
              <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
                <div className="max-w-2xl">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#23232A] bg-[#0B0B0D] px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-[#F5E027]">
                    <Terminal className="h-3 w-3" />
                    {t.mcpCardBadge}
                  </span>
                  <h2 className="mt-2.5 font-display text-lg font-bold tracking-tight text-white">
                    {t.mcpCardTitle}
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-zinc-400 sm:text-sm">
                    {t.mcpCardDesc}
                  </p>
                </div>

                <a
                  href="https://github.com/jaime-mp/nocue-audio/tree/main/mcp#readme"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-[#32323D] bg-[#0B0B0D] px-4 py-2.5 text-xs font-semibold text-zinc-100 transition hover:border-[#F5E027]/60 hover:text-[#F5E027]"
                >
                  {t.mcpCardCta}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </section>
          </div>
        ) : (
          /* ── Connected Dashboard ── */
          <div className="space-y-6">
            {/* Quick Profiles Bar */}
            <ProfilesBar
              customProfiles={prefs.customProfiles}
              activeProfileId={activeProfileId}
              autoApplyProfileId={prefs.autoApplyProfileId}
              disabled={!telemetry.headsetOnline}
              hideSwModeWarning={prefs.hideSwModeWarning}
              locale={locale}
              onApplyProfile={handleApplyProfile}
              onToggleAutoApplyProfile={handleToggleAutoApplyProfile}
              onSaveCurrentProfile={handleSaveCurrentProfile}
              onDeleteProfile={handleDeleteProfile}
              onImportProfiles={handleImportProfiles}
              onImportError={handleImportError}
              onResetWarnings={handleResetWarnings}
            />

            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left Column: Live Visual Preview */}
              <div className="lg:col-span-5">
                <div className="lg:sticky lg:top-20">
                  <HeadsetVisualizer
                    telemetry={telemetry}
                    liveDisplayColor={liveDisplayColor}
                    locale={locale}
                    onSwitchDemoSeries={handleSwitchDemoSeries}
                  />
                </div>
              </div>

              {/* Right Column: Controls */}
              <div className="space-y-6 lg:col-span-7">
                <BatteryCard
                  telemetry={telemetry}
                  batteryHistory={batteryHistory}
                  locale={locale}
                  pollIntervalSec={prefs.pollIntervalSec}
                  isRefreshing={refreshing}
                  notifyEnabled={prefs.notifyEnabled}
                  notifyLowThreshold={prefs.notifyLowThreshold}
                  notifyOnFull={prefs.notifyOnFull}
                  autoBatterySaver={prefs.autoBatterySaver}
                  onRefresh={handleRefreshBattery}
                  onChangePollInterval={handleChangePollInterval}
                  onRestoreHwMode={handleRestoreHwMode}
                  onToggleNotifications={handleToggleNotifications}
                  onChangeNotifyThreshold={handleChangeNotifyThreshold}
                  onToggleNotifyFull={handleToggleNotifyFull}
                  onToggleAutoBatterySaver={handleToggleAutoBatterySaver}
                />

                <RgbControlCard
                  telemetry={telemetry}
                  locale={locale}
                  onBrightnessChange={handleBrightnessChange}
                  onPresetChange={handlePresetChange}
                  onLogoColorChange={handleLogoColorChange}
                  onSecondaryColorChange={handleSecondaryColorChange}
                  onCustomColorsChange={handleCustomColorsChange}
                  onCustomTransitionChange={handleCustomTransitionChange}
                  onSpeedChange={handleSpeedChange}
                  onMicColorChange={handleMicColorChange}
                  onMicLedToggle={handleMicLedToggle}
                  onTurnOffLeds={handleTurnOffLeds}
                  onRestoreHwMode={handleRestoreHwMode}
                />

                <AudioSettingsCard
                  telemetry={telemetry}
                  locale={locale}
                  isResetting={resetting}
                  onSleepTimerChange={handleSleepTimerChange}
                  onPowerSavingChange={handlePowerSavingChange}
                  onSidetoneChange={handleSidetoneChange}
                  onResetToDefaults={handleResetToDefaults}
                />

                <AudioTestCard locale={locale} />
              </div>
            </div>

            {/* Bottom Advanced Collapsible HID Console */}
            <HidInspector
              logs={logs}
              diagnostics={diagnostics}
              scanResults={scanResults}
              scanning={scanning}
              paused={logPaused}
              locale={locale}
              onScanProperties={handleScanProperties}
              onTogglePause={handleToggleLogPause}
              onClear={handleClearLogs}
            />
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-[#23232A] bg-[#0B0B0D]/80 py-5">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 text-center text-[11px] text-zinc-500 sm:flex-row sm:px-6 sm:text-left">
          <span>{t.footerNotice}</span>
          <span className="font-mono text-zinc-600">{t.zeroTelemetry}</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
