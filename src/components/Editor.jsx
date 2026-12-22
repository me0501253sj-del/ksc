import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Crosshair,
  Eye,
  Flag,
  GripVertical,
  Layers,
  Minus,
  Plus,
  Redo2,
  Rocket,
  Save,
  Search,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { createHangarScene } from '../lib/hangarScene.js';
import { openMods } from '../lib/mods.js';
import {
  G0,
  addRadialPart,
  addStackPart,
  computeStats,
  emptyCraft,
  removePart,
  renameCraft,
  validateCraft,
} from '../lib/craft.js';
import { PARTS, getPart, partsForCategory } from '../data/parts.js';
import { unlockedParts } from '../data/tech.js';
import { DEFAULT_FLAG } from '../lib/storage.js';
import { STOCK_CRAFTS, stockCraftCopy } from '../data/stockCrafts.js';
import { raceProfileOf } from '../data/motorsport.js';
import '../hangar.css';

const TABS = [
  { id: 'pods', label: 'PODS', cats: ['pods', 'cockpits'] },
  { id: 'tanks', label: 'TANKS', cats: ['tanks', 'fuselages'] },
  { id: 'engines', label: 'ENGINES', cats: ['engines', 'srbs', 'jetengines'] },
  { id: 'struct', label: 'STRUCT', cats: ['structure', 'decouplers'] },
  { id: 'aero', label: 'AERO', cats: ['aero', 'wings', 'intakes', 'parachutes'] },
  { id: 'ground', label: 'GROUND', cats: ['utility'] },
  { id: 'rovers', label: 'ROVERS', cats: ['rovers', 'gear'] },
  { id: 'race', label: 'RACE', cats: ['motorsport'] },
  { id: 'sci', label: 'SCI', cats: ['science'] },
];

const SYMMETRY = [1, 2, 3, 4, 6, 8];
const SNAPS = [
  { id: 15, label: '15°' },
  { id: 0, label: 'FREE' },
];
const GIZMOS = [
  { id: 'place', label: 'PLACE' },
  { id: 'offset', label: 'OFFSET' },
  { id: 'rotate', label: 'ROTATE' },
];
const FLAGS = [
  { id: 'kerbin', name: 'Kerbin Roundel', color: '#2f6fb0', accent: '#f0c936' },
  { id: 'ksc', name: 'KSC Pennant', color: '#c23b2f', accent: '#e6edf3' },
  { id: 'mun', name: 'Mun Program', color: '#6b7280', accent: '#d8dee2' },
  { id: 'jool', name: 'Jool Expedition', color: '#3f8f4a', accent: '#f0c936' },
  { id: 'duna', name: 'Duna Survey', color: '#a5521c', accent: '#f2e2c4' },
];

const WALK_KEYS = [
  ['WASD', 'WALK'],
  ['SHIFT', 'SPRINT'],
  ['SPACE', 'JUMP'],
  ['G', 'WAVE'],
  ['E', 'INSPECT'],
  ['B', 'BOARD'],
  ['F', 'LIFT'],
  ['SCROLL', 'ZOOM'],
  ['ESC', 'EXIT'],
];

const fmt = (value, digits = 1) => (Number.isFinite(value) ? value.toFixed(digits) : '0.0');

function partStats(def) {
  const bits = [];
  if (def.dryMass) bits.push(`${fmt(def.dryMass, 2)} t`);
  if (def.thrust) bits.push(`${def.thrust} kN`);
  if (def.resources?.LiquidFuel) bits.push(`${def.resources.LiquidFuel} LF`);
  if (def.resources?.SolidFuel) bits.push(`${def.resources.SolidFuel} SF`);
  if (def.crew) bits.push(`${def.crew} crew`);
  if (def.span) bits.push(`${def.span} m span`);
  return bits.join(' · ');
}

function PartGlyph({ tab }) {
  const common = { width: 26, height: 26, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6 };
  if (tab === 'pods') return <svg {...common}><path d="M12 3c3 2 4.5 5 4.5 9v6h-9v-6C7.5 8 9 5 12 3Z" /><path d="M9 18h6" /></svg>;
  if (tab === 'tanks') return <svg {...common}><rect x="8" y="3" width="8" height="18" rx="2" /><path d="M8 9h8M8 15h8" /></svg>;
  if (tab === 'engines') return <svg {...common}><path d="M9 3h6v8l3 7H6l3-7V3Z" /></svg>;
  if (tab === 'struct') return <svg {...common}><rect x="4" y="9" width="16" height="6" rx="1" /><path d="M8 9V6M16 9V6M8 18v-3M16 18v-3" /></svg>;
  if (tab === 'aero') return <svg {...common}><path d="M3 12h18M12 6l4 6-4 6-4-6 4-6Z" /></svg>;
  if (tab === 'ground') return <svg {...common}><path d="M4 18h16M6 18V9h5v9M13 18v-5h5v5" /></svg>;
  if (tab === 'rovers') return <svg {...common}><circle cx="7" cy="16" r="3" /><circle cx="17" cy="16" r="3" /><path d="M7 16h10M9 13V9h6v4" /></svg>;
  if (tab === 'race') return <svg {...common}><path d="M3 16h18" /><path d="M6 16V12h5l2-3h4v7" /><circle cx="7.5" cy="18" r="2" /><circle cx="17" cy="18" r="2" /><path d="M4 9h5" /></svg>;
  return <svg {...common}><path d="M5 18V8l7-4 7 4v10" /><circle cx="12" cy="12" r="2.4" /></svg>;
}

export default function Editor({ type = 'rocket', crafts = [], settings = {}, onSave, onDelete, onLaunch, navigate }) {
  const [mode, setMode] = useState(type === 'plane' ? 'sph' : 'vab');
  const [craft, setCraft] = useState(() => {
    const existing = crafts.find((entry) => entry.type === type);
    return existing ? { ...existing } : emptyCraft(type, type === 'plane' ? 'Untitled Spaceplane' : 'Untitled Vessel');
  });
  const [tab, setTab] = useState(type === 'plane' ? 'tanks' : 'pods');
  const [query, setQuery] = useState('');
  const [selectedUid, setSelectedUid] = useState(null);
  const [pendingPart, setPendingPart] = useState(null);
  const [overlays, setOverlays] = useState({ com: true, cot: false, col: false });
  const [snap, setSnap] = useState(15);
  const [gizmo, setGizmo] = useState('place');
  const [symmetry, setSymmetry] = useState(type === 'plane' ? 2 : 1);
  const [walking, setWalking] = useState(false);
  const [lifting, setLifting] = useState(false);
  const [message, setMessage] = useState('');
  const [inspect, setInspect] = useState(null);
  const [loadOpen, setLoadOpen] = useState(false);
  const [flagOpen, setFlagOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [histVersion, setHistVersion] = useState(0);

  const containerRef = useRef(null);
  const sceneRef = useRef(null);
  const pendingRef = useRef(null);
  const undoRef = useRef([]);
  const redoRef = useRef([]);

  const stats = useMemo(() => computeStats(craft), [craft]);
  const validation = useMemo(() => validateCraft(craft), [craft]);
  const unlocked = useMemo(
    () => (settings.mode === 'sandbox' ? null : unlockedParts(settings.researched)),
    [settings.mode, settings.researched],
  );

  const visibleParts = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (term) {
      return PARTS.filter(
        (def) => def.name.toLowerCase().includes(term) || (def.short || '').toLowerCase().includes(term),
      ).slice(0, 40);
    }
    const activeTab = TABS.find((entry) => entry.id === tab);
    return activeTab.cats.flatMap((cat) => partsForCategory(cat));
  }, [tab, query]);

  const hostPart =
    craft.parts.find((entry) => entry.uid === selectedUid) ||
    craft.parts.filter((entry) => !entry.attachUid).slice(-1)[0] ||
    null;

  const mutate = useCallback((next, note) => {
    setCraft((current) => {
      undoRef.current = [...undoRef.current.slice(-40), current];
      redoRef.current = [];
      return next;
    });
    setHistVersion((version) => version + 1);
    setDirty(true);
    if (note) setMessage(note);
  }, []);

  /* ------------------------------- scene wiring ------------------------------ */
  useEffect(() => {
    const scene = createHangarScene({
      container: containerRef.current,
      quality: settings?.graphicsQuality || 'high',
      onSelectPart: (uid) => setSelectedUid(uid),
      onNodeClick: () => {
        const def = pendingRef.current;
        if (!def) {
          setMessage('Pick a part in the palette, then click a glowing node to attach it.');
          return;
        }
        setCraft((current) => {
          undoRef.current = [...undoRef.current.slice(-40), current];
          redoRef.current = [];
          return addStackPart(current, def.id);
        });
        setDirty(true);
        setMessage(`${def.name} snapped to the stack node.`);
      },
      onWalkExit: () => setWalking(false),
      onInspect: () => {
        setInspect({
          title: craft.name,
          subtitle: mode === 'vab' ? 'Vehicle Assembly Building' : 'Spaceplane Hangar',
          lines: [
            ['Parts', `${stats.partCount}`],
            ['Wet mass', `${fmt(stats.mass, 2)} t`],
            ['Total Δv', `${Math.round(stats.totalDeltaV)} m/s`],
            ['Stages', `${stats.stages.length}`],
          ],
        });
      },
    });
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sceneRef.current?.setCraft(craft);
  }, [craft]);

  useEffect(() => {
    sceneRef.current?.setMode(mode);
  }, [mode]);

  useEffect(() => {
    sceneRef.current?.setOverlays(overlays);
  }, [overlays]);

  useEffect(() => {
    sceneRef.current?.setSelectedUid(selectedUid);
  }, [selectedUid]);

  useEffect(() => {
    pendingRef.current = pendingPart;
  }, [pendingPart]);

  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(''), 3600);
    return () => clearTimeout(timer);
  }, [message]);

  /* --------------------------------- actions -------------------------------- */
  // Drag-and-drop free placement: the palette card carries the part id, the
  // hangar canvas decides where it lands (stack node near the axis, otherwise
  // a surface attach offset from the cursor with the active symmetry).
  const [dragGhost, setDragGhost] = useState(null);

  const handleDropPart = (def, event) => {
    event.preventDefault();
    setDragGhost(null);
    if (!def) return;
    if (unlocked && !unlocked.has(def.id)) {
      setMessage(`${def.name} is still locked — research it in R&D.`);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const nx = rect.width ? ((event.clientX - rect.left) / rect.width) * 2 - 1 : 0;
    const ny = rect.height ? ((event.clientY - rect.top) / rect.height) * 2 - 1 : 0;
    setPendingPart(def);
    const host = hostPart || stackParts(craft)[0];
    if (def.nodes?.radial && !host) {
      setMessage('Add a stack part first so radial parts have a host.');
      return;
    }
    // Dropped close to the vessel axis: stack it. Off to the side: surface attach.
    if (host && Math.abs(nx) > 0.16) {
      const next = addRadialPart(craft, def.id, host.uid, {
        symmetry: symmetry > 1 ? symmetry : 1,
        offsetX: Math.abs(nx) * 0.85,
        offsetY: -ny * 0.6,
      });
      mutate(next, `${def.name} surface-attached at the drop point.`);
      return;
    }
    setCraft((current) => {
      undoRef.current = [...undoRef.current.slice(-40), current];
      redoRef.current = [];
      return addStackPart(current, def.id);
    });
    setDirty(true);
    setMessage(`${def.name} dropped onto the stack node.`);
  };

  const handleAdd = (def) => {
    if (unlocked && !unlocked.has(def.id)) {
      setMessage(`${def.name} is still locked — research it in R&D.`);
      return;
    }
    setPendingPart(def);
    if (def.nodes?.radial) {
      if (!hostPart) {
        setMessage('Add a stack part first so radial parts have a host.');
        return;
      }
      if (mode === 'sph' || craft.type === 'plane') {
        let next = craft;
        for (const side of ['left', 'right']) {
          next = addRadialPart(next, def.id, hostPart.uid, { side, symmetry: 1 });
        }
        mutate(next, `${def.name} mirrored onto both wings.`);
        return;
      }
      const next = addRadialPart(craft, def.id, hostPart.uid, {
        symmetry: symmetry,
        offsetX: gizmo === 'offset' ? 0.35 : 0,
      });
      mutate(next, `${def.name} attached ×${symmetry}.`);
      return;
    }
    mutate(addStackPart(craft, def.id), `${def.name} added to the stack.`);
  };

  const handleMode = (nextMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    const nextType = nextMode === 'vab' ? 'rocket' : 'plane';
    if (craft.type !== nextType) {
      const existing = crafts.find((entry) => entry.type === nextType);
      const next = existing ? { ...existing } : emptyCraft(nextType, nextType === 'plane' ? 'Untitled Spaceplane' : 'Untitled Vessel');
      setCraft(next);
      setSelectedUid(null);
      setDirty(false);
      setMessage(nextMode === 'vab' ? 'VAB: vertical assembly, pad below the vessel.' : 'SPH: horizontal assembly facing the hangar doors.');
    }
  };

  const handleUndo = () => {
    if (undoRef.current.length === 0) {
      setMessage('Nothing to undo.');
      return;
    }
    const previous = undoRef.current[undoRef.current.length - 1];
    undoRef.current = undoRef.current.slice(0, -1);
    redoRef.current = [...redoRef.current, craft];
    setCraft(previous);
    setHistVersion((version) => version + 1);
    setMessage('Undo.');
  };

  const handleRedo = () => {
    if (redoRef.current.length === 0) {
      setMessage('Nothing to redo.');
      return;
    }
    const next = redoRef.current[redoRef.current.length - 1];
    redoRef.current = redoRef.current.slice(0, -1);
    undoRef.current = [...undoRef.current, craft];
    setCraft(next);
    setHistVersion((version) => version + 1);
    setMessage('Redo.');
  };

  const handleAutoStage = () => {
    const count = stats.stages.length;
    if (count < 2) {
      setMessage('Auto-stage needs at least two stages.');
      return;
    }
    // Sequential bottom-to-top staging: boosters first, then liquid stages in
    // build order (ordered[0] fires first) so every stage fires in turn.
    const order = stats.stages
      .map((stage, index) => ({ index, solids: stage.hasSolids ? 1 : 0 }))
      .sort((a, b) => b.solids - a.solids || a.index - b.index)
      .map((entry) => entry.index);
    mutate(
      { ...craft, stageOrder: order },
      'Auto-staged: stages fire sequentially, boosters before liquid cores.',
    );
  };

  const moveStage = (from, to) => {
    const count = stats.stages.length;
    if (to < 0 || to >= count || from === to) return;
    const current = craft.stageOrder && craft.stageOrder.length === count
      ? [...craft.stageOrder]
      : stats.stages.map((_, index) => index);
    const [moved] = current.splice(from, 1);
    current.splice(to, 0, moved);
    mutate({ ...craft, stageOrder: current }, `Stage moved to position ${to}.`);
  };

  const handleSave = () => {
    const saved = onSave(craft);
    setCraft(saved);
    setDirty(false);
    setMessage(`Saved “${saved.name}”.`);
  };

  const handleLaunch = () => {
    if (!validation.ok) {
      setMessage(validation.problems.join(' '));
      return;
    }
    const saved = onSave(craft);
    setCraft(saved);
    setDirty(false);
    const car = raceProfileOf(craft.parts);
    if (car) {
      setMessage(`Rolling “${saved.name}” onto the Race Circuit grid…`);
      onLaunch(saved, 'circuit');
      return;
    }
    setMessage(mode === 'vab' ? 'Rolling out to the Launchpad…' : 'Towing to the Runway…');
    onLaunch(saved, mode === 'sph' ? 'runway' : 'launchpad');
  };

  const handleClear = () => {
    mutate(emptyCraft(craft.type, craft.name), 'Hangar floor cleared.');
    setSelectedUid(null);
    setPendingPart(null);
  };

  const handleWalk = () => {
    if (walking) {
      sceneRef.current?.stopWalk();
      setWalking(false);
      return;
    }
    sceneRef.current?.startWalk();
    setWalking(true);
  };

  const handleFlag = (flag) => {
    mutate({ ...craft, flag: { id: flag.id, name: flag.name, color: flag.color, accent: flag.accent } }, `Flag set to ${flag.name}.`);
    setFlagOpen(false);
  };

  const activeFlag = craft.flag || DEFAULT_FLAG;

  const stageRows = useMemo(
    () =>
      stats.stages.map((stage, index) => {
        const engines = stage.engines
          .map((uid) => getPart(craft.parts.find((part) => part.uid === uid)?.partId))
          .filter(Boolean);
        const thrustVac = engines.reduce((sum, def) => sum + (def.thrustVac ?? (def.thrust || 0) * 1.18), 0);
        const burn = stage.thrust > 0 && stage.fuel > 0 ? (stage.fuel * (stage.isp || 300) * G0) / stage.thrust : 0;
        return {
          ...stage,
          label: index,
          thrustVac,
          twrVac: stage.ignitionMass > 0 ? thrustVac / (stage.ignitionMass * G0) : 0,
          burn,
        };
      }),
    [stats.stages, craft.parts],
  );

  const hasGear = craft.parts.some((part) => getPart(part.partId)?.category === 'gear');
  const hasIntake = craft.parts.some((part) => getPart(part.partId)?.category === 'intakes');
  const hasJet = craft.parts.some((part) => getPart(part.partId)?.category === 'jetengines');
  const warnings = [];
  if (stageRows.some((stage) => stage.thrust > 0 && stage.twr < 1)) warnings.push('Liftoff TWR below 1.00 — this stack cannot leave the pad.');
  if (!stats.hasParachute && !hasGear) warnings.push('No parachute or landing gear attached — the crew cannot come home softly.');
  if (hasJet && !hasIntake) warnings.push('Jet engine fitted without an intake — air-breathing thrust will be zero.');

  const selectedDef = selectedUid ? getPart(craft.parts.find((part) => part.uid === selectedUid)?.partId) : null;

  return (
    <div className="hg-root">
      <div
        className={`hg-canvas ${dragGhost ? 'is-drop-target' : ''}`}
        ref={containerRef}
        onDragOver={(event) => {
          if (!dragGhost) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
          setDragGhost((ghost) => (ghost ? { ...ghost, x: event.clientX, y: event.clientY } : ghost));
        }}
        onDragLeave={() => setDragGhost(null)}
        onDrop={(event) => handleDropPart(dragGhost?.def, event)}
      />
      {dragGhost && (
        <div className="hg-drag-ghost" style={{ left: dragGhost.x, top: dragGhost.y }}>
          {dragGhost.def.short || dragGhost.def.name}
        </div>
      )}

      {/* ------------------------------- top bar ------------------------------ */}
      <header className="hg-top">
        <div className="hg-top-group">
          <button type="button" className="hg-btn hg-flag" onClick={() => setFlagOpen((open) => !open)}>
            <span className="hg-flag-chip" style={{ background: activeFlag.color, borderColor: activeFlag.accent }} />
            <Flag size={13} /> FLAG
          </button>
          <div className="hg-seg">
            <button type="button" className={mode === 'vab' ? 'is-on' : ''} onClick={() => handleMode('vab')}>VAB</button>
            <button type="button" className={mode === 'sph' ? 'is-on' : ''} onClick={() => handleMode('sph')}>SPH</button>
          </div>
          <div className="hg-seg hg-overlays">
            <span className="hg-seg-label">OVERLAYS</span>
            <button type="button" className={overlays.com ? 'is-on hg-com' : 'hg-com'} onClick={() => setOverlays((o) => ({ ...o, com: !o.com }))}>
              <Eye size={12} /> COM
            </button>
            <button type="button" className={overlays.cot ? 'is-on hg-cot' : 'hg-cot'} onClick={() => setOverlays((o) => ({ ...o, cot: !o.cot }))}>
              <Crosshair size={12} /> COT
            </button>
            <button type="button" className={overlays.col ? 'is-on hg-col' : 'hg-col'} onClick={() => setOverlays((o) => ({ ...o, col: !o.col }))}>
              <Layers size={12} /> COL
            </button>
          </div>
        </div>

        <div className="hg-top-group">
          <div className="hg-seg">
            {SNAPS.map((entry) => (
              <button key={entry.id} type="button" className={snap === entry.id ? 'is-on' : ''} onClick={() => setSnap(entry.id)}>
                {entry.label}
              </button>
            ))}
          </div>
          <div className="hg-seg">
            {GIZMOS.map((entry) => (
              <button key={entry.id} type="button" className={gizmo === entry.id ? 'is-on' : ''} onClick={() => setGizmo(entry.id)}>
                {entry.label}
              </button>
            ))}
          </div>
          <div className="hg-seg">
            <button type="button" onClick={handleUndo} title="Undo"><Undo2 size={13} /></button>
            <button type="button" onClick={handleRedo} title="Redo"><Redo2 size={13} /></button>
          </div>
          <div className="hg-seg hg-sym">
            <span className="hg-seg-label">SYM</span>
            {SYMMETRY.map((value) => (
              <button key={value} type="button" className={symmetry === value ? 'is-on' : ''} onClick={() => setSymmetry(value)}>
                {value}X
              </button>
            ))}
          </div>
        </div>

        <div className="hg-top-group hg-top-right">
          <button type="button" className="hg-btn" onClick={handleAutoStage}>AUTO-STAGE</button>
          <button type="button" className="hg-btn" onClick={handleClear}><Trash2 size={12} /> CLEAR</button>
          <button type="button" className="hg-btn" onClick={handleSave}><Save size={12} /> SAVE</button>
          <button type="button" className="hg-btn" onClick={() => setLoadOpen(true)}><Upload size={12} /> LOAD</button>
          <button type="button" className="hg-btn" onClick={() => navigate?.('/windtunnel')}>WIND TUNNEL</button>
          <button type="button" className={`hg-btn hg-walk ${walking ? 'is-on' : ''}`} onClick={handleWalk}>
            WALK AS KERBAL
          </button>
          <button type="button" className="hg-launch" onClick={handleLaunch}>
            <Rocket size={15} /> LAUNCH
            <span className="hg-launch-sub">
              {raceProfileOf(craft.parts) ? 'TO CIRCUIT' : mode === 'vab' ? 'TO PAD' : 'TO RUNWAY'}
            </span>
          </button>
        </div>
      </header>

      {flagOpen && (
        <div className="hg-flag-pop">
          <div className="hg-pop-head">
            <strong>AGENCY FLAG</strong>
            <button type="button" onClick={() => setFlagOpen(false)}><X size={13} /></button>
          </div>
          {FLAGS.map((flag) => (
            <button key={flag.id} type="button" className="hg-flag-row" onClick={() => handleFlag(flag)}>
              <span className="hg-flag-chip" style={{ background: flag.color, borderColor: flag.accent }} />
              {flag.name}
            </button>
          ))}
        </div>
      )}

      {/* ---------------------------- left palette ---------------------------- */}
      <aside className="hg-left">
        <div className="hg-left-head">
          <button type="button" className="hg-back" onClick={() => navigate('/ksc')}>
            <ArrowLeft size={14} /> KSC
          </button>
          <button type="button" className="hg-back hg-mods" onClick={openMods} title="KSP Mod Manager">
            <Layers size={13} /> MODS
          </button>
          <input
            className="hg-name"
            value={craft.name}
            onChange={(event) => {
              setCraft((current) => renameCraft(current, event.target.value));
              setDirty(true);
            }}
            aria-label="Vessel name"
          />
        </div>

        <div className="hg-search">
          <Search size={13} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search parts…"
            aria-label="Search parts"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={12} /></button>
          )}
        </div>

        <div className="hg-tabs">
          {TABS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={tab === entry.id && !query ? 'is-on' : ''}
              onClick={() => {
                setTab(entry.id);
                setQuery('');
              }}
            >
              <PartGlyph tab={entry.id} />
              <span>{entry.label}</span>
            </button>
          ))}
        </div>

        <div className="hg-parts">
          {visibleParts.length === 0 && <p className="hg-empty">No parts match that search.</p>}
          {visibleParts.map((def) => {
            const locked = unlocked ? !unlocked.has(def.id) : false;
            return (
              <button
                key={def.id}
                type="button"
                draggable={!locked}
                className={`hg-part ${pendingPart?.id === def.id ? 'is-pending' : ''} ${locked ? 'is-locked' : ''} ${dragGhost?.def?.id === def.id ? 'is-dragging' : ''}`}
                onClick={() => handleAdd(def)}
                onDragStart={(event) => {
                  if (locked) return;
                  event.dataTransfer.effectAllowed = 'copy';
                  event.dataTransfer.setData('text/plain', def.id);
                  setDragGhost({ def, x: event.clientX, y: event.clientY });
                }}
                onDragEnd={() => setDragGhost(null)}
                title={def.description}
              >
                <span className="hg-part-icon"><PartGlyph tab={TABS.find((entry) => entry.cats.includes(def.category))?.id || 'struct'} /></span>
                <span className="hg-part-body">
                  <strong>{def.short || def.name}</strong>
                  <small>{partStats(def)}</small>
                </span>
                <span className="hg-part-add"><Plus size={13} /></span>
              </button>
            );
          })}
        </div>

        <div className="hg-left-foot">
          <span>{stats.partCount} parts</span>
          <span>{selectedDef ? selectedDef.short : hostPart ? 'Stack node' : 'Empty'}</span>
          <button type="button" onClick={() => { if (selectedUid) mutate(removePart(craft, selectedUid), 'Part removed.'); setSelectedUid(null); }}>
            <Minus size={12} /> REMOVE
          </button>
        </div>
      </aside>

      {/* ---------------------------- right column ---------------------------- */}
      <aside className="hg-right">
        <section className="hg-card">
          <div className="hg-card-head">
            <strong>STAGING</strong>
            <span>{stats.stages.length} stages</span>
          </div>
          <div className="hg-stages">
            {stageRows.length === 0 && <p className="hg-empty">Add parts to build a staging stack.</p>}
            {stageRows.map((stage, index) => (
              <div
                key={stage.index}
                className="hg-stage"
                draggable
                onDragStart={(event) => event.dataTransfer.setData('text/plain', String(index))}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  const from = Number(event.dataTransfer.getData('text/plain'));
                  moveStage(from, index);
                }}
              >
                <span className="hg-grip"><GripVertical size={13} /></span>
                <div className="hg-stage-body">
                  <strong>STAGE {index}</strong>
                  <small>
                    {stage.engineCount > 0 ? `${stage.engineCount} engine${stage.engineCount > 1 ? 's' : ''}` : 'no engine'}
                    {stage.fuel > 0 ? ` · ${fmt(stage.fuel, 2)} t fuel` : ''}
                  </small>
                </div>
                <div className="hg-stage-btns">
                  <button type="button" onClick={() => moveStage(index, index - 1)} aria-label="Move stage up"><Plus size={11} /></button>
                  <button type="button" onClick={() => moveStage(index, index + 1)} aria-label="Move stage down"><Minus size={11} /></button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="hg-card hg-report">
          <div className="hg-card-head">
            <strong>ENGINEER'S REPORT</strong>
            <span>{validation.ok ? 'flight ready' : 'check warnings'}</span>
          </div>
          <div className="hg-metrics">
            <div><small>PARTS</small><strong>{stats.partCount}</strong></div>
            <div><small>WET MASS</small><strong>{fmt(stats.mass, 2)}<em>t</em></strong></div>
            <div><small>DRY MASS</small><strong>{fmt(stats.dryMass, 2)}<em>t</em></strong></div>
            <div><small>TOTAL ΔV</small><strong>{Math.round(stats.totalDeltaV)}<em>m/s</em></strong></div>
          </div>

          <table className="hg-table">
            <thead>
              <tr><th>STAGE</th><th>BURN</th><th>TWR SL</th><th>TWR VAC</th></tr>
            </thead>
            <tbody>
              {stageRows.map((stage, index) => (
                <tr key={stage.index}>
                  <td>{index}</td>
                  <td>{stage.burn > 0 ? `${Math.round(stage.burn)}s` : '—'}</td>
                  <td className={stage.thrust > 0 && stage.twr < 1 ? 'is-bad' : ''}>{stage.thrust > 0 ? fmt(stage.twr, 2) : '—'}</td>
                  <td>{stage.thrust > 0 ? fmt(stage.twrVac, 2) : '—'}</td>
                </tr>
              ))}
              {stageRows.length === 0 && (
                <tr><td colSpan={4} className="hg-table-empty">No stages yet</td></tr>
              )}
            </tbody>
          </table>

          {warnings.length > 0 && (
            <div className="hg-warnings">
              {warnings.map((warning) => (
                <span key={warning} className="hg-warn">⚠ {warning}</span>
              ))}
            </div>
          )}
          {validation.problems?.length > 0 && (
            <div className="hg-warnings">
              {validation.problems.map((problem) => (
                <span key={problem} className="hg-warn">⚠ {problem}</span>
              ))}
            </div>
          )}
          {warnings.length === 0 && validation.ok && stats.partCount > 0 && (
            <span className="hg-good">✓ Engineer approves this design.</span>
          )}
        </section>
      </aside>

      {/* ------------------------------- overlays ----------------------------- */}
      {selectedDef && (
        <div className="hg-selcard">
          <strong>{selectedDef.name}</strong>
          <span>{partStats(selectedDef) || selectedDef.category}</span>
          <div className="hg-scale-row">
            <span>TWEAKSCALE</span>
            {[0.625, 1, 1.5, 2].map((value) => {
              const current = craft.parts.find((part) => part.uid === selectedUid)?.scale || 1;
              return (
                <button
                  key={value}
                  type="button"
                  className={current === value ? 'active' : ''}
                  onClick={() =>
                    mutate(
                      {
                        ...craft,
                        parts: craft.parts.map((part) =>
                          part.uid === selectedUid ? { ...part, scale: value } : part,
                        ),
                      },
                      `TweakScale ${value}× on ${selectedDef.short}.`,
                    )
                  }
                >
                  {value}×
                </button>
              );
            })}
          </div>
          <div className="hg-selcard-btns">
            <button type="button" onClick={() => mutate(removePart(craft, selectedUid), 'Part removed.')}>REMOVE</button>
            <button type="button" onClick={() => setSelectedUid(null)}>CLOSE</button>
          </div>
        </div>
      )}

      {walking && (
        <div className="hg-walkhud">
          <div className="hg-walkhud-head">
            <strong>CONTROLLING GENE KERMAN</strong>
            <button type="button" onClick={handleWalk}>EXIT WALK</button>
          </div>
          <div className="hg-walkhud-keys">
            {WALK_KEYS.map(([key, label]) => (
              <span key={key}><kbd>{key}</kbd>{label}</span>
            ))}
          </div>
        </div>
      )}

      {inspect && (
        <div className="hg-inspect">
          <div className="hg-pop-head">
            <strong>{inspect.title}</strong>
            <button type="button" onClick={() => setInspect(null)}><X size={13} /></button>
          </div>
          <small>{inspect.subtitle}</small>
          <dl>
            {inspect.lines.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
        </div>
      )}

      {loadOpen && (
        <div className="hg-modal" role="dialog">
          <div className="hg-modal-box">
            <div className="hg-pop-head">
              <strong>LOAD VESSEL</strong>
              <button type="button" onClick={() => setLoadOpen(false)}><X size={14} /></button>
            </div>
            <div className="hg-modal-list">
              <p className="hg-modal-section">STOCK CRAFTS</p>
              {STOCK_CRAFTS.map((preset) => (
                <div key={preset.id} className="hg-modal-row">
                  <button
                    type="button"
                    className="hg-modal-load hg-stock"
                    onClick={() => {
                      const loaded = stockCraftCopy(preset);
                      setCraft(loaded);
                      setSelectedUid(null);
                      setDirty(true);
                      setLoadOpen(false);
                      setMessage(`Loaded stock craft “${preset.name}” — ${preset.launchSite === 'circuit' ? 'launches to the Race Circuit' : preset.launchSite === 'grounds' ? 'drives on the KSC grounds' : 'launches from the Runway'}.`);
                    }}
                  >
                    <strong>{preset.name}</strong>
                    <small>{preset.role} · {preset.stats.parts} parts · {preset.spec}</small>
                  </button>
                </div>
              ))}
              <p className="hg-modal-section">SAVED {craft.type === 'plane' ? 'SPACEPLANES' : craft.type === 'car' ? 'RACE CARS' : 'ROCKETS'}</p>
              {crafts.filter((entry) => entry.type === craft.type).length === 0 && <p className="hg-empty">No saved {craft.type === 'plane' ? 'spaceplanes' : craft.type === 'car' ? 'race cars' : 'rockets'} yet.</p>}
              {crafts
                .filter((entry) => entry.type === craft.type)
                .map((entry) => (
                  <div key={entry.id} className="hg-modal-row">
                    <button
                      type="button"
                      className="hg-modal-load"
                      onClick={() => {
                        setCraft({ ...entry });
                        setSelectedUid(null);
                        setDirty(false);
                        setLoadOpen(false);
                        setMessage(`Loaded “${entry.name}”.`);
                      }}
                    >
                      <strong>{entry.name}</strong>
                      <small>{entry.parts.length} parts</small>
                    </button>
                    <button
                      type="button"
                      className="hg-modal-del"
                      onClick={() => {
                        onDelete(entry.id);
                        setMessage(`Deleted “${entry.name}”.`);
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {message && <div className="hg-toast">{message}</div>}
      {dirty && <span className="hg-dirty">unsaved</span>}
      {lifting && <span className="hg-lift">carrying {selectedDef?.short || 'part'} — F to set down</span>}
    </div>
  );
}
