import { useState } from 'react';

export function CatastropheCard({ c, compact }) {
  const [open, setOpen] = useState(!compact);
  if (!c) return null;
  return (
    <div className="catastrophe">
      <div className="eyebrow">Catastrophe</div>
      <h3>{c.title}</h3>
      {open ? (
        c.description.split('\n').map((line, i) => <p key={i}>{line}</p>)
      ) : (
        <button className="link-btn" onClick={() => setOpen(true)}>
          Read the scenario
        </button>
      )}
    </div>
  );
}

export default function BunkerPanel({ pub }) {
  const showThreats = pub.threats.length > 0;
  return (
    <div className="bunker">
      <CatastropheCard c={pub.catastrophe} />

      <div className="section-title">
        The bunker <span className="muted">· {pub.places} place{pub.places === 1 ? '' : 's'}</span>
      </div>
      <div className="bcards">
        {pub.bunker.map((b, i) => (
          <div key={i} className={`bcard ${b.revealed ? '' : 'closed'} ${b.status !== 'in' ? `st-${b.status}` : ''}`}>
            <div className="bcard-num">{i + 1}</div>
            {b.revealed ? (
              <>
                <div className="bcard-title">{b.title}</div>
                <div className="bcard-desc">{b.description}</div>
                {b.status === 'stolen' && <div className="bcard-stamp">Taken by the exiles</div>}
                {b.status === 'discarded' && <div className="bcard-stamp">Sabotaged</div>}
              </>
            ) : (
              <div className="bcard-title muted">Opens in round {i + 1}</div>
            )}
          </div>
        ))}
      </div>

      {showThreats && (
        <>
          <div className="section-title danger">Threats</div>
          <div className="threats">
            {pub.threats.map((t, i) => (
              <div key={i} className="threat">
                <div className="threat-title">⚠ {t.title}</div>
                {t.description.split('\n').map((line, j) => (
                  <p key={j}>{line}</p>
                ))}
              </div>
            ))}
          </div>
        </>
      )}

      {pub.outside.length > 0 && (
        <>
          <div className="section-title">Outside with the exiles</div>
          <div className="bcards">
            {pub.outside.map((b, i) => (
              <div key={i} className="bcard st-outside">
                <div className="bcard-title">{b.title}</div>
                <div className="bcard-desc">{b.description}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function LogPanel({ pub }) {
  const items = [...pub.log].reverse();
  return (
    <div className="logp">
      <div className="section-title">Game log</div>
      <ul>
        {items.map((l, i) => (
          <li key={pub.log.length - i}>
            <time>{new Date(l.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
            <span className={l.text.startsWith('★') ? 'accent' : ''}>{l.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
