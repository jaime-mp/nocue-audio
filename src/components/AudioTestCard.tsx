import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { TRANSLATIONS, type Locale } from '../i18n/translations';
import { CircleDot, Mic, MicOff, Play, Square, Volume2 } from 'lucide-react';

interface AudioTestCardProps {
  locale: Locale;
}

const VU_UPDATE_INTERVAL_MS = 45;
const CLIP_DURATION_SEC = 3;

export const AudioTestCard = memo(function AudioTestCard({ locale }: AudioTestCardProps) {
  const t = TRANSLATIONS[locale];
  const [micActive, setMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [playingSide, setPlayingSide] = useState<'L' | 'R' | 'C' | null>(null);

  const [recordPhase, setRecordPhase] = useState<'idle' | 'recording' | 'playing'>('idle');
  const [recordSecLeft, setRecordSecLeft] = useState(CLIP_DURATION_SEC);

  const streamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const micSessionRef = useRef(0);
  const lastLevelRef = useRef(0);

  const toneCtxRef = useRef<AudioContext | null>(null);
  const activeOscRef = useRef<OscillatorNode | null>(null);

  const recSessionRef = useRef(0);
  const recStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const playbackAudioRef = useRef<HTMLAudioElement | null>(null);
  const playbackUrlRef = useRef<string | null>(null);

  const stopMic = useCallback(() => {
    micSessionRef.current++;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (micCtxRef.current) {
      void micCtxRef.current.close().catch(() => undefined);
      micCtxRef.current = null;
    }
    lastLevelRef.current = 0;
    setMicActive(false);
    setMicLevel(0);
  }, []);

  const stopRecordTest = useCallback(() => {
    recSessionRef.current++;
    if (recTimeoutRef.current) {
      clearTimeout(recTimeoutRef.current);
      recTimeoutRef.current = null;
    }
    if (recIntervalRef.current) {
      clearInterval(recIntervalRef.current);
      recIntervalRef.current = null;
    }
    if (recorderRef.current) {
      try {
        recorderRef.current.ondataavailable = null;
        recorderRef.current.onstop = null;
        if (recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
      } catch {
        // Ignore stop errors
      }
      recorderRef.current = null;
    }
    if (recStreamRef.current) {
      recStreamRef.current.getTracks().forEach((tr) => tr.stop());
      recStreamRef.current = null;
    }
    if (playbackAudioRef.current) {
      playbackAudioRef.current.pause();
      playbackAudioRef.current.onended = null;
      playbackAudioRef.current.onerror = null;
      playbackAudioRef.current = null;
    }
    if (playbackUrlRef.current) {
      URL.revokeObjectURL(playbackUrlRef.current);
      playbackUrlRef.current = null;
    }
    setRecordPhase('idle');
    setRecordSecLeft(CLIP_DURATION_SEC);
  }, []);

  useEffect(() => {
    return () => {
      stopMic();
      stopRecordTest();
      if (activeOscRef.current) {
        try {
          activeOscRef.current.onended = null;
          activeOscRef.current.stop();
        } catch {
          // Ignore already stopped oscillator
        }
        activeOscRef.current = null;
      }
      if (toneCtxRef.current) {
        void toneCtxRef.current.close().catch(() => undefined);
        toneCtxRef.current = null;
      }
    };
  }, [stopMic, stopRecordTest]);

  const playTestTone = async (pan: -1 | 0 | 1, side: 'L' | 'R' | 'C') => {
    try {
      let ctx = toneCtxRef.current;
      if (!ctx || ctx.state === 'closed') {
        ctx = new AudioContext();
        toneCtxRef.current = ctx;
      }
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      if (activeOscRef.current) {
        try {
          activeOscRef.current.onended = null;
          activeOscRef.current.stop();
          activeOscRef.current.disconnect();
        } catch {
          // Ignore already stopped oscillator
        }
        activeOscRef.current = null;
      }

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const panner = ctx.createStereoPanner();

      osc.type = 'sine';
      const now = ctx.currentTime;
      const baseFreq = side === 'L' ? 440 : side === 'R' ? 587.33 : 523.25;
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.12, now + 0.16);

      panner.pan.setValueAtTime(pan, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

      osc.connect(gain);
      gain.connect(panner);
      panner.connect(ctx.destination);

      activeOscRef.current = osc;
      setPlayingSide(side);
      osc.start(now);
      osc.stop(now + 0.36);
      osc.onended = () => {
        if (activeOscRef.current === osc) {
          activeOscRef.current = null;
          setPlayingSide((cur) => (cur === side ? null : cur));
        }
        osc.disconnect();
        gain.disconnect();
        panner.disconnect();
      };
    } catch {
      setPlayingSide(null);
    }
  };

  const toggleMic = async () => {
    if (micActive) {
      stopMic();
      return;
    }
    setMicError(null);
    const sessionId = ++micSessionRef.current;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (micSessionRef.current !== sessionId) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }

      const ctx = new AudioContext();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (micSessionRef.current !== sessionId) {
        stream.getTracks().forEach((tr) => tr.stop());
        void ctx.close().catch(() => undefined);
        return;
      }

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.7;
      source.connect(analyser);

      streamRef.current = stream;
      micCtxRef.current = ctx;
      setMicActive(true);

      const data = new Uint8Array(analyser.frequencyBinCount);
      let lastUpdateTs = 0;

      const tick = (now: number) => {
        if (micSessionRef.current !== sessionId) return;
        if (now - lastUpdateTs >= VU_UPDATE_INTERVAL_MS) {
          lastUpdateTs = now;
          analyser.getByteTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i++) {
            const v = (data[i] - 128) / 128;
            sumSq += v * v;
          }
          const rms = Math.sqrt(sumSq / data.length);
          const pct = Math.min(100, Math.round(rms * 280));
          if (pct !== lastLevelRef.current) {
            lastLevelRef.current = pct;
            setMicLevel(pct);
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      if (micSessionRef.current === sessionId) {
        setMicError(t.micPermissionErr);
        stopMic();
      }
    }
  };

  const toggleRecordPlayback = async () => {
    if (recordPhase !== 'idle') {
      stopRecordTest();
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setMicError(t.micRecordUnsupported);
      return;
    }
    setMicError(null);
    const sessionId = ++recSessionRef.current;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (recSessionRef.current !== sessionId) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }

      recStreamRef.current = stream;
      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        if (recStreamRef.current === stream) recStreamRef.current = null;
        if (recSessionRef.current !== sessionId || chunks.length === 0) {
          stopRecordTest();
          return;
        }

        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        const url = URL.createObjectURL(blob);
        playbackUrlRef.current = url;
        const audio = new Audio(url);
        playbackAudioRef.current = audio;
        setRecordPhase('playing');

        audio.onended = () => {
          if (recSessionRef.current === sessionId) stopRecordTest();
        };
        audio.onerror = () => {
          if (recSessionRef.current === sessionId) stopRecordTest();
        };
        void audio.play().catch(() => {
          if (recSessionRef.current === sessionId) stopRecordTest();
        });
      };

      setRecordPhase('recording');
      setRecordSecLeft(CLIP_DURATION_SEC);
      recorder.start();

      let secs = CLIP_DURATION_SEC;
      recIntervalRef.current = setInterval(() => {
        secs = Math.max(1, secs - 1);
        setRecordSecLeft(secs);
      }, 1000);

      recTimeoutRef.current = setTimeout(() => {
        if (recIntervalRef.current) {
          clearInterval(recIntervalRef.current);
          recIntervalRef.current = null;
        }
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      }, CLIP_DURATION_SEC * 1000);
    } catch {
      if (recSessionRef.current === sessionId) {
        setMicError(t.micPermissionErr);
        stopRecordTest();
      }
    }
  };

  return (
    <div className="rounded-2xl border border-[#23232A] bg-[#141418] p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#23232A] bg-[#0B0B0D] text-[#F5E027]">
            <Volume2 className="h-4 w-4" />
          </div>
          <div>
            <h4 className="font-display text-sm font-semibold text-white">
              {t.audioTestTitle}
            </h4>
            <p className="mt-0.5 text-xs text-zinc-400">{t.audioTestDesc}</p>
          </div>
        </div>
      </div>

      {/* Stereo L / Both / R Test + Mic Meter + 3s Record & Playback */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {(
          [
            { side: 'L', pan: -1, label: t.testLeft },
            { side: 'C', pan: 0, label: t.testStereo },
            { side: 'R', pan: 1, label: t.testRight },
          ] as const
        ).map((btn) => (
          <button
            key={btn.side}
            type="button"
            onClick={() => void playTestTone(btn.pan, btn.side)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              playingSide === btn.side
                ? 'border-[#F5E027] bg-[#F5E027] text-[#0B0B0D]'
                : 'border-[#23232A] bg-[#0B0B0D] text-zinc-200 hover:border-[#F5E027]/50 hover:text-[#F5E027]'
            }`}
          >
            {btn.label}
          </button>
        ))}

        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          <button
            type="button"
            onClick={() => void toggleRecordPlayback()}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              recordPhase === 'recording'
                ? 'border-red-500/60 bg-red-500/15 text-red-200'
                : recordPhase === 'playing'
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                  : 'border-[#23232A] bg-[#0B0B0D] text-zinc-200 hover:border-[#F5E027]/50 hover:text-[#F5E027]'
            }`}
          >
            {recordPhase === 'recording' ? (
              <>
                <Square className="h-3 w-3 fill-current" />
                {t.micRecording} ({recordSecLeft}s)
              </>
            ) : recordPhase === 'playing' ? (
              <>
                <Play className="h-3.5 w-3.5 fill-current" />
                {t.micPlaying}
              </>
            ) : (
              <>
                <CircleDot className="h-3.5 w-3.5 text-red-400" />
                {t.micRecordStart}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void toggleMic()}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              micActive
                ? 'border-red-500/50 bg-red-500/15 text-red-200 hover:bg-red-500/25'
                : 'border-[#23232A] bg-[#0B0B0D] text-zinc-200 hover:border-[#F5E027]/50 hover:text-[#F5E027]'
            }`}
          >
            {micActive ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            {micActive ? t.micTestStop : t.micTestStart}
          </button>
        </div>
      </div>

      {/* Live Mic VU Meter */}
      {micActive && (
        <div className="mt-3 rounded-xl border border-[#23232A] bg-[#0B0B0D] p-3">
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <span className="text-zinc-400">{t.micLevel}</span>
            <span className="font-mono font-semibold text-[#F5E027]">{micLevel}%</span>
          </div>
          <div
            role="meter"
            aria-label={t.micLevel}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={micLevel}
            className="grid grid-cols-20 gap-1"
          >
            {Array.from({ length: 20 }).map((_, idx) => {
              const threshold = (idx + 1) * 5;
              const lit = micLevel >= threshold;
              const barCls =
                idx >= 16
                  ? 'bg-red-500'
                  : idx >= 12
                    ? 'bg-[#F5E027]'
                    : 'bg-emerald-400';
              return (
                <div
                  key={idx}
                  className={`h-2.5 rounded-sm transition-colors duration-75 ${
                    lit ? barCls : 'bg-[#1D1D25]'
                  }`}
                />
              );
            })}
          </div>
        </div>
      )}

      {micError && <p className="mt-2 text-xs text-red-300">{micError}</p>}
    </div>
  );
});
