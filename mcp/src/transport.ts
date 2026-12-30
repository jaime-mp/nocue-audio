import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import {
  BRAGI_USAGE,
  BRAGI_USAGE_PAGE,
  CORSAIR_VID,
  EP_RECEIVER,
  findKnownModel,
  parseBragiReply,
  REPLY_FROM_HEADSET,
  REPLY_FROM_RECEIVER,
  type BragiReply,
} from './bragi.js';

const execFileAsync = promisify(execFile);
const WSL_FALLBACK_POWERSHELL = '/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe';

export interface DetectedDeviceInfo {
  vendorId: number;
  productId: number;
  productName: string;
  connectionMode: 'wireless' | 'wired';
  modelName: string;
  backend: 'node-hid' | 'wsl-win32' | 'mock';
  path: string;
}

export interface HidExchange {
  target: number;
  cmd: number;
  report: Uint8Array;
  timeoutMs?: number;
}

export interface HidSession {
  readonly device: DetectedDeviceInfo;
  exchange(req: HidExchange): Promise<BragiReply | null>;
  close(): Promise<void>;
}

export interface HidTransport {
  /**
   * Opens the highest-priority Corsair Bragi HID device (Wired > Active Dongle > Standby Dongle),
   * executes `fn`, and guarantees the USB HID handle is released immediately afterwards.
   */
  withDevice<T>(fn: (session: HidSession) => Promise<T>): Promise<T>;
}

function devicePriority(pid: number): number {
  const model = findKnownModel(pid);
  if (model) return model.priority;
  return 1;
}

function isRunningInWsl(): boolean {
  if (process.platform !== 'linux') return false;
  if (process.env.WSL_DISTRO_NAME || process.env.WSL_INTEROP) return true;
  try {
    const procVersion = readFileSync('/proc/version', 'utf8');
    return /microsoft|wsl/i.test(procVersion);
  } catch {
    return false;
  }
}

async function resolveWslPowerShellPath(): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('which', ['powershell.exe']);
    const resolved = stdout.trim();
    if (resolved) return resolved;
  } catch {
    // Minimal MCP host PATH may exclude Windows System32
  }
  if (existsSync(WSL_FALLBACK_POWERSHELL)) {
    return WSL_FALLBACK_POWERSHELL;
  }
  return null;
}

/**
 * Native cross-platform HID transport powered by `node-hid` (Windows, macOS, Linux).
 */
export class NodeHidTransport implements HidTransport {
  async withDevice<T>(fn: (session: HidSession) => Promise<T>): Promise<T> {
    const mod = await import('node-hid');
    const HID = mod.default ?? mod;
    const devices = HID.devices()
      .filter(
        (d) =>
          d.vendorId === CORSAIR_VID &&
          Boolean(d.path) &&
          d.usagePage === BRAGI_USAGE_PAGE &&
          d.usage === BRAGI_USAGE
      )
      .sort((a, b) => devicePriority(b.productId) - devicePriority(a.productId));

    const chosen = devices[0];
    if (!chosen || !chosen.path) {
      throw new Error(
        'No Corsair Bragi HID headset found (VID 0x1B1C, UsagePage 0xFF42 / Usage 0x0001). Make sure your dongle/cable is plugged in and Corsair iCUE is closed.'
      );
    }

    const model = findKnownModel(chosen.productId);
    const info: DetectedDeviceInfo = {
      vendorId: chosen.vendorId,
      productId: chosen.productId,
      productName: chosen.product || model?.name || 'Corsair Bragi Headset',
      connectionMode: model?.connectionMode ?? 'wireless',
      modelName: model?.name ?? `Corsair Headset (0x${chosen.productId.toString(16).toUpperCase()})`,
      backend: 'node-hid',
      path: chosen.path,
    };

    const handle = new HID.HID(chosen.path);
    // Drain any stale unread reports left in the OS HID queue before starting
    for (let i = 0; i < 8; i++) {
      const stale = handle.readTimeout(10);
      if (!stale || stale.length === 0) break;
    }

    const session: HidSession = {
      device: info,
      async exchange(req: HidExchange): Promise<BragiReply | null> {
        const expectedSource = req.target === EP_RECEIVER ? REPLY_FROM_RECEIVER : REPLY_FROM_HEADSET;
        const timeoutMs = req.timeoutMs ?? 750;
        handle.write(Array.from(req.report));

        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const remaining = Math.max(10, deadline - Date.now());
          const raw = handle.readTimeout(remaining);
          if (!raw || raw.length === 0) break;
          const parsed = parseBragiReply(Uint8Array.from(raw));
          if (parsed && parsed.source === expectedSource && parsed.cmdEcho === req.cmd) {
            return parsed;
          }
        }
        // Drain a late RF reply after timeout so subsequent commands stay aligned
        handle.readTimeout(250);
        return null;
      },
      async close(): Promise<void> {
        handle.close();
      },
    };

    try {
      return await fn(session);
    } finally {
      try {
        await session.close();
      } catch {
        // Best-effort release
      }
    }
  }
}

// Persistent single-session Win32 PowerShell bridge script for WSL2 environments where
// hidraw is not exposed directly to Linux. All packet input is validated strictly as hex.
const WSL_BRIDGE_SCRIPT = `
$ErrorActionPreference = 'Stop'
$cs = @"
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32.SafeHandles;

public class NoCueWslHidBridge {
    [StructLayout(LayoutKind.Sequential)]
    struct SP_DEVICE_INTERFACE_DATA {
        public int cbSize; public Guid InterfaceClassGuid; public int Flags; public IntPtr Reserved;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct HIDD_ATTRIBUTES {
        public int Size; public ushort VendorID; public ushort ProductID; public ushort VersionNumber;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct HIDP_CAPS {
        public ushort Usage; public ushort UsagePage;
        public ushort InputReportByteLength; public ushort OutputReportByteLength; public ushort FeatureReportByteLength;
        [MarshalAs(UnmanagedType.ByValArray, SizeConst = 17)] public ushort[] Reserved;
        public ushort NumberLinkCollectionNodes; public ushort NumberInputButtonCaps; public ushort NumberInputValueCaps;
        public ushort NumberInputDataIndices; public ushort NumberOutputButtonCaps; public ushort NumberOutputValueCaps;
        public ushort NumberOutputDataIndices; public ushort NumberFeatureButtonCaps; public ushort NumberFeatureValueCaps;
        public ushort NumberFeatureDataIndices;
    }

    [DllImport("hid.dll")] static extern void HidD_GetHidGuid(out Guid hidGuid);
    [DllImport("hid.dll")] static extern bool HidD_GetAttributes(SafeFileHandle h, ref HIDD_ATTRIBUTES attrs);
    [DllImport("hid.dll")] static extern bool HidD_GetPreparsedData(SafeFileHandle h, out IntPtr data);
    [DllImport("hid.dll")] static extern bool HidD_FreePreparsedData(IntPtr data);
    [DllImport("hid.dll")] static extern bool HidD_FlushQueue(SafeFileHandle h);
    [DllImport("hid.dll")] static extern int HidP_GetCaps(IntPtr preparsedData, out HIDP_CAPS caps);
    [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr SetupDiGetClassDevs(ref Guid classGuid, string enumerator, IntPtr hwndParent, int flags);
    [DllImport("setupapi.dll", SetLastError = true)]
    static extern bool SetupDiEnumDeviceInterfaces(IntPtr devInfo, IntPtr devInfoData, ref Guid guid, int idx, ref SP_DEVICE_INTERFACE_DATA data);
    [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr devInfo, ref SP_DEVICE_INTERFACE_DATA data, IntPtr detail, int detailSize, out int requiredSize, IntPtr devInfoData);
    [DllImport("setupapi.dll")] static extern bool SetupDiDestroyDeviceInfoList(IntPtr devInfo);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr sec, uint disp, uint flags, IntPtr tmpl);

    static int Priority(ushort pid) {
        if (pid == 0x0A4A) return 1;
        if (pid == 0x0A41 || pid == 0x0A3D || pid == 0x0A45 || pid == 0x0A49 || pid == 0x0A62) return 3;
        return 2;
    }

    public static bool FindBest(out ushort matchedPid, out string matchedPath) {
        matchedPid = 0; matchedPath = null;
        int bestPrio = -1;
        string bestPath = null;
        ushort bestPid = 0;

        Guid hidGuid;
        HidD_GetHidGuid(out hidGuid);
        IntPtr info = SetupDiGetClassDevs(ref hidGuid, null, IntPtr.Zero, 0x12);
        try {
            var iface = new SP_DEVICE_INTERFACE_DATA();
            iface.cbSize = Marshal.SizeOf(iface);
            for (int i = 0; SetupDiEnumDeviceInterfaces(info, IntPtr.Zero, ref hidGuid, i, ref iface); i++) {
                int reqSize = 0;
                SetupDiGetDeviceInterfaceDetail(info, ref iface, IntPtr.Zero, 0, out reqSize, IntPtr.Zero);
                IntPtr buf = Marshal.AllocHGlobal(reqSize);
                try {
                    Marshal.WriteInt32(buf, IntPtr.Size == 8 ? 8 : 6);
                    int ign = 0;
                    if (!SetupDiGetDeviceInterfaceDetail(info, ref iface, buf, reqSize, out ign, IntPtr.Zero)) continue;
                    string path = Marshal.PtrToStringUni(IntPtr.Add(buf, 4));
                    var h = CreateFile(path, 0xC0000000u, 3u, IntPtr.Zero, 3u, 0x40000000u, IntPtr.Zero);
                    if (h.IsInvalid) continue;
                    var attrs = new HIDD_ATTRIBUTES { Size = Marshal.SizeOf(typeof(HIDD_ATTRIBUTES)) };
                    if (HidD_GetAttributes(h, ref attrs) && attrs.VendorID == 0x1B1C) {
                        IntPtr pp;
                        if (HidD_GetPreparsedData(h, out pp)) {
                            try {
                                HIDP_CAPS caps;
                                if (HidP_GetCaps(pp, out caps) == 0x00110000 && caps.UsagePage == 0xFF42 && caps.Usage == 0x0001) {
                                    int prio = Priority(attrs.ProductID);
                                    if (prio > bestPrio) {
                                        bestPrio = prio;
                                        bestPath = path;
                                        bestPid = attrs.ProductID;
                                    }
                                }
                            } finally { HidD_FreePreparsedData(pp); }
                        }
                    }
                    h.Dispose();
                } finally { Marshal.FreeHGlobal(buf); }
            }
        } finally { SetupDiDestroyDeviceInfoList(info); }

        if (bestPath == null) return false;
        matchedPid = bestPid;
        matchedPath = bestPath;
        return true;
    }

    static byte[] HexToBytes(string hex) {
        byte[] arr = new byte[hex.Length / 2];
        for (int i = 0; i < arr.Length; i++) arr[i] = Convert.ToByte(hex.Substring(i * 2, 2), 16);
        return arr;
    }

    public static void RunInteractive() {
        ushort pid; string path;
        if (!FindBest(out pid, out path)) {
            Console.WriteLine("ERR:NO_DEVICE");
            Console.Out.Flush();
            return;
        }

        // Open SEPARATE read and write handles/FileStreams so ReadAsync and Write never share
        // .NET FileStream's internal 64-byte buffer across threads.
        var rh = CreateFile(path, 0x80000000u, 3u, IntPtr.Zero, 3u, 0x40000000u, IntPtr.Zero);
        var wh = CreateFile(path, 0x40000000u, 3u, IntPtr.Zero, 3u, 0u, IntPtr.Zero);
        if (rh.IsInvalid || wh.IsInvalid) {
            if (!rh.IsInvalid) rh.Dispose();
            if (!wh.IsInvalid) wh.Dispose();
            Console.WriteLine("ERR:NO_DEVICE");
            Console.Out.Flush();
            return;
        }
        HidD_FlushQueue(rh);

        using (var readStream = new FileStream(rh, FileAccess.Read, 64, true))
        using (var writeStream = new FileStream(wh, FileAccess.Write, 64, false)) {
            Console.WriteLine(string.Format("DEV:{0:X4}:{1}", pid, path));
            Console.Out.Flush();

            var cts = new CancellationTokenSource();
            TaskCompletionSource<byte[]> waiter = null;
            int expSrc = 0, expCmd = 0;

            var reader = Task.Run(async () => {
                byte[] buf = new byte[64];
                while (!cts.IsCancellationRequested) {
                    try {
                        int n = await readStream.ReadAsync(buf, 0, 64, cts.Token);
                        if (n >= 4 && buf[0] == 0x01) {
                            int s = Thread.VolatileRead(ref expSrc);
                            int c = Thread.VolatileRead(ref expCmd);
                            if (buf[1] == s && buf[2] == c) {
                                var w = Interlocked.Exchange(ref waiter, null);
                                if (w != null) {
                                    byte[] copy = new byte[n];
                                    Array.Copy(buf, copy, n);
                                    w.TrySetResult(copy);
                                }
                            }
                        }
                    } catch { break; }
                }
            });

            Thread.Sleep(50);

            string rawLine;
            while ((rawLine = Console.ReadLine()) != null) {
                string line = rawLine.Trim();
                if (line == "QUIT") break;
                if (line.Length == 0) continue;
                string[] parts = line.Split(':');
                byte[] tx = HexToBytes(parts[0]);
                int timeoutMs = parts.Length > 1 ? int.Parse(parts[1]) : 750;

                var tcs = new TaskCompletionSource<byte[]>(TaskCreationOptions.RunContinuationsAsynchronously);
                Thread.VolatileWrite(ref expSrc, tx[1] == 0x08 ? 0x00 : 0x01);
                Thread.VolatileWrite(ref expCmd, tx[2]);
                Interlocked.Exchange(ref waiter, tcs);

                writeStream.Write(tx, 0, tx.Length);
                writeStream.Flush();
                bool ok = tcs.Task.Wait(timeoutMs);
                Interlocked.Exchange(ref waiter, null);
                if (ok) {
                    Console.WriteLine("RX:" + BitConverter.ToString(tcs.Task.Result).Replace("-", ""));
                } else {
                    Console.WriteLine("RX:TIMEOUT");
                    Thread.Sleep(250);
                }
                Console.Out.Flush();
            }
            cts.Cancel();
        }
    }
}
"@
Add-Type -TypeDefinition $cs -Language CSharp
[NoCueWslHidBridge]::RunInteractive()
`;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/**
 * Automatic WSL2 fallback transport: keeps a short-lived interactive PowerShell Win32 HID session
 * open only for the duration of a single MCP tool call (zero shell injection — packets are strictly hex).
 */
export class WslWin32HidTransport implements HidTransport {
  constructor(private readonly powershellPath?: string) {}

  async withDevice<T>(fn: (session: HidSession) => Promise<T>): Promise<T> {
    const { spawn } = await import('node:child_process');
    const psExe = this.powershellPath || (await resolveWslPowerShellPath());
    if (!psExe) {
      throw new Error(
        'WSL2 Win32 HID bridge requires powershell.exe, which was not found on PATH or at System32.'
      );
    }

    const encCmd = Buffer.from(WSL_BRIDGE_SCRIPT, 'utf16le').toString('base64');
    const child = spawn(psExe, ['-NoProfile', '-NonInteractive', '-EncodedCommand', encCmd], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdoutBuf = '';
    const lineWaiters: ((line: string | null) => void)[] = [];
    const readyLines: string[] = [];

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdoutBuf += chunk;
      let idx: number;
      while ((idx = stdoutBuf.indexOf('\n')) >= 0) {
        const line = stdoutBuf.slice(0, idx).replace(/\r$/, '');
        stdoutBuf = stdoutBuf.slice(idx + 1);
        const w = lineWaiters.shift();
        if (w) w(line);
        else readyLines.push(line);
      }
    });

    let stderrText = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (d: string) => {
      stderrText += d;
    });

    child.on('close', () => {
      while (lineWaiters.length > 0) {
        lineWaiters.shift()?.(null);
      }
    });

    const readLine = (timeoutMs = 8000): Promise<string | null> => {
      if (readyLines.length > 0) {
        return Promise.resolve(readyLines.shift()!);
      }
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          const idx = lineWaiters.indexOf(onLine);
          if (idx >= 0) lineWaiters.splice(idx, 1);
          resolve(null);
        }, timeoutMs);
        const onLine = (line: string | null) => {
          clearTimeout(timer);
          resolve(line);
        };
        lineWaiters.push(onLine);
      });
    };

    try {
      const header = await readLine(10_000);
      if (!header || header.startsWith('ERR:')) {
        throw new Error(
          header === 'ERR:NO_DEVICE'
            ? 'No Corsair Bragi HID headset found on Windows host (VID 0x1B1C, UsagePage 0xFF42 / Usage 0x0001).'
            : `WSL Win32 HID bridge failed to initialize: ${stderrText.trim() || 'timeout'}`
        );
      }
      if (!header.startsWith('DEV:')) {
        throw new Error(`Unexpected bridge header: ${header}`);
      }
      const firstColon = header.indexOf(':');
      const secondColon = header.indexOf(':', firstColon + 1);
      const pid = parseInt(header.slice(firstColon + 1, secondColon), 16);
      const path = header.slice(secondColon + 1);
      const model = findKnownModel(pid);

      const info: DetectedDeviceInfo = {
        vendorId: CORSAIR_VID,
        productId: pid,
        productName: model?.name ?? `Corsair Headset (0x${pid.toString(16).toUpperCase()})`,
        connectionMode: model?.connectionMode ?? 'wireless',
        modelName: model?.name ?? `Corsair Headset (0x${pid.toString(16).toUpperCase()})`,
        backend: 'wsl-win32',
        path,
      };

      const session: HidSession = {
        device: info,
        async exchange(req: HidExchange): Promise<BragiReply | null> {
          const hex = toHex(req.report);
          if (!/^[0-9a-f]{128}$/.test(hex)) {
            throw new Error('Invalid 64-byte HID report hex encoding');
          }
          const timeoutMs = Math.max(100, Math.min(2000, Math.round(req.timeoutMs ?? 500)));
          child.stdin.write(`${hex}:${timeoutMs}\n`);
          const replyLine = await readLine(timeoutMs + 2500);
          if (!replyLine || replyLine === 'RX:TIMEOUT' || !replyLine.startsWith('RX:')) {
            return null;
          }
          const replyHex = replyLine.slice(3);
          return parseBragiReply(fromHex(replyHex));
        },
        async close(): Promise<void> {
          if (!child.killed && child.stdin.writable) {
            child.stdin.write('QUIT\n');
            child.stdin.end();
          }
        },
      };

      return await fn(session);
    } finally {
      try {
        if (child.stdin.writable) {
          child.stdin.write('QUIT\n');
          child.stdin.end();
        }
      } catch {
        // Ignore
      }
      setTimeout(() => {
        if (!child.killed) child.kill();
      }, 400).unref();
    }
  }
}

/**
 * Auto-selecting transport: uses native `node-hid` on Windows/macOS/Linux,
 * and seamlessly falls back to the Windows Win32 HID bridge when running inside WSL2.
 */
export class AutoHidTransport implements HidTransport {
  private readonly nativeTransport = new NodeHidTransport();

  async withDevice<T>(fn: (session: HidSession) => Promise<T>): Promise<T> {
    if (!isRunningInWsl()) {
      return this.nativeTransport.withDevice(fn);
    }
    try {
      return await this.nativeTransport.withDevice(fn);
    } catch {
      const psExe = await resolveWslPowerShellPath();
      if (!psExe) {
        throw new Error(
          'No Corsair HID device found in WSL2 and powershell.exe bridge is unavailable.'
        );
      }
      return new WslWin32HidTransport(psExe).withDevice(fn);
    }
  }
}
