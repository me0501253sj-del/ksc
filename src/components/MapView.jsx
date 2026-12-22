import { useMemo, useState } from 'react';
import { orbitalState } from '../lib/physics.js';
import {
  BODIES,
  BODY_MAP,
  KERBIN_MOONS,
  TARGET_GROUPS,
  bodyAngle,
  bodyPosition,
  transferToBody,
} from '../lib/solarSystem.js';

const CX = 320;
const CY = 268;
const MAX_R = 246;
const KERBIN_VIEW_MAX = 47000000;
const SYSTEM_MAX = 90118820000;

const km = (metres) =>
  !Number.isFinite(metres) ? '∞' : `${Math.round(metres / 1000).toLocaleString('en-US')} km`;

const deg = (radians) => `${(((radians * 180) / Math.PI + 540) % 360 - 180).toFixed(1)}°`;

const dur = (seconds) => {
  if (!Number.isFinite(seconds)) return '∞';
  if (seconds > 86400 * 365) return `${(seconds / (86400 * 365)).toFixed(1)} yr`;
  if (seconds > 86400) return `${(seconds / 86400).toFixed(1)} d`;
  if (seconds > 3600) return `${(seconds / 3600).toFixed(1)} h`;
  return `${Math.round(seconds / 60)} min`;
};

import { isModEnabled } from '../lib/mods.js';
import { predictLanding, impactLabel } from '../lib/trajectories.js';
import { scanCells, scanCoverage, SCAN_COLS, SCAN_ROWS } from '../lib/scansat.js';

export default function MapView({ state, targetId, onTarget, onBack, scanVersion = 0 }) {
  const [zoom, setZoom] = useState('kerbin');
  const [showArc, setShowArc] = useState(() => isModEnabled('trajectories'));
  const [showScan, setShowScan] = useState(() => isModEnabled('scansat'));
  const target = BODY_MAP[targetId] || BODY_MAP.minmus;
  const orbit = useMemo(() => orbitalState(state), [state]);
  const plan = useMemo(() => transferToBody(state, target), [state, target]);
  const debris = (state?.debris || []).filter((piece) => !piece.faded);

  const kerbinView = zoom === 'kerbin';
  const maxOrbit = kerbinView ? KERBIN_VIEW_MAX : SYSTEM_MAX;
  const scale = (metres) => MAX_R * Math.sqrt(Math.max(0, metres) / maxOrbit);

  const kerbinPos = bodyPosition(state, BODY_MAP.kerbin);
  const kerbinPx = kerbinView ? [CX, CY] : [CX + scale(kerbinPos.x) * 0.9, CY - scale(kerbinPos.y) * 0.9];

  const project = (radius, angle, centre = kerbinPx) => [
    centre[0] + scale(radius) * Math.cos(-angle),
    centre[1] + scale(radius) * Math.sin(-angle),
  ];

  const vesselPos = kerbinView
    ? project(orbit.r, orbit.angle)
    : project(Math.hypot(kerbinPos.x, kerbinPos.y), Math.atan2(kerbinPos.y, kerbinPos.x));

  const targetPos = (() => {
    if (kerbinView && target.parent === 'kerbin') return project(target.orbitRadius, bodyAngle(state, target));
    if (target.id === 'kerbin') return kerbinPx;
    const pos = bodyPosition(state, target);
    const parent = target.type === 'moon' ? bodyPosition(state, BODY_MAP[target.parent]) : { x: 0, y: 0 };
    const parentPx =
      target.type === 'moon'
        ? [kerbinPx[0] + scale(parent.x - kerbinPos.x), kerbinPx[1] - scale(parent.y - kerbinPos.y)]
        : [CX, CY];
    return [parentPx[0] + scale(pos.x - parent.x), parentPx[1] - scale(pos.y - parent.y)];
  })();

  // heliocentric orbits
  const planetOrbits = BODIES.filter((body) => body.type === 'planet');
  const moonBodies = BODIES.filter((body) => body.type === 'moon');

  const vesselOrbitPath = (() => {
    if (!kerbinView) return '';
    const a = orbit.a;
    const e = orbit.e;
    if (!Number.isFinite(a) || a <= 0) return '';
    const points = [];
    for (let i = 0; i <= 140; i += 1) {
      const theta = (i / 140) * Math.PI * 2;
      const r = (a * (1 - e * e)) / (1 + e * Math.cos(theta));
      if (!Number.isFinite(r) || r <= 0) continue;
      const [x, y] = project(r, orbit.angle - orbit.trueAnomaly + theta);
      points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return points.length > 1 ? `M${points.join('L')}` : '';
  })();

  const transferPath = (() => {
    const a = plan.aT;
    if (!Number.isFinite(a) || a <= 0) return '';
    if (kerbinView && plan.local) {
      const r2 = target.orbitRadius;
      const r1 = orbit.r;
      const e = Math.abs((r2 - r1) / (r2 + r1));
      const points = [];
      for (let i = 0; i <= 90; i += 1) {
        const theta = (i / 90) * Math.PI;
        const r = (a * (1 - e * e)) / (1 + e * Math.cos(theta));
        if (!Number.isFinite(r) || r <= 0) continue;
        const [x, y] = project(r, orbit.angle + theta);
        points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      }
      return points.length > 1 ? `M${points.join('L')}` : '';
    }
    if (kerbinView) return '';
    // heliocentric ellipse Kerbin -> target
    const r1 = Math.hypot(kerbinPos.x, kerbinPos.y);
    const r2 = target.orbitRadius;
    const e = Math.abs((r2 - r1) / (r2 + r1));
    const points = [];
    const start = Math.atan2(kerbinPos.y, kerbinPos.x);
    for (let i = 0; i <= 110; i += 1) {
      const theta = (i / 110) * Math.PI;
      const r = (a * (1 - e * e)) / (1 + e * Math.cos(theta));
      if (!Number.isFinite(r) || r <= 0) continue;
      points.push(`${(CX + scale(r) * Math.cos(start + theta)).toFixed(1)},${(CY - scale(r) * Math.sin(start + theta)).toFixed(1)}`);
    }
    return points.length > 1 ? `M${points.join('L')}` : '';
  })();

  /* Trajectories: forward-simulated atmospheric entry with impact marker. */
  const predictedPath = useMemo(() => {
    if (!kerbinView || !showArc) return { path: '', impact: null, impactData: null };
    const prediction = predictLanding(state, { maxSeconds: 1800 });
    if (!prediction.points || prediction.points.length < 2) {
      return { path: '', impact: null, impactData: null };
    }
    const baseAngle = orbit.angle - orbit.trueAnomaly;
    const points = [];
    for (const point of prediction.points.slice(0, 140)) {
      const r = 600000 + Math.max(0, point.altitude);
      const theta = point.downrange / 600000;
      const [x, y] = project(r, baseAngle + theta);
      points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const last = prediction.points[prediction.points.length - 1];
    return {
      path: points.length > 1 ? `M${points.join('L')}` : '',
      impact: prediction.impact
        ? project(600000, baseAngle + last.downrange / 600000)
        : null,
      impactData: prediction.impact,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kerbinView, showArc, state, orbit.angle, orbit.trueAnomaly]);

  /* SCANsat: mapped altimetry/biome cells painted by orbiting scanners. */
  const scanCellsNow = useMemo(
    () => (kerbinView && showScan ? scanCells('kerbin') : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kerbinView, showScan, scanVersion],
  );
  const kerbinCoverage = scanCoverage('kerbin');

  return (
    <div className="map-screen">
      <div className="map-mod-toggles">
        <button
          type="button"
          className={`map-mod-btn${showArc ? ' active' : ''}`}
          onClick={() => setShowArc((prev) => !prev)}
        >
          TRAJECTORIES
        </button>
        <button
          type="button"
          className={`map-mod-btn${showScan ? ' active' : ''}`}
          onClick={() => setShowScan((prev) => !prev)}
        >
          SCANSAT
        </button>
        <span className="map-scan-readout">
          {showScan ? `KERBIN MAPPED ${kerbinCoverage}%` : 'BOTH PACKS OFF'}
        </span>
      </div>
      <svg className="map-canvas" viewBox="0 0 640 540" role="img" aria-label="Orbital map of the Kerbol system">
        <defs>
          <radialGradient id="mapBg" cx="50%" cy="46%" r="62%">
            <stop offset="0%" stopColor="#0b1724" />
            <stop offset="100%" stopColor="#04070c" />
          </radialGradient>
          <radialGradient id="kerbinFill" cx="38%" cy="34%" r="72%">
            <stop offset="0%" stopColor="#3f8fd0" />
            <stop offset="60%" stopColor="#1f5f96" />
            <stop offset="100%" stopColor="#0d3355" />
          </radialGradient>
          <radialGradient id="kerbolGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff3b0" />
            <stop offset="45%" stopColor="#ffd964" />
            <stop offset="100%" stopColor="rgba(255,217,100,0)" />
          </radialGradient>
          <radialGradient id="soiFill" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(229,184,34,0.22)" />
            <stop offset="100%" stopColor="rgba(229,184,34,0.02)" />
          </radialGradient>
        </defs>

        <rect width="640" height="540" fill="url(#mapBg)" />
        {Array.from({ length: 70 }).map((_, index) => {
          const x = (index * 97) % 640;
          const y = (index * 53) % 540;
          return <circle key={index} cx={x} cy={y} r={index % 7 === 0 ? 1.3 : 0.8} fill="#8fa8c0" opacity="0.35" />;
        })}

        {!kerbinView && (
          <>
            <circle cx={CX} cy={CY} r="46" fill="url(#kerbolGlow)" />
            <circle cx={CX} cy={CY} r="9" fill="#ffd964" />
            <text x={CX} y={CY + 24} textAnchor="middle" className="map-planet-label">
              KERBOL
            </text>
          </>
        )}

        {planetOrbits.map((planet) => (
          <circle
            key={`orbit-${planet.id}`}
            cx={CX}
            cy={CY}
            r={scale(planet.orbitRadius)}
            fill="none"
            stroke={planet.id === target.id ? 'rgba(229,184,34,0.5)' : 'rgba(120,150,180,0.22)'}
            strokeWidth="1"
            strokeDasharray="3 5"
          />
        ))}

        {kerbinView &&
          KERBIN_MOONS.map((moon) => (
            <circle
              key={`korbit-${moon.id}`}
              cx={kerbinPx[0]}
              cy={kerbinPx[1]}
              r={scale(moon.orbitRadius)}
              fill="none"
              stroke={moon.id === target.id ? 'rgba(229,184,34,0.45)' : 'rgba(120,150,180,0.22)'}
              strokeWidth="1"
              strokeDasharray="3 5"
            />
          ))}

        {/* central body of the current view */}
        {kerbinView ? (
          <>
            <circle cx={kerbinPx[0]} cy={kerbinPx[1]} r={scale(600000) + 5} fill="none" stroke="#7fd7ff" strokeWidth="2" opacity="0.35" />
            <circle cx={kerbinPx[0]} cy={kerbinPx[1]} r={Math.max(6, scale(600000))} fill="url(#kerbinFill)" stroke="#9fd8ff" strokeWidth="1.2" />
            <text x={kerbinPx[0]} y={kerbinPx[1] + 3} textAnchor="middle" className="map-planet-label">
              KERBIN
            </text>
          </>
        ) : (
          planetOrbits.map((planet) => {
            const pos = bodyPosition(state, planet);
            const x = CX + scale(pos.x) * 0.9;
            const y = CY - scale(pos.y) * 0.9;
            const isTarget = planet.id === target.id;
            return (
              <g
                key={planet.id}
                className={`map-moon ${isTarget ? 'target' : ''}`}
                onClick={() => onTarget(planet.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') onTarget(planet.id);
                }}
              >
                <circle cx={x} cy={y} r="14" fill="transparent" />
                <circle cx={x} cy={y} r={isTarget ? 7 : 5.5} fill={planet.color} stroke="#0b1724" strokeWidth="1.2" />
                <text x={x} y={y - 13} textAnchor="middle" className="map-moon-label">
                  {planet.name.toUpperCase()}
                </text>
              </g>
            );
          })
        )}

        {kerbinView &&
          KERBIN_MOONS.map((moon) => {
            const pos = project(moon.orbitRadius, bodyAngle(state, moon));
            const isTarget = moon.id === target.id;
            return (
              <g
                key={moon.id}
                className={`map-moon ${isTarget ? 'target' : ''}`}
                onClick={() => onTarget(moon.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') onTarget(moon.id);
                }}
              >
                <circle cx={pos[0]} cy={pos[1]} r="13" fill="transparent" />
                <circle cx={pos[0]} cy={pos[1]} r={isTarget ? 6.5 : 5} fill={moon.color} stroke="#0b1724" strokeWidth="1.2" />
                <text x={pos[0]} y={pos[1] - 12} textAnchor="middle" className="map-moon-label">
                  {moon.name.toUpperCase()}
                </text>
              </g>
            );
          })}

        {moonBodies
          .filter((moon) => moon.parent !== 'kerbin' && !kerbinView)
          .map((moon) => {
            const parent = BODY_MAP[moon.parent];
            const parentPos = bodyPosition(state, parent);
            const angle = bodyAngle(state, moon);
            const x = CX + scale(parentPos.x) * 0.9 + Math.cos(angle) * 9;
            const y = CY - scale(parentPos.y) * 0.9 - Math.sin(angle) * 9;
            return (
              <circle
                key={moon.id}
                cx={x}
                cy={y}
                r={moon.id === target.id ? 3.4 : 2.2}
                fill={moon.color}
                stroke="#0b1724"
                strokeWidth="0.8"
                onClick={() => onTarget(moon.id)}
                className="map-moon"
              />
            );
          })}

        {Number.isFinite(target.soi) && scale(target.soi) > 6 && (
          <circle
            cx={targetPos[0]}
            cy={targetPos[1]}
            r={scale(target.soi)}
            fill="url(#soiFill)"
            stroke="rgba(229,184,34,0.55)"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
        )}

        {showScan && kerbinView && scanCellsNow.length > 0 && (
          <g className="map-scan-layer" pointerEvents="none">
            {scanCellsNow.map((cell) => {
              const lon = ((cell.col + 0.5) / SCAN_COLS) * Math.PI * 2;
              const lat = ((cell.row + 0.5) / SCAN_ROWS - 0.5) * Math.PI;
              const disc = scale(600000);
              const x = kerbinPx[0] + disc * Math.cos(lon) * Math.cos(lat);
              const y = kerbinPx[1] + disc * Math.sin(lon) * Math.cos(lat);
              const size = Math.max(2, (disc * 2 * Math.PI) / SCAN_COLS);
              return (
                <rect
                  key={`${cell.col}-${cell.row}`}
                  x={x - size / 2}
                  y={y - size / 2}
                  width={size}
                  height={size}
                  fill={cell.color}
                  opacity={0.22 + cell.revealed * 0.6}
                />
              );
            })}
          </g>
        )}

        {predictedPath.path && (
          <path
            d={predictedPath.path}
            fill="none"
            stroke="url(#trajGradient)"
            strokeWidth="2"
            strokeDasharray="7 4"
            opacity="0.95"
          />
        )}

        {predictedPath.impact && (
          <g
            className="map-impact"
            transform={`translate(${predictedPath.impact[0]} ${predictedPath.impact[1]})`}
          >
            <path d="M-8 -8 L8 8 M-8 8 L8 -8" stroke="#ffd964" strokeWidth="2.6" />
            <circle r="12" fill="none" stroke="rgba(255,217,100,0.6)" strokeWidth="1" />
            <text y="24" textAnchor="middle" className="map-impact-label">
              IMPACT {impactLabel(predictedPath.impactData)}
            </text>
          </g>
        )}

        {vesselOrbitPath && <path d={vesselOrbitPath} fill="none" stroke="#8fe36b" strokeWidth="1.6" opacity="0.85" />}
        {transferPath && (
          <path
            d={transferPath}
            fill="none"
            stroke="#e5b822"
            strokeWidth="1.8"
            strokeDasharray="7 5"
            opacity={plan.capture ? 0.95 : 0.55}
          />
        )}

        <line
          x1={CX}
          y1={CY}
          x2={targetPos[0]}
          y2={targetPos[1]}
          stroke="rgba(229,184,34,0.3)"
          strokeWidth="1"
          strokeDasharray="2 6"
        />

        <g className="map-vessel" transform={`translate(${vesselPos[0]} ${vesselPos[1]})`}>
          <circle r="11" fill="none" stroke="#8fe36b" strokeWidth="1" opacity="0.5" />
          <circle r="4" fill="#8fe36b" stroke="#04121a" strokeWidth="1" />
          <path d="M0 -16 L4 -8 L-4 -8 Z" fill="#8fe36b" opacity="0.9" />
          <text y="24" textAnchor="middle" className="map-vessel-label">
            VESSEL
          </text>
        </g>

        {plan.aligned && (
          <g className="map-node" transform={`translate(${vesselPos[0]} ${vesselPos[1]})`}>
            <rect x="-7" y="-7" width="14" height="14" transform="rotate(45)" fill="none" stroke="#ffd964" strokeWidth="2" />
            <text x="14" y="-10" className="map-node-label">
              BURN FOR TRANSFER
            </text>
          </g>
        )}
      </svg>

      <div className="map-top">
        <button className="map-back" onClick={onBack}>
          ← Back to Flight <kbd>M</kbd>
        </button>
        <div className="map-title">
          <strong>ORBITAL MAP</strong>
          <span>
            {kerbinView ? 'Kerbin system' : 'Kerbol system · 17 bodies'} · flight running in background
          </span>
        </div>
        <div className="map-zoom">
          <button
            type="button"
            className={`ck-chip ${kerbinView ? 'is-on' : ''}`}
            onClick={() => setZoom('kerbin')}
          >
            KERBIN
          </button>
          <button
            type="button"
            className={`ck-chip ${!kerbinView ? 'is-on' : ''}`}
            onClick={() => setZoom('system')}
          >
            KERBOL SYSTEM
          </button>
        </div>
        <label className="map-target-select">
          <span>Target</span>
          <select value={target.id} onChange={(event) => onTarget(event.target.value)}>
            {TARGET_GROUPS.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.bodies.map((body) => (
                  <option key={body.id} value={body.id}>
                    {body.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      </div>

      <div className="map-panel map-info hud-panel">
        <h3>{target.name.toUpperCase()} TRANSFER GUIDANCE</h3>
        <dl>
          <div>
            <dt>Orbit apoapsis</dt>
            <dd>{km(orbit.apoapsis)}</dd>
          </div>
          <div>
            <dt>Orbit periapsis</dt>
            <dd>{km(orbit.periapsis)}</dd>
          </div>
          <div>
            <dt>Phase angle</dt>
            <dd className={plan.aligned ? 'good' : 'warn'}>
              {deg(plan.phase)} / {deg(plan.phaseRequired)} ideal
            </dd>
          </div>
          <div>
            <dt>Ejection Δv</dt>
            <dd>{Math.round(plan.deltaV)} m/s</dd>
          </div>
          <div>
            <dt>Capture Δv</dt>
            <dd>{Math.round(plan.deltaVCapture || 0)} m/s</dd>
          </div>
          <div>
            <dt>Time of flight</dt>
            <dd>{dur(plan.tof)}</dd>
          </div>
          <div>
            <dt>Target SOI</dt>
            <dd>{km(target.soi)}</dd>
          </div>
          <div>
            <dt>Debris tracked</dt>
            <dd>{debris.length}</dd>
          </div>
        </dl>
        <div className={`map-soi ${plan.capture ? 'capture' : ''}`}>
          <strong>{plan.capture ? 'SOI INTERSECT · CAPTURE / LANDING READY' : 'NO SOI INTERSECTION'}</strong>
          <span>
            {plan.capture
              ? `Trajectory enters the ${target.name} sphere of influence (${km(target.soi)}).`
              : `Warp until the phase angle reaches ${deg(plan.phaseRequired)} to open the ${target.name} window.`}
          </span>
        </div>
        <p className={`map-burn ${plan.aligned ? 'ready' : ''}`}>
          {plan.aligned
            ? `Aligned — burn ${Math.round(plan.deltaV)} m/s prograde at the node.`
            : `Warp until the phase angle reaches ${deg(plan.phaseRequired)} to open the transfer window.`}
        </p>
      </div>

      <div className="map-navball hud-panel" aria-label="NavBall">
        <div className={`navball-face ${plan.aligned ? 'aligned' : ''}`}>
          <span className="navball-horizon" />
          <span className="navball-prograde" title="Prograde">▲</span>
          <span className="navball-retro" title="Retrograde">▼</span>
          <span className="navball-label">NAVBALL</span>
        </div>
        <div className="map-navball-meta">
          <span>Target {target.name}</span>
          <span>{plan.aligned ? 'ALIGNED' : 'ACQUIRING'}</span>
        </div>
      </div>
    </div>
  );
}
