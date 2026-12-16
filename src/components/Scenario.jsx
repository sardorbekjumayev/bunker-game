import { useState } from 'react';
import { ChevronDown, ChevronUp, CookingPot, Droplets, Hourglass, Ruler, TriangleAlert, Wheat } from 'lucide-react';

export default function Scenario({ pub }) {
  const [open, setOpen] = useState(false);
  const [rooms, setRooms] = useState(false);
  const c = pub.catastrophe;
  const k = pub.conditions;
  if (!c) return null;
  const paragraphs = c.description.split('\n').filter(Boolean);
  const revealed = pub.bunker.filter((b) => b.revealed);

  return (
    <section className="panel scenario" aria-label="Disaster">
      <div className="scn-kicker">
        <TriangleAlert size={14} /> Disaster
      </div>
      <h2 className="scn-title">{c.title}</h2>
      <div className={`scn-text ${open ? 'open' : ''}`}>
        {(open ? paragraphs : paragraphs.slice(0, 1)).map((t, i) => (
          <p key={i}>{t}</p>
        ))}
      </div>
      {paragraphs.length > 1 || paragraphs[0]?.length > 160 ? (
        <button className="link-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? 'Show less' : 'Read the full scenario'}
          {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      ) : null}

      {k && (
        <ul className="conds" aria-label="Bunker conditions">
          <li>
            <Ruler size={14} />
            <span>Space</span>
            <b>{k.space} m²</b>
          </li>
          <li>
            <Hourglass size={14} />
            <span>Stay</span>
            <b>{k.stay}</b>
          </li>
          <li>
            <CookingPot size={14} />
            <span>Kitchen</span>
            <b>{k.kitchen}</b>
          </li>
          <li>
            <Droplets size={14} />
            <span>Water</span>
            <b>{k.water}</b>
          </li>
          <li>
            <Wheat size={14} />
            <span>Food</span>
            <b>{k.food}</b>
          </li>
        </ul>
      )}

      <div className="rooms">
        <button className="rooms-head" onClick={() => setRooms((r) => !r)} aria-expanded={rooms}>
          <span>
            Inside the bunker: {revealed.length} of {pub.bunker.length} found
          </span>
          {rooms ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
        <div className="room-chips">
          {pub.bunker.map((b) =>
            b.revealed ? (
              <span key={b.idx} className={`room ${b.status !== 'in' ? `room-${b.status}` : ''}`} title={b.description}>
                {b.title}
                {b.status === 'stolen' && ' (taken)'}
                {b.status === 'discarded' && ' (sabotaged)'}
              </span>
            ) : (
              <span key={b.idx} className="room room-closed">
                Round {b.idx + 1}
              </span>
            ),
          )}
        </div>
        {rooms && (
          <dl className="room-list">
            {revealed.map((b) => (
              <div key={b.idx}>
                <dt>{b.title}</dt>
                <dd>{b.description}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      {pub.threats.length > 0 && (
        <div className="threats">
          {pub.threats.map((t, i) => (
            <div key={i} className="threat">
              <div className="threat-title">
                <TriangleAlert size={14} /> {t.title}
              </div>
              {t.description.split('\n').map((line, j) => (
                <p key={j}>{line}</p>
              ))}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
