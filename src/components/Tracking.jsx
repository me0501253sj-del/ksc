import { useMemo, useState } from 'react';
import { Play, Radar, Rocket, Trash2 } from 'lucide-react';
import { computeStats } from '../lib/craft.js';

const altitudeLabel = (m) =>
  m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} km` : `${Math.round(m)} m`;

export default function Tracking({ crafts, flights, onLaunch, onDelete, navigate }) {
  const [tab, setTab] = useState('vessels');
  const vessels = useMemo(
    () => crafts.map((craft) => ({ craft, stats: computeStats(craft) })),
    [crafts],
  );

  return (
    <div className="screen">
      <div className="screen-head">
        <div>
          <span className="eyebrow">Tracking Station</span>
          <h2>Vessel registry</h2>
          <p className="sub">
            Tracking Station registry: mass, delta-v and cost for every craft in the local hangar, plus
            the flight log recorded by this browser.
          </p>
        </div>
        <div className="row gap">
          <button className="btn ghost" onClick={() => navigate('/vab')}>
            <Rocket size={15} /> VAB
          </button>
          <button className="btn ghost" onClick={() => navigate('/sph')}>
            <Radar size={15} /> SPH
          </button>
        </div>
      </div>

      <div className="tabs">
        <button className={tab === 'vessels' ? 'active' : ''} onClick={() => setTab('vessels')}>
          Vessels ({vessels.length})
        </button>
        <button className={tab === 'flights' ? 'active' : ''} onClick={() => setTab('flights')}>
          Flight log ({flights.length})
        </button>
      </div>

      {tab === 'vessels' && (
        <div className="cols-2">
          {vessels.map(({ craft, stats }) => (
            <div className="panel" key={craft.id}>
              <div className="panel-head row">
                <h3>{craft.name}</h3>
                <span className="tag">{craft.type === 'plane' ? 'SPH' : 'VAB'}</span>
              </div>
              <div className="stat-grid">
                <div>
                  <p>Parts</p>
                  <strong>{stats.partCount}</strong>
                </div>
                <div>
                  <p>Mass</p>
                  <strong>{stats.mass.toFixed(1)} t</strong>
                </div>
                <div>
                  <p>Δv</p>
                  <strong className="accent">{Math.round(stats.totalDeltaV)}</strong>
                </div>
                <div>
                  <p>TWR</p>
                  <strong>{stats.twr.toFixed(2)}</strong>
                </div>
                <div>
                  <p>Crew</p>
                  <strong>{stats.crew}</strong>
                </div>
                <div>
                  <p>Cost</p>
                  <strong>₡{Math.round(stats.cost).toLocaleString('en-US')}</strong>
                </div>
              </div>
              <div className="row gap wrap">
                <button className="btn accent sm" onClick={() => onLaunch(craft)}>
                  <Play size={13} /> Launch
                </button>
                <button className="btn ghost sm" onClick={() => navigate(craft.type === 'plane' ? '/sph' : '/vab')}>
                  Edit
                </button>
                <button className="btn danger sm" onClick={() => onDelete(craft.id)}>
                  <Trash2 size={13} /> Delete
                </button>
              </div>
            </div>
          ))}
          {vessels.length === 0 && (
            <div className="empty-state">
              <h3>No vessels yet</h3>
              <p>Build a rocket in the VAB or a spaceplane in the SPH.</p>
            </div>
          )}
        </div>
      )}

      {tab === 'flights' && (
        <div className="panel">
          <div className="table">
            <div className="table-row head">
              <span>Vessel</span>
              <span>Outcome</span>
              <span>Max altitude</span>
              <span>Max speed</span>
              <span>Duration</span>
              <span>Orbit</span>
            </div>
            {flights.length === 0 && <p className="empty small">No flights recorded yet.</p>}
            {[...flights].reverse().map((flight) => (
              <div className="table-row" key={`${flight.id}-${flight.at}`}>
                <span>{flight.craftName}</span>
                <span className={`pill ${flight.outcome}`}>{flight.outcome}</span>
                <span>{altitudeLabel(flight.maxAltitude)}</span>
                <span>{Math.round(flight.maxSpeed)} m/s</span>
                <span>
                  {Math.floor(flight.duration / 60)}:{String(flight.duration % 60).padStart(2, '0')}
                </span>
                <span className={flight.reachedOrbit ? 'accent-text' : ''}>
                  {flight.reachedOrbit ? 'yes' : 'no'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
