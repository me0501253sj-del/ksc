import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  ChevronUp,
  Flag,
  Gauge,
  LifeBuoy,
  Plane,
  Rocket,
  RotateCcw,
  Save,
  Zap,
} from 'lucide-react';
import FlightScene from './FlightScene.jsx';
import MapView from './MapView.jsx';
import MechJebPanel from './MechJebPanel.jsx';
import * as chatterer from '../lib/chatterer.js';
import * as partData from '../data/parts.js';
import { isModEnabled, reentryDifficulty } from '../lib/mods.js';
import { createMechjeb, mechjebStep } from '../lib/mechjeb.js';
import { createThermal, stepThermal } from '../lib/reentry.js';
import { dockingTelemetry, dpaiDegrees, DPAI_RANGE } from '../lib/dpai.js';
import { scanTick, hasScanner, scanCoverage } from '../lib/scansat.js';
import {
  WARP_STEPS,
  advance,
  createFlight,
  flightSummary,
  nextStage,
  telemetry,
} from '../lib/physics.js';

const format = (value, digits = 0) =>
  Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: digits }) : '0';

const altitudeLabel = (metres) =>
  metres >= 1000 ? `${(metres / 1000).toFixed(metres >= 10000 ? 0 : 2)} km` : `${format(metres)} m`;

/** Kerbin exponential atmosphere, used by the Deadly Reentry thermal model. */
const densityAt = (altitude) => (altitude > 70000 ? 0 : 1.225 * Math.exp(-Math.max(0, altitude) / 5600));

const getPart = (id) =>
  partData.PART_MAP?.[id] || partData.PARTS?.find((entry) => entry.id === id) || null;

function ThermalHud({ thermal }) {
  const ablator = thermal.ablatorMax > 0 ? Math.round((thermal.ablator / thermal.ablatorMax) * 100) : null;
  const heat = Math.min(100, Math.round((thermal.skinTemp / Math.max(1, thermal.maxTemp)) * 100));
  return (
    <div className="thermal-hud" aria-label="Deadly Reentry thermal telemetry">
      <div className="th-head">
        <span>DEADLY REENTRY</span>
        <strong>{Math.round(thermal.skinTemp)} K</strong>
      </div>
      <div className="th-bar">
        <span style={{ width: `${heat}%` }} className={heat > 85 ? 'hot' : ''} />
      </div>
      <div className="th-row">
        <span>LIMIT {thermal.maxTemp} K</span>
        <span>{thermal.hasHeatShield ? 'SHIELD' : 'NO SHIELD'}</span>
      </div>
      {ablator !== null && (
        <div className="th-row">
          <span>ABLATOR {ablator}%</span>
          <span className="th-char" style={{ width: `${Math.max(4, 100 - ablator)}%` }} />
        </div>
      )}
      <div className="th-row">
        <span>PLASMA {Math.round(thermal.plasma * 100)}%</span>
        <span>PEAK {thermal.peakG.toFixed(1)} G</span>
      </div>
    </div>
  );
}

import FlightCockpit from './FlightCockpit.jsx';

export default function Flight({ craft, onComplete, onSaveRecording, navigate }) {
  const initial = useMemo(() => createFlight(craft), [craft]);
  const stateRef = useRef(initial);
  const [state, setState] = useState(initial);
  const [warp, setWarp] = useState(1);
  const [view, setView] = useState('chase');
  const [mapOpen, setMapOpen] = useState(false);
  const [eva, setEva] = useState(false);
  const [targetId, setTargetId] = useState('mun');
  const [summary, setSummary] = useState(null);
  const [savedRecording, setSavedRecording] = useState(false);
  const [iva, setIva] = useState(false);
  const modsOn = useMemo(
    () => ({
      mechjeb: isModEnabled('mechjeb'),
      reentry: isModEnabled('reentry'),
      chatterer: isModEnabled('chatterer'),
      freeiva: isModEnabled('freeiva'),
      dpai: isModEnabled('dpai'),
      trajectories: isModEnabled('trajectories'),
      scansat: isModEnabled('scansat'),
    }),
    [],
  );
  const [dpaiArmed, setDpaiArmed] = useState(true);
  const [ivaUnbuckled, setIvaUnbuckled] = useState(false);
  const [ivaHatch, setIvaHatch] = useState(0);
  const [ivaWindow, setIvaWindow] = useState(0);
  const [, setScanVersion] = useState(0);
  const keysRef = useRef(new Set());
  const scanClockRef = useRef(0);

  const ivaModules = useMemo(() => {
    const pods = (craft?.parts || [])
      .map((part) => ({ partId: part.partId, def: getPart(part.partId) }))
      .filter(({ partId, def }) => {
        const tag = `${def?.category || ''} ${def?.subcategory || ''} ${partId}`.toLowerCase();
        return tag.includes('pod') || tag.includes('cabin') || tag.includes('cockpit') || tag.includes('hab');
      });
    if (!pods.length) return [{ id: 'pod-0', label: 'Command Pod' }];
    return pods.slice(0, 8).map(({ partId, def }, index) => ({
      id: `${partId}-${index}`,
      label: `${def?.name || partId} #${index + 1}`,
    }));
  }, [craft]);
  const dockTarget = modsOn.dpai && dpaiArmed ? dockingTelemetry(state, true) : null;
  const [mj, setMj] = useState(() => createMechjeb());
  const mjRef = useRef(mj);
  useEffect(() => {
    mjRef.current = mj;
  }, [mj]);
  const thermalRef = useRef(createThermal(craft?.parts, getPart));
  const [thermal, setThermal] = useState(thermalRef.current);
  const chatterRef = useRef(false);
  const reportedRef = useRef(false);
  const samplesRef = useRef([]);
  const lastSampleRef = useRef(0);

  const controls = useRef({
    throttle: craft.type === 'plane' ? 0 : 1,
    pitch: craft.type === 'plane' ? 0 : 90,
    chute: false,
    warp: 1,
    autoPitch: craft.type === 'rocket',
    yaw: 0,
    roll: 0,
  });

  useEffect(() => {
    controls.current.warp = warp;
  }, [warp]);

  const finish = useCallback(
    (finalState) => {
      if (reportedRef.current) return;
      reportedRef.current = true;
      const result = flightSummary(finalState);
      setSummary(result);
      onComplete(result);
    },
    [onComplete],
  );

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let hudClock = 0;

    const tick = (now) => {
      const realDt = Math.min((now - last) / 1000, 0.2);
      last = now;
      const current = stateRef.current;
      const controlsNow = controls.current;

      if (
        controlsNow.autoPitch &&
        current.type === 'rocket' &&
        current.status === 'flying' &&
        current.altitude > 900
      ) {
        const target = Math.max(4, 90 - ((current.altitude - 900) / 46000) * 90);
        controlsNow.pitch = Math.min(controlsNow.pitch, target);
      }

      /* Manual WASDQE flight steering: W/S pitch nose up/down, A/D yaw, Q/E roll. */
      const keys = keysRef.current;
      const steer = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0);
      if (steer !== 0) {
        const minPitch = current.type === 'plane' ? -15 : 0;
        controlsNow.pitch = Math.max(
          minPitch,
          Math.min(90, (controlsNow.pitch ?? 0) + steer * 34 * realDt),
        );
        controlsNow.autoPitch = false;
      }
      controlsNow.yaw = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
      controlsNow.roll = (keys.has('q') ? 1 : 0) - (keys.has('e') ? 1 : 0);

      let base = current;
      if (modsOn.mechjeb && mjRef.current.open) {
        const out = mechjebStep(base, mjRef.current, realDt);
        if (out) {
          if (out.stage) {
            base = nextStage(base);
            stateRef.current = base;
          }
          if (Number.isFinite(out.throttle)) controlsNow.throttle = out.throttle;
          if (Number.isFinite(out.pitch)) {
            controlsNow.pitch = Math.max(0, Math.min(180, out.pitch));
            controlsNow.autoPitch = false;
          }
          if (out.chute) controlsNow.chute = true;
          if (Number.isFinite(out.burned)) mjRef.current.maneuver.burned = out.burned;
          mjRef.current.status = out.status;
        }
      }

      const next = advance(base, realDt, controlsNow);
      stateRef.current = next;

      if (modsOn.reentry) {
        const updated = stepThermal(
          thermalRef.current,
          {
            altitude: next.altitude,
            speed: next.speed,
            density: densityAt(next.altitude),
            gForce: Number.isFinite(next.gForce) ? next.gForce : 1,
          },
          realDt,
          reentryDifficulty(),
        );
        thermalRef.current = updated;
        if (updated.destroyed && next.status === 'flying') {
          const lost = { ...next, status: 'crashed' };
          stateRef.current = lost;
          setState(lost);
          setThermal(updated);
          finish(lost);
          return;
        }
      }

      if (next.t - lastSampleRef.current > 0.4) {
        lastSampleRef.current = next.t;
        samplesRef.current = [
          ...samplesRef.current,
          {
            t: Number(next.t.toFixed(1)),
            altitude: Math.round(next.altitude),
            speed: Math.round(next.speed),
            verticalSpeed: Math.round(next.verticalSpeed),
            q: Math.round(next.q),
            mass: Number(next.mass.toFixed(2)),
            stageIndex: next.stageIndex,
            throttle: Number(next.throttle.toFixed(2)),
            pitch: Math.round(next.pitch),
          },
        ].slice(-600);
      }

      /* SCANsat: paint altimetry/biome swaths while a scanner satellite is above 8 km. */
      if (modsOn.scansat && next.status === 'flying' && hasScanner(craft)) {
        scanClockRef.current += realDt;
        if (scanClockRef.current > 0.2) {
          scanClockRef.current = 0;
          if (scanTick(next, craft, realDt * 5)) setScanVersion((version) => version + 1);
        }
      }

      hudClock += realDt;
      if (hudClock > 0.07) {
        hudClock = 0;
        setState(next);
        if (modsOn.reentry) setThermal(thermalRef.current);
        if (modsOn.chatterer && !chatterRef.current && next.status === 'flying' && next.altitude > 40) {
          chatterRef.current = true;
          chatterer.playChatter?.('launch');
        }
      }

      if (next.status === 'landed' || next.status === 'crashed') {
        setState(next);
        finish(next);
        return;
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [finish]);

  const telemetryNow = telemetry(state);

  const handleStage = useCallback(() => {
    stateRef.current = nextStage(stateRef.current);
    setState(stateRef.current);
    if (modsOn.chatterer) chatterer.playChatter?.('staging');
  }, [modsOn.chatterer]);

  const handleThrottle = (value) => {
    controls.current.throttle = value;
    setState((prev) => ({ ...prev, throttle: value }));
  };

  const handlePitch = (value) => {
    controls.current.pitch = value;
    controls.current.autoPitch = false;
    setState((prev) => ({ ...prev, pitch: value }));
  };

  const handleChute = () => {
    controls.current.chute = true;
    setState((prev) => ({ ...prev, chuteDeployed: true }));
  };

  useEffect(() => {
    const onKey = (event) => {
      if (event.target instanceof HTMLInputElement) return;
      if (event.code === 'Space') {
        event.preventDefault();
        handleStage();
      } else if (event.key === 'z' || event.key === 'Z') {
        // Z snaps to full throttle, X cuts the engine.
        handleThrottle(1);
      } else if (event.key === 'x' || event.key === 'X') {
        handleThrottle(0);
      } else if (event.key === 'p' || event.key === 'P') {
        handleChute();
      } else if (event.key === 't' || event.key === 'T') {
        setWarp((prev) => WARP_STEPS[(WARP_STEPS.indexOf(prev) + 1) % WARP_STEPS.length]);
      } else if (event.key === 'j' || event.key === 'J') {
        if (modsOn.mechjeb) setMj((prev) => ({ ...prev, open: !prev.open }));
      } else if (event.key === 'v' || event.key === 'V') {
        setIva((prev) => !prev);
      } else if (event.key === 'm' || event.key === 'M') {
        // the simulation keeps running; only the camera view changes
        setMapOpen((prev) => !prev);
      }
    };
    const isSteer = (event) => ['w', 'a', 's', 'd', 'q', 'e'].includes(event.key.toLowerCase());
    const onKeyDown = (event) => {
      if (event.target instanceof HTMLInputElement) return;
      if (isSteer(event)) {
        keysRef.current.add(event.key.toLowerCase());
        event.preventDefault();
      }
      onKey(event);
    };
    const onKeyUp = (event) => {
      keysRef.current.delete(event.key.toLowerCase());
    };
    const onBlur = () => keysRef.current.clear();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [handleStage]);

  const revert = () => {
    const fresh = createFlight(craft);
    stateRef.current = fresh;
    samplesRef.current = [];
    lastSampleRef.current = 0;
    reportedRef.current = false;
    controls.current = {
      throttle: craft.type === 'plane' ? 0 : 1,
      pitch: craft.type === 'plane' ? 0 : 90,
      chute: false,
      warp,
      autoPitch: craft.type === 'rocket',
    };
    setState(fresh);
    setSummary(null);
    setSavedRecording(false);
  };

  const saveTelemetry = () => {
    if (!summary) return;
    onSaveRecording({
      id: `rec-${summary.id}`,
      name: `${craft.name} · ${new Date(summary.at).toLocaleString('en-US')}`,
      craftName: craft.name,
      type: craft.type,
      summary,
      samples: samplesRef.current,
      at: Date.now(),
    });
    setSavedRecording(true);
  };

  const ended = state.status === 'landed' || state.status === 'crashed';
  const prelaunch = state.status === 'prelaunch';

  return (
    <div className="flight-wrap">
      <div className="flight-main">
        <FlightScene
          craft={craft}
          state={state}
          view={iva ? 'iva' : view}
          eva={eva}
          crewName={craft?.crew?.[0]}
          onExitEva={() => setEva(false)}
          thermal={modsOn.reentry ? thermal : null}
          ivaWindow={ivaWindow}
        />

        <FlightCockpit
          onEva={() => setEva((value) => !value)}
          evaActive={eva}
          craft={craft}
          state={state}
          telemetry={telemetryNow}
          ended={ended}
          prelaunch={prelaunch}
          savedRecording={savedRecording}
          warp={warp}
          setWarp={setWarp}
          view={view}
          setView={setView}
          mapOpen={mapOpen}
          setMapOpen={setMapOpen}
          onStage={handleStage}
          onThrottle={handleThrottle}
          onPitch={handlePitch}
          onChute={handleChute}
          onRevert={revert}
          onSaveFlight={saveTelemetry}
          onEndMission={() => finish(stateRef.current)}
          navigate={navigate}
        />

        <div className="mod-hud-cluster">
          {modsOn.mechjeb && (
            <button
              type="button"
              className={`mod-hud-btn${mj.open ? ' active' : ''}`}
              onClick={() => setMj((prev) => ({ ...prev, open: !prev.open }))}
            >
              MECHJEB <span>{mj.status || 'IDLE'}</span>
            </button>
          )}
          {modsOn.freeiva && (
            <button
              type="button"
              className={`mod-hud-btn${iva ? ' active' : ''}`}
              onClick={() => setIva((prev) => !prev)}
            >
              IVA <span>{iva ? 'CABIN' : 'EXTERNAL'}</span>
            </button>
          )}
          {modsOn.chatterer && (
            <button
              type="button"
              className="mod-hud-btn"
              onClick={() => chatterer.playChatter?.('staging')}
            >
              CHATTERER <span>TEST</span>
            </button>
          )}
        </div>

        {modsOn.mechjeb && mj.open && (
          <MechJebPanel
            mj={mj}
            setMj={setMj}
            telemetry={telemetryNow}
            onClose={() => setMj((prev) => ({ ...prev, open: false }))}
          />
        )}

        {modsOn.reentry && thermal.active && <ThermalHud thermal={thermal} />}

        {modsOn.dpai && (
          <button
            type="button"
            className={`mod-hud-btn dpai-arm${dpaiArmed ? ' active' : ''}`}
            onClick={() => setDpaiArmed((value) => !value)}
          >
            DPAI <span>{dpaiArmed ? 'TARGETED' : 'STANDBY'}</span>
          </button>
        )}

        {dockTarget && dockTarget.inRange && (
          <div className="dpai-gauge" aria-label="Docking Port Alignment Indicator">
            <div className="dpai-head">
              <strong>DPAI</strong>
              <span>{dockTarget.target.name.toUpperCase()}</span>
            </div>
            <div className="dpai-dial">
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle cx="60" cy="60" r="46" className="dpai-ring" />
                <circle cx="60" cy="60" r="28" className="dpai-ring" />
                <path d="M60 8v14M60 98v14M8 60h14M98 60h14" className="dpai-tick" />
                {/* pitch needle (vertical offset) */}
                <line
                  x1="60" y1={60 - dockTarget.pitchError * 34}
                  x2="60" y2={60 - dockTarget.pitchError * 34 + 24}
                  className="dpai-needle dpai-pitch"
                />
                {/* yaw needle (horizontal offset) */}
                <line
                  x1={60 + dockTarget.yawError * 34}
                  y1="60"
                  x2={60 + dockTarget.yawError * 34 + 24}
                  y2="60"
                  className="dpai-needle dpai-yaw"
                />
                {/* roll needle rotates about the port axis */}
                <g transform={`rotate(${dpaiDegrees(dockTarget.rollError)} 60 60)`}>
                  <line x1="60" y1="14" x2="60" y2="36" className="dpai-needle dpai-roll" />
                </g>
                <circle cx="60" cy="60" r="4" className={dockTarget.aligned ? 'dpai-dot ok' : 'dpai-dot'} />
              </svg>
            </div>
            <dl className="dpai-read">
              <div>
                <dt>RANGE</dt>
                <dd>{format(dockTarget.range, 1)} m</dd>
              </div>
              <div>
                <dt>CLOSING</dt>
                <dd>{format(dockTarget.closing, 1)} m/s</dd>
              </div>
              <div>
                <dt>LATERAL</dt>
                <dd>{format(dockTarget.lateral, 2)} m/s</dd>
              </div>
              <div>
                <dt>ROLL</dt>
                <dd>{dpaiDegrees(dockTarget.rollError)}°</dd>
              </div>
              <div>
                <dt>PITCH</dt>
                <dd>{dpaiDegrees(dockTarget.pitchError)}°</dd>
              </div>
              <div>
                <dt>YAW</dt>
                <dd>{dpaiDegrees(dockTarget.yawError)}°</dd>
              </div>
            </dl>
            <div className={`dpai-status${dockTarget.aligned ? ' ok' : ''}`}>
              {dockTarget.aligned ? 'ALIGNED · CLEAR TO DOCK' : `WITHIN ${DPAI_RANGE} m · ALIGN NEEDLES`}
            </div>
          </div>
        )}

        {modsOn.freeiva && iva && (
          <div className="iva-panel" aria-label="FreeIVA cabin controls">
            <div className="iva-head">
              <strong>FREEIVA</strong>
              <span>{ivaUnbuckled ? 'FLOATING IN CABIN' : 'SEATED'}</span>
            </div>
            <button
              type="button"
              className={`btn small${ivaUnbuckled ? ' active' : ''}`}
              onClick={() => setIvaUnbuckled((value) => !value)}
            >
              {ivaUnbuckled ? 'RE-BUCKLE SEAT' : 'UNBUCKLE & FLOAT'}
            </button>
            <div className="iva-row">
              <button
                type="button"
                className="btn small"
                disabled={!ivaUnbuckled}
                onClick={() =>
                  setIvaHatch((index) => (index - 1 + ivaModules.length) % ivaModules.length)
                }
              >
                ◀ HATCH
              </button>
              <span className="iva-module">{ivaModules[ivaHatch % ivaModules.length]?.label}</span>
              <button
                type="button"
                className="btn small"
                disabled={!ivaUnbuckled}
                onClick={() => setIvaHatch((index) => (index + 1) % ivaModules.length)}
              >
                HATCH ▶
              </button>
            </div>
            <div className="iva-windows">
              {['FWD', 'PORT', 'STBD', 'AFT'].map((label, index) => (
                <button
                  key={label}
                  type="button"
                  className={`btn small${ivaWindow === index ? ' active' : ''}`}
                  disabled={!ivaUnbuckled && index !== 0}
                  onClick={() => setIvaWindow(index)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button type="button" className="btn small ghost" onClick={() => setIva(false)}>
              LEAVE IVA
            </button>
          </div>
        )}

        {modsOn.scansat && (
          <div className="scansat-chip">
            SCANsat{' '}
            {hasScanner(craft)
              ? `KERBIN ${Math.round(scanCoverage('kerbin') * 100)}%`
              : 'NO SCANNER'}
          </div>
        )}
      </div>

      {summary && (
        <div className="modal">
          <div className="modal-card summary-card">
            <span className="eyebrow">{summary.outcome === 'crashed' ? 'Vehicle lost' : 'Flight complete'}</span>
            <h2>{craft.name}</h2>
            <div className="summary-grid">
              <div>
                <p>Max altitude</p>
                <strong>{altitudeLabel(summary.maxAltitude)}</strong>
              </div>
              <div>
                <p>Max speed</p>
                <strong>{format(summary.maxSpeed)} m/s</strong>
              </div>
              <div>
                <p>Downrange</p>
                <strong>{altitudeLabel(summary.downrange)}</strong>
              </div>
              <div>
                <p>Duration</p>
                <strong>
                  {Math.floor(summary.duration / 60)}:{String(summary.duration % 60).padStart(2, '0')}
                </strong>
              </div>
              <div>
                <p>Stages flown</p>
                <strong>{summary.stages}</strong>
              </div>
              <div>
                <p>Orbit</p>
                <strong className={summary.reachedOrbit ? 'accent' : ''}>
                  {summary.reachedOrbit ? 'Achieved' : 'Not reached'}
                </strong>
              </div>
            </div>
            <p className="sub">
              {summary.outcome === 'crashed'
                ? 'The vehicle was destroyed on impact. Revert or design a gentler descent with parachutes.'
                : 'Crew and telemetry recovered. Contract progress has been saved to this browser.'}
            </p>
            <div className="modal-actions">
              <button className="btn ghost" onClick={saveTelemetry} disabled={savedRecording}>
                <Save size={14} /> {savedRecording ? 'Telemetry saved' : 'Save telemetry'}
              </button>
              <button className="btn" onClick={revert}>
                <RotateCcw size={14} /> Fly again
              </button>
              <button className="btn accent" onClick={() => navigate('/ksc')}>
                Back to KSC
              </button>
            </div>
          </div>
        </div>
      )}

      {mapOpen && (
        <MapView
          state={state}
          targetId={targetId}
          onTarget={setTargetId}
          onBack={() => setMapOpen(false)}
          scanVersion={scanVersion}
        />
      )}
    </div>
  );
}
