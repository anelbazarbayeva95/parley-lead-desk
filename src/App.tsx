import { useEffect, useRef, useState } from 'react';
import type { Lead } from './agent';
import { hasKey, useCall, type SavedLead } from './useCall';

const BARS = 29;
const SHAPE = Array.from({ length: BARS }, (_, i) => {
  const t = (i - (BARS - 1) / 2) / ((BARS - 1) / 2);
  return Math.exp(-((t * 1.6) ** 2)) * (0.55 + 0.45 * Math.abs(Math.sin(i * 1.9 + 0.6)));
});

function Wave({ level, active }: { level: number; active: boolean }) {
  return (
    <div className={'wave' + (active ? ' on' : '')} aria-hidden="true">
      {SHAPE.map((s, i) => (
        <i key={i} className={Math.abs(i - (BARS - 1) / 2) <= 1 ? 'hot' : i === 5 || i === 23 ? 'ink' : ''}
          style={{ height: `${10 + s * (active ? 18 + level * 72 : 34)}%` }} />
      ))}
    </div>
  );
}

const FIELDS: Array<[keyof Lead, string, (l: Lead) => string | undefined]> = [
  ['owns_home', 'Ownership', (l) => (l.owns_home === undefined ? undefined : l.owns_home ? 'Owns the home' : 'Rents')],
  ['home_type', 'Home', (l) => l.home_type],
  ['state', 'State', (l) => l.state],
  ['monthly_bill', 'Monthly bill', (l) => (l.monthly_bill === undefined ? undefined : `$${l.monthly_bill}`)],
  ['roof', 'Roof', (l) => l.roof],
  ['timeline', 'Timeline', (l) => l.timeline],
  ['name', 'Name', (l) => l.name],
  ['phone', 'Callback number', (l) => l.phone],
  ['callback_window', 'Callback window', (l) => l.callback_window],
];
const STATUS = { qualifying: 'Qualifying', qualified: 'Qualified', not_a_fit: 'Not a fit' } as const;

function LeadCard({ lead }: { lead: Lead }) {
  return (
    <section className="card lead" aria-live="polite">
      <header>
        <p className="label">Lead card</p>
        <span className={'chip ' + lead.status}>{STATUS[lead.status]}</span>
      </header>
      {lead.reason && <p className="reason">{lead.reason}</p>}
      <dl>
        {FIELDS.map(([k, name, get]) => {
          const v = get(lead);
          return (
            <div key={k} className={v ? 'set' : ''}>
              <dt className="label">{name}</dt>
              <dd>{v ?? <span className="blank" />}</dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

function History({ saved, onClear }: { saved: SavedLead[]; onClear: () => void }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!saved.length) return null;
  return (
    <section className="history">
      <header>
        <h2>Past leads <em>({saved.length})</em></h2>
        <button className="text" onClick={onClear}>Clear</button>
      </header>
      <p className="note">Kept in this browser only.</p>
      <ul>
        {saved.map((s) => (
          <li key={s.id}>
            <button className="row" onClick={() => setOpen(open === s.id ? null : s.id)} aria-expanded={open === s.id}>
              <span className={'chip ' + s.lead.status}>{STATUS[s.lead.status]}</span>
              <span className="who">{s.lead.name || 'No name taken'}</span>
              <span className="label">{s.lead.callback_window || s.lead.state || ''}</span>
              <span className="label">{s.mode === 'replay' ? 'Replay' : 'Call'} · {new Date(s.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
            </button>
            {open === s.id && (
              <div className="detail">
                {s.transcript.map((l, i) => (
                  <p key={i} className={l.role}><span className="label">{l.role === 'agent' ? 'Sunline' : 'Caller'}</span>{l.text}</p>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function App() {
  const c = useCall();
  const live = c.state === 'live' || c.state === 'connecting';
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [c.lines]);

  const status =
    c.state === 'connecting' ? 'Connecting' :
    c.state === 'live' ? (c.mode === 'replay' ? 'Scripted replay, no call' : c.speaking ? 'Sunline is speaking' : 'Listening') :
    c.state === 'ended' ? 'Call ended' : 'Ready';

  return (
    <div className="wrap">
      <nav className="top">
        <span className="brand">Sunline</span>
        <span className="label">Voice lead desk · Sunfield Solar (fictional)</span>
      </nav>

      <header className="hero">
        <h1>Call the front desk. <em>Watch the lead fill in.</em></h1>
        <p>Sunline is a voice agent that answers for a made-up home solar installer. It asks a few questions, decides whether you are a fit, and takes a callback request.</p>
      </header>

      <main className="desk">
        <section className="card call">
          <img className="cover" src="/cover.jpg" alt="" />
          <div className="stage">
            <p className="label status"><span className={'dot ' + c.state} />{status}</p>
            <Wave level={c.level} active={c.state === 'live'} />
            <div className="actions">
              {!live && hasKey && <button className="btn" onClick={c.start}>{c.state === 'ended' ? 'Call again' : 'Talk to Sunline'}</button>}
              {!live && <button className={hasKey ? 'btn ghost' : 'btn'} onClick={c.replay}>Play a scripted call</button>}
              {live && <button className="btn stop" onClick={c.stop}>End</button>}
              {c.state === 'live' && c.mode === 'call' && <button className="btn ghost" onClick={c.toggleMute}>{c.muted ? 'Unmute' : 'Mute'}</button>}
            </div>
            {!hasKey && <p className="note">Live calls are off: no Vapi public key is set for this build. The scripted call shows how the desk works without one.</p>}
            {hasKey && !live && <p className="note">Uses your microphone. This is an AI, and the call is processed by Vapi.</p>}
            {c.error && <p className="note err" role="alert">{c.error}</p>}
          </div>
          <div className="transcript" aria-live="polite" ref={log}>
            {c.lines.length === 0 && <p className="empty">The conversation appears here.</p>}
            {c.lines.map((l, i) => (
              <p key={i} className={l.role + (l.final ? '' : ' partial')}><span className="label">{l.role === 'agent' ? 'Sunline' : 'You'}</span>{l.text}</p>
            ))}
          </div>
        </section>

        <LeadCard lead={c.lead} />
      </main>

      <History saved={c.saved} onClear={c.clearSaved} />

      <footer className="foot label">
        <span>Built by Anel Bazarbayeva with Vapi, React and TypeScript</span>
        <a href="https://www.anel.codes/projects/sunline">Case study ↗</a>
      </footer>
    </div>
  );
}
