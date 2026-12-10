'use client';

import React, { useEffect, useRef, useState } from 'react';

const STORAGE_KEY = 'vip_stage_timer_state';
const CHANNEL_NAME = 'vip_stage_timer';

interface TimerState {
  totalMs: number;
  remainingMs: number;
  running: boolean;
  endTime: number | null;
  warnSeconds: number;
  endText: string;
}

const DEFAULT_STATE: TimerState = {
  totalMs: 30 * 60 * 1000,
  remainingMs: 30 * 60 * 1000,
  running: false,
  endTime: null,
  warnSeconds: 60,
  endText: "TIME'S DONE",
};

function loadTimerState(): TimerState {
  if (typeof window === 'undefined') return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULT_STATE, ...JSON.parse(raw) } : DEFAULT_STATE;
  } catch {
    return DEFAULT_STATE;
  }
}

function getRemainingMs(state: TimerState): number {
  if (state.running && state.endTime) {
    return Math.max(0, state.endTime - Date.now());
  }
  return Math.max(0, state.remainingMs);
}

function formatTime(ms: number): string {
  const totalSec = Math.ceil(ms / 1000);
  const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export default function StageTimerPage() {
  const [mounted, setMounted] = useState(false);
  const [isDisplay, setIsDisplay] = useState(false);

  // Controller State
  const [state, setState] = useState<TimerState>(DEFAULT_STATE);
  const [remainingMs, setRemainingMs] = useState<number>(DEFAULT_STATE.remainingMs);
  const [minInput, setMinInput] = useState<string>('30');
  const channelRef = useRef<BroadcastChannel | null>(null);

  // Display Refs & UI State
  const displayStateRef = useRef<TimerState>(DEFAULT_STATE);
  const barRef = useRef<SVGRectElement | null>(null);
  const barGlowRef = useRef<SVGRectElement | null>(null);
  const [displayUi, setDisplayUi] = useState({
    text: '30:00',
    pill: 'TIME REMAINING',
    isWarning: false,
    isDone: false,
  });

  // Detect ?mode=display on client mount (hydration & Vercel build safe)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setIsDisplay(params.get('mode') === 'display');
    setMounted(true);
  }, []);

  const commitState = (next: TimerState) => {
    setState(next);
    setRemainingMs(getRemainingMs(next));
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {}
    channelRef.current?.postMessage(next);
  };

  // CONTROLLER SYNC & TICK
  useEffect(() => {
    if (!mounted || isDisplay) return;

    const initial = loadTimerState();
    setState(initial);
    setRemainingMs(getRemainingMs(initial));
    setMinInput(String(Math.round(initial.totalMs / 60000)));

    const channel = new BroadcastChannel(CHANNEL_NAME);
    channelRef.current = channel;
    channel.postMessage(initial);

    channel.onmessage = (e: MessageEvent<TimerState>) => {
      if (e.data) {
        setState(e.data);
        setRemainingMs(getRemainingMs(e.data));
      }
    };

    const tickId = window.setInterval(() => {
      setState((prev) => {
        const rem = getRemainingMs(prev);
        setRemainingMs(rem);

        if (prev.running && rem === 0) {
          const stopped: TimerState = {
            ...prev,
            running: false,
            remainingMs: 0,
            endTime: null,
          };
          try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stopped));
          } catch {}
          channel.postMessage(stopped);
          return stopped;
        }
        return prev;
      });
    }, 200);

    return () => {
      window.clearInterval(tickId);
      channel.close();
      channelRef.current = null;
    };
  }, [mounted, isDisplay]);

  // DISPLAY SYNC & 60FPS SVG BORDER LOOP
  useEffect(() => {
    if (!mounted || !isDisplay) return;

    displayStateRef.current = loadTimerState();

    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (e: MessageEvent<TimerState>) => {
      if (e.data) displayStateRef.current = e.data;
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        displayStateRef.current = loadTimerState();
      }
    };
    window.addEventListener('storage', onStorage);

    const bar = barRef.current;
    const barGlow = barGlowRef.current;
    const pathLen = bar ? bar.getTotalLength() : 0;

    if (bar && barGlow) {
      bar.style.strokeDasharray = String(pathLen);
      barGlow.style.strokeDasharray = String(pathLen);
    }

    let rafId = 0;
    let lastKey = '';

    const loop = () => {
      const s = displayStateRef.current;
      const rem = getRemainingMs(s);
      const secLeft = Math.ceil(rem / 1000);
      const isDone = secLeft === 0;
      const isWarning = secLeft <= s.warnSeconds;

      if (bar && barGlow && pathLen > 0) {
        const pct = s.totalMs > 0 ? rem / s.totalMs : 0;
        const offset = String(pathLen * (1 - pct));
        bar.style.strokeDashoffset = offset;
        barGlow.style.strokeDashoffset = offset;
      }

      const fallbackEnd = s.endText.trim() || "TIME'S DONE";
      const text = isDone ? fallbackEnd : formatTime(rem);
      const pill = isDone
        ? 'SESSION ENDED'
        : isWarning
        ? 'FINAL MOMENTS'
        : 'TIME REMAINING';

      const key = `${text}|${pill}|${isWarning}|${isDone}`;
      if (key !== lastKey) {
        lastKey = key;
        setDisplayUi({ text, pill, isWarning, isDone });
      }

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('storage', onStorage);
      channel.close();
    };
  }, [mounted, isDisplay]);

  const handleToggle = () => {
    const rem = getRemainingMs(state);
    if (state.running) {
      commitState({ ...state, running: false, remainingMs: rem, endTime: null });
    } else {
      if (rem <= 0) return;
      commitState({ ...state, running: true, endTime: Date.now() + rem });
    }
  };

  const handleReset = () => {
    commitState({
      ...state,
      running: false,
      remainingMs: state.totalMs,
      endTime: null,
    });
  };

  const handleSetMinutes = (val: number) => {
    const mins = Math.max(0, Number(val) || 0);
    setMinInput(String(mins));
    const ms = mins * 60 * 1000;
    commitState({
      ...state,
      running: false,
      endTime: null,
      totalMs: ms,
      remainingMs: ms,
    });
  };

  const openNewDisplay = () => {
    const url = `${window.location.pathname}?mode=display`;
    window.open(url, 'stage_timer_display', 'noopener');
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  if (!mounted) {
    return <div style={{ width: '100vw', height: '100vh', background: '#000' }} />;
  }

  // ===================== 1. STAGE DISPLAY VIEW =====================
  if (isDisplay) {
    return (
      <>
        <style>{`
          .vip-display-root {
            width: 100vw; height: 100vh; background: #000;
            display: flex; align-items: center; justify-content: center;
            overflow: hidden; user-select: none; cursor: pointer;
            font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
          }
          .vip-stage-box {
            position: relative;
            width: min(92vw, 1080px);
            aspect-ratio: 2.5 / 1;
            display: flex; flex-direction: column;
            align-items: center; justify-content: center;
            border-radius: 36px;
            background: radial-gradient(circle at center, rgba(16,24,38,0.92) 0%, rgba(6,9,14,0.98) 100%);
            box-shadow: 0 25px 70px rgba(0,0,0,0.85), inset 0 0 40px rgba(0,217,245,0.08);
            transition: box-shadow 0.4s ease;
          }
          .vip-stage-box.warn {
            box-shadow: 0 25px 70px rgba(0,0,0,0.9), inset 0 0 60px rgba(255,30,60,0.2);
          }
          .vip-corner {
            position: absolute; width: 30px; height: 30px;
            border-style: solid; border-color: rgba(0,245,160,0.75);
            transition: border-color 0.3s ease;
          }
          .vip-stage-box.warn .vip-corner { border-color: #ff2e4c; }
          .vip-tl { top: -10px; left: -10px; border-width: 4px 0 0 4px; border-radius: 10px 0 0 0; }
          .vip-tr { top: -10px; right: -10px; border-width: 4px 4px 0 0; border-radius: 0 10px 0 0; }
          .vip-bl { bottom: -10px; left: -10px; border-width: 0 0 4px 4px; border-radius: 0 0 0 10px; }
          .vip-br { bottom: -10px; right: -10px; border-width: 0 4px 4px 0; border-radius: 0 0 10px 0; }
          .vip-pill {
            z-index: 2; margin-bottom: 12px; padding: 6px 22px; border-radius: 999px;
            font-size: clamp(12px, 1.5vw, 20px); font-weight: 700; letter-spacing: 5px;
            text-transform: uppercase; color: #00f5a0;
            background: rgba(0,245,160,0.1); border: 1px solid rgba(0,245,160,0.3);
            transition: all 0.3s ease;
          }
          .vip-stage-box.warn .vip-pill {
            color: #ff4d67; background: rgba(255,46,76,0.14); border-color: rgba(255,46,76,0.45);
          }
          .vip-time-text {
            z-index: 2; font-weight: 900; line-height: 1; color: #ffffff;
            font-size: clamp(72px, 15.5vw, 210px); letter-spacing: 8px;
            font-variant-numeric: tabular-nums; text-align: center; padding: 0 28px;
            text-shadow: 0 0 30px rgba(0,217,245,0.35);
            transition: color 0.3s ease, text-shadow 0.3s ease;
          }
          .vip-time-text.done { font-size: clamp(46px, 8.5vw, 118px); letter-spacing: 5px; }
          .vip-stage-box.warn .vip-time-text {
            color: #ff2e4c;
            text-shadow: 0 0 40px rgba(255,46,76,0.75);
            animation: vipPulse 1s ease-in-out infinite;
          }
          @keyframes vipPulse {
            0%, 100% { opacity: 1; transform: scale(1); }
            50% { opacity: 0.72; transform: scale(0.985); }
          }
        `}</style>

        <main className="vip-display-root" onDoubleClick={toggleFullscreen}>
          <div className={`vip-stage-box ${displayUi.isWarning ? 'warn' : ''}`}>
            <span className="vip-corner vip-tl" />
            <span className="vip-corner vip-tr" />
            <span className="vip-corner vip-bl" />
            <span className="vip-corner vip-br" />

            <svg
              viewBox="0 0 960 384"
              preserveAspectRatio="none"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}
            >
              <defs>
                <linearGradient id="vipGradNormal" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#00d9f5" />
                  <stop offset="100%" stopColor="#00f5a0" />
                </linearGradient>
                <linearGradient id="vipGradWarn" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#ff6b00" />
                  <stop offset="100%" stopColor="#ff1744" />
                </linearGradient>
              </defs>

              <rect
                x="14" y="14" width="932" height="356" rx="34" ry="34"
                fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="14"
              />
              <rect
                ref={barGlowRef}
                x="14" y="14" width="932" height="356" rx="34" ry="34"
                fill="none"
                stroke={displayUi.isWarning ? 'url(#vipGradWarn)' : 'url(#vipGradNormal)'}
                strokeWidth="22" strokeLinecap="round" opacity="0.35"
                style={{ filter: 'blur(10px)' }}
              />
              <rect
                ref={barRef}
                x="14" y="14" width="932" height="356" rx="34" ry="34"
                fill="none"
                stroke={displayUi.isWarning ? 'url(#vipGradWarn)' : 'url(#vipGradNormal)'}
                strokeWidth="12" strokeLinecap="round"
              />
            </svg>

            <div className="vip-pill">{displayUi.pill}</div>
            <div className={`vip-time-text ${displayUi.isDone ? 'done' : ''}`}>
              {displayUi.text}
            </div>
          </div>
        </main>
      </>
    );
  }

  // ===================== 2. CONTROLLER VIEW =====================
  const secLeft = Math.ceil(remainingMs / 1000);
  const isWarning = secLeft <= state.warnSeconds;

  return (
    <>
      <style>{`
        .vip-ctrl-root {
          min-height: 100vh; background: #0d0f12; color: #fff;
          display: flex; align-items: center; justify-content: center;
          padding: 16px; font-family: system-ui, -apple-system, sans-serif;
        }
        .vip-card {
          width: 100%; max-width: 395px; background: #161920;
          border: 1px solid #262b36; border-radius: 16px; padding: 24px;
          text-align: center; box-shadow: 0 14px 40px rgba(0,0,0,0.6);
        }
        .vip-brand { font-size: 11px; font-weight: 700; letter-spacing: 2px; color: #64748b; }
        .vip-preview {
          font-size: 58px; font-weight: 800; margin: 12px 0 18px;
          letter-spacing: 2px; font-variant-numeric: tabular-nums;
          color: #00f5a0; transition: color 0.2s;
        }
        .vip-preview.warn { color: #ff2e4c; }
        .vip-row { display: flex; gap: 8px; margin-bottom: 10px; align-items: center; }
        .vip-btn {
          flex: 1; padding: 11px; font-size: 14px; font-weight: 700;
          border: none; border-radius: 8px; cursor: pointer;
          background: #262b36; color: #fff; transition: 0.15s;
        }
        .vip-btn:hover { background: #323947; }
        .vip-btn.primary { background: #00d9f5; color: #000; }
        .vip-btn.danger { background: #e53935; color: #fff; }
        .vip-btn.open {
          width: 100%; margin-top: 10px; padding: 12px;
          background: #1e293b; border: 1px solid #334155; color: #38bdf8;
        }
        .vip-btn.open:hover { background: #263449; }
        .vip-input {
          padding: 8px 10px; border-radius: 6px; border: 1px solid #2e3440;
          background: #0d0f12; color: #fff; font-size: 14px; outline: none;
        }
        .vip-label { font-size: 12px; color: #9aa4b2; white-space: nowrap; }
        .vip-hint { font-size: 11px; color: #64748b; margin-top: 12px; }
      `}</style>

      <main className="vip-ctrl-root">
        <div className="vip-card">
          <div className="vip-brand">VISION IN PIXELS • STAGE TIMER</div>

          <div className={`vip-preview ${isWarning ? 'warn' : ''}`}>
            {secLeft === 0 ? state.endText.trim() || "TIME'S DONE" : formatTime(remainingMs)}
          </div>

          <div className="vip-row">
            <button className="vip-btn primary" onClick={handleToggle}>
              {state.running ? 'Pause' : 'Start'}
            </button>
            <button className="vip-btn danger" onClick={handleReset}>
              Reset
            </button>
          </div>

          <div className="vip-row">
            {[5, 10, 15, 30].map((m) => (
              <button key={m} className="vip-btn" onClick={() => handleSetMinutes(m)}>
                {m}m
              </button>
            ))}
          </div>

          <div className="vip-row">
            <span className="vip-label">Minutes:</span>
            <input
              type="number"
              min={0}
              max={180}
              value={minInput}
              onChange={(e) => setMinInput(e.target.value)}
              className="vip-input"
              style={{ width: 76, textAlign: 'center' }}
            />
            <button className="vip-btn" onClick={() => handleSetMinutes(Number(minInput))}>
              Set Time
            </button>
          </div>

          <div className="vip-row" style={{ justifyContent: 'space-between' }}>
            <span className="vip-label">Red Warning (sec):</span>
            <input
              type="number"
              min={0}
              max={600}
              value={state.warnSeconds}
              onChange={(e) =>
                commitState({
                  ...state,
                  warnSeconds: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="vip-input"
              style={{ width: 80, textAlign: 'center' }}
            />
          </div>

          <div className="vip-row">
            <span className="vip-label">End Text:</span>
            <input
              type="text"
              value={state.endText}
              onChange={(e) => commitState({ ...state, endText: e.target.value })}
              className="vip-input"
              style={{ flex: 1 }}
            />
          </div>

          <button className="vip-btn open" onClick={openNewDisplay}>
            Open Stage Display (New Tab) ↗
          </button>

          <div className="vip-hint">
            Tip: Naye tab ko TV screen par drag karo aur double-click karo Fullscreen ke liye.
          </div>
        </div>
      </main>
    </>
  );
}