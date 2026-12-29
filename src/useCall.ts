import { useCallback, useEffect, useRef, useState } from 'react';
import type Vapi from '@vapi-ai/web';
import { assistant, EMPTY_LEAD, FIRST_MESSAGE, type Lead } from './agent';

export type CallState = 'idle' | 'connecting' | 'live' | 'ended';
export interface Line { role: 'agent' | 'caller'; text: string; final: boolean }
export interface SavedLead { id: string; at: string; mode: 'call' | 'replay'; lead: Lead; transcript: Line[] }

const KEY = import.meta.env.VITE_VAPI_PUBLIC_KEY as string | undefined;
const STORE = 'sunline.leads.v1';
export const hasKey = Boolean(KEY);

function load(): SavedLead[] {
  try { return JSON.parse(localStorage.getItem(STORE) || '[]'); } catch { return []; }
}

// A fixed conversation used when no call can be made. It never touches Vapi.
const REPLAY: Array<{ wait: number; line?: Line; lead?: Partial<Lead> }> = [
  { wait: 300, line: { role: 'agent', text: FIRST_MESSAGE, final: true } },
  { wait: 1900, line: { role: 'caller', text: 'Yes, I am.', final: true } },
  { wait: 1400, line: { role: 'agent', text: 'Great. Is it okay if I ask a few quick questions to see whether a home assessment makes sense?', final: true } },
  { wait: 1700, line: { role: 'caller', text: 'Sure, go ahead.', final: true } },
  { wait: 1300, line: { role: 'agent', text: 'Do you own your home, or do you rent it?', final: true } },
  { wait: 1500, line: { role: 'caller', text: 'I own it. It is a single-family house in New Jersey.', final: true } },
  { wait: 500, lead: { owns_home: true, home_type: 'Single-family house', state: 'New Jersey' } },
  { wait: 1300, line: { role: 'agent', text: 'Thanks. Roughly what is your average monthly electric bill?', final: true } },
  { wait: 1600, line: { role: 'caller', text: 'About one eighty.', final: true } },
  { wait: 500, lead: { monthly_bill: 180 } },
  { wait: 1200, line: { role: 'agent', text: 'Got it. Roughly how old is the roof?', final: true } },
  { wait: 1500, line: { role: 'caller', text: 'It was replaced about five years ago.', final: true } },
  { wait: 500, lead: { roof: 'Replaced about 5 years ago' } },
  { wait: 1200, line: { role: 'agent', text: 'And when are you hoping to go solar?', final: true } },
  { wait: 1500, line: { role: 'caller', text: 'In the next few months.', final: true } },
  { wait: 500, lead: { timeline: 'Next few months', status: 'qualified', reason: 'Owns a single-family house in the service area, bill over $100' } },
  { wait: 1400, line: { role: 'agent', text: 'You are a good fit for a free home assessment. Would you like a solar advisor to call you?', final: true } },
  { wait: 1500, line: { role: 'caller', text: 'Yes please. Dana Whitfield, two zero one, five five five, zero one four two. Tuesday morning.', final: true } },
  { wait: 600, lead: { name: 'Dana Whitfield', phone: '201 555 0142', callback_window: 'Tuesday morning' } },
  { wait: 1500, line: { role: 'agent', text: 'Thank you, Dana. An advisor will call two zero one, five five five, zero one four two on Tuesday morning. Goodbye.', final: true } },
];

export function useCall() {
  const [state, setState] = useState<CallState>('idle');
  const [mode, setMode] = useState<'call' | 'replay'>('call');
  const [lines, setLines] = useState<Line[]>([]);
  const [lead, setLead] = useState<Lead>(EMPTY_LEAD);
  const [level, setLevel] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedLead[]>(load);

  const vapi = useRef<Vapi | null>(null);
  const timers = useRef<number[]>([]);
  const snap = useRef({ lines, lead, mode });
  snap.current = { lines, lead, mode };

  const pushLine = useCallback((l: Line) => {
    setLines((prev) => {
      const last = prev[prev.length - 1];
      if (last && !last.final && last.role === l.role) return [...prev.slice(0, -1), l];
      return [...prev, l];
    });
  }, []);

  const finish = useCallback(() => {
    setState('ended'); setLevel(0); setSpeaking(false);
    const { lines, lead, mode } = snap.current;
    if (!lines.length) return;
    const entry: SavedLead = { id: String(Date.now()), at: new Date().toISOString(), mode, lead, transcript: lines.filter((l) => l.final) };
    setSaved((prev) => {
      const next = [entry, ...prev].slice(0, 25);
      try { localStorage.setItem(STORE, JSON.stringify(next)); } catch { /* storage unavailable */ }
      return next;
    });
  }, []);

  const reset = () => { setLines([]); setLead(EMPTY_LEAD); setError(null); setMuted(false); };

  const start = useCallback(async () => {
    if (!KEY) return;
    reset(); setMode('call'); setState('connecting');
    try {
      if (!vapi.current) {
        const { default: VapiClient } = await import('@vapi-ai/web');
        const v = new VapiClient(KEY);
        v.on('call-start', () => setState('live'));
        v.on('call-end', finish);
        v.on('speech-start', () => setSpeaking(true));
        v.on('speech-end', () => setSpeaking(false));
        v.on('volume-level', (n: number) => setLevel(n));
        v.on('error', (e: unknown) => {
          const m = (e as { error?: { message?: string }; message?: string }) || {};
          setError(m.error?.message || m.message || 'The call could not be started.');
          setState('idle');
        });
        v.on('message', (m: any) => {
          if (m.type === 'transcript' && m.transcript) {
            pushLine({ role: m.role === 'assistant' ? 'agent' : 'caller', text: m.transcript, final: m.transcriptType === 'final' });
          }
          if (m.type === 'tool-calls') {
            for (const c of m.toolCallList || []) {
              if (c.function?.name !== 'update_lead') continue;
              try {
                const a = typeof c.function.arguments === 'string' ? JSON.parse(c.function.arguments || '{}') : c.function.arguments;
                setLead((prev) => ({ ...prev, ...a }));
              } catch { /* ignore malformed arguments */ }
            }
          }
        });
        vapi.current = v;
      }
      await vapi.current.start(assistant as any);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The call could not be started.');
      setState('idle');
    }
  }, [finish, pushLine]);

  const replay = useCallback(() => {
    reset(); setMode('replay'); setState('live');
    let t = 0;
    REPLAY.forEach((step) => {
      t += step.wait;
      timers.current.push(window.setTimeout(() => {
        if (step.line) { pushLine(step.line); setSpeaking(step.line.role === 'agent'); }
        if (step.lead) setLead((prev) => ({ ...prev, ...step.lead }));
      }, t));
    });
    timers.current.push(window.setTimeout(finish, t + 1800));
  }, [finish, pushLine]);

  const stop = useCallback(() => {
    timers.current.forEach(clearTimeout); timers.current = [];
    if (snap.current.mode === 'replay') finish(); else vapi.current?.stop();
  }, [finish]);

  const toggleMute = useCallback(() => {
    setMuted((m) => { vapi.current?.setMuted(!m); return !m; });
  }, []);

  const clearSaved = useCallback(() => {
    setSaved([]); try { localStorage.removeItem(STORE); } catch { /* storage unavailable */ }
  }, []);

  // Replay has no audio, so fake a gentle level while the agent "speaks".
  useEffect(() => {
    if (mode !== 'replay' || state !== 'live') return;
    const id = window.setInterval(() => setLevel(speaking ? 0.35 + Math.random() * 0.5 : 0.05), 110);
    return () => clearInterval(id);
  }, [mode, state, speaking]);

  useEffect(() => () => { timers.current.forEach(clearTimeout); vapi.current?.stop(); }, []);

  return { state, mode, lines, lead, level, speaking, muted, error, saved, start, replay, stop, toggleMute, clearSaved };
}
