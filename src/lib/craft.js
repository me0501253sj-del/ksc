import { getPart, resourceMass } from '../data/parts.js';

export const G0 = 9.80665;

let counter = 0;
export function newUid() {
  counter += 1;
  return `p${Date.now().toString(36)}${counter.toString(36)}${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

const ENGINE_CATEGORIES = new Set(['engines', 'srbs', 'jetengines']);
const FUEL_CATEGORIES = new Set(['tanks', 'fuselages', 'srbs']);

export const isEngine = (def) => !!def && ENGINE_CATEGORIES.has(def.category);
export const holdsFuel = (def) => !!def && FUEL_CATEGORIES.has(def.category);

export function makePart(partId, extra = {}) {
  const def = getPart(partId);
  if (!def) throw new Error(`Unknown part: ${partId}`);
  return { uid: newUid(), partId, ...extra };
}

export function emptyCraft(type = 'rocket', name) {
  return {
    id: newUid(),
    name: name || (type === 'plane' ? 'Untitled Spaceplane' : 'Untitled Rocket'),
    type,
    parts: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

export const stackParts = (craft) => craft.parts.filter((p) => !p.attachUid);
export const radialParts = (craft) => craft.parts.filter((p) => p.attachUid);

export function addStackPart(craft, partId) {
  const def = getPart(partId);
  if (!def) return craft;
  return touch({ ...craft, parts: [...craft.parts, makePart(partId)] });
}

export function addRadialPart(craft, partId, attachUid, options = {}) {
  const def = getPart(partId);
  if (!def) return craft;
  const { symmetry = 1, side = null, angle = 0, offsetY = 0, offsetX = 0 } = options;
  const added = [];
  for (let i = 0; i < Math.max(1, symmetry); i += 1) {
    const spread = symmetry > 1 ? (Math.PI * 2 * i) / symmetry : 0;
    added.push(
      makePart(partId, {
        attachUid,
        angle: angle + spread,
        side,
        offsetY,
        offsetX,
      }),
    );
  }
  return touch({ ...craft, parts: [...craft.parts, ...added] });
}

export function removePart(craft, uid) {
  const doomed = new Set([uid]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const part of craft.parts) {
      if (part.attachUid && doomed.has(part.attachUid) && !doomed.has(part.uid)) {
        doomed.add(part.uid);
        changed = true;
      }
    }
  }
  return touch({ ...craft, parts: craft.parts.filter((p) => !doomed.has(p.uid)) });
}

export function renameCraft(craft, name) {
  return touch({ ...craft, name: name.slice(0, 60) });
}

function touch(craft) {
  return { ...craft, updatedAt: Date.now() };
}

/** Positions every part for 3D rendering. Rocket stacks vertically, planes run along +X. */
export function layoutCraft(craft) {
  if (!craft) return [];
  if (craft.type === 'plane') return layoutPlane(craft);
  return layoutRocket(craft);
}

function layoutRocket(craft) {
  const entries = [];
  const stack = stackParts(craft);
  let cursor = 0;
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    const instance = stack[i];
    const def = getPart(instance.partId);
    if (!def) continue;
    const height = def.height || 1;
    entries.push({
      uid: instance.uid,
      instance,
      def,
      x: 0,
      y: cursor + height / 2,
      z: 0,
      rotationY: 0,
      height,
    });
    cursor += height;
  }
  const byUid = new Map(entries.map((e) => [e.uid, e]));
  for (const instance of radialParts(craft)) {
    const def = getPart(instance.partId);
    const host = byUid.get(instance.attachUid);
    if (!def || !host) continue;
    const angle = instance.angle ?? 0;
    const hostRadius = host.def.radius || 0.6;
    const ownRadius = def.radius || 0.15;
    const reach = hostRadius + ownRadius * 0.7 + (def.span ? def.span * 0.18 : 0);
    entries.push({
      uid: instance.uid,
      instance,
      def,
      x: Math.cos(angle) * reach,
      y: host.y + (instance.offsetY || 0),
      z: Math.sin(angle) * reach,
      rotationY: -angle + Math.PI / 2,
      height: def.height || 1,
    });
  }
  return entries;
}

function layoutPlane(craft) {
  const entries = [];
  const stack = stackParts(craft);
  let cursor = 0;
  for (const instance of stack) {
    const def = getPart(instance.partId);
    if (!def) continue;
    const length = def.height || 1;
    entries.push({
      uid: instance.uid,
      instance,
      def,
      x: cursor + length / 2,
      y: 0,
      z: 0,
      rotationY: 0,
      length,
    });
    cursor += length;
  }
  const byUid = new Map(entries.map((e) => [e.uid, e]));
  for (const instance of radialParts(craft)) {
    const def = getPart(instance.partId);
    const host = byUid.get(instance.attachUid);
    if (!def || !host) continue;
    const sign = instance.side === 'left' ? -1 : 1;
    const hostRadius = host.def.radius || 0.6;
    const shape = def.shape;
    let y = host.y;
    let z = host.z;
    if (shape === 'wing') {
      z = sign * (hostRadius + (def.span || 2) / 2);
      y = host.y - 0.08;
    } else if (shape === 'tailfin') {
      y = host.y + hostRadius + (def.span || 1.2) / 2;
      z = 0;
    } else if (shape === 'gear') {
      y = host.y - hostRadius - (def.height || 0.6) / 2;
      z = sign * (hostRadius + 0.35);
    } else {
      z = sign * (hostRadius + 0.15);
    }
    entries.push({
      uid: instance.uid,
      instance,
      def,
      x: host.x + (instance.offsetX || 0),
      y: y + (instance.offsetY || 0),
      z,
      rotationY: 0,
      length: def.height || 1,
    });
  }
  return entries;
}

/** Builds the ordered stage list (index 0 = first to fire) with delta-v and TWR. */
export function computeStages(craft) {
  if (!craft || craft.parts.length === 0) return [];
  const stageOf = new Map();
  const stages = [];
  let current = newStage();

  const stack = stackParts(craft);
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    const instance = stack[i];
    const def = getPart(instance.partId);
    if (!def) continue;
    stageOf.set(instance.uid, stages.length);
    current.dry += def.dryMass || 0;
    current.parts.push(instance.uid);
    if (holdsFuel(def)) current.fuel += resourceMass(def);
    if (isEngine(def)) current.engines.push(instance.uid);
    if (def.category === 'decouplers') {
      stages.push(current);
      current = newStage();
    }
  }
  stages.push(current);

  for (const instance of radialParts(craft)) {
    const def = getPart(instance.partId);
    const index = stageOf.get(instance.attachUid);
    if (!def || index === undefined) continue;
    stageOf.set(instance.uid, index);
    stages[index].dry += def.dryMass || 0;
    stages[index].parts.push(instance.uid);
    if (def.category === 'srbs') stages[index].fuel += resourceMass(def);
    if (isEngine(def)) stages[index].engines.push(instance.uid);
  }

  /* AUTO-STAGE ordering: honour the editor's stage order when it is a valid
     permutation, so a decoupler-only stage can never fire together with the
     bottom booster on liftoff. */
  const order = craft.stageOrder;
  let ordered = stages;
  if (Array.isArray(order) && order.length === stages.length) {
    const seen = new Set(order);
    const valid =
      order.every((i) => Number.isInteger(i) && i >= 0 && i < stages.length) &&
      seen.size === stages.length;
    if (valid) ordered = order.map((i) => stages[i]);
  }

  const defOf = (uid) => {
    const instance = (craft.parts || []).find((part) => part.uid === uid);
    return instance ? getPart(instance.partId) : null;
  };
  const totalDry = ordered.reduce((sum, s) => sum + s.dry, 0);
  let massAtIgnition = totalDry + ordered.reduce((sum, s) => sum + s.fuel, 0);

  return ordered.map((stage, index) => {
    const engines = stage.engines.map(defOf).filter(Boolean);
    const thrust = engines.reduce((sum, d) => sum + (d.thrust || 0), 0);
    const isp = thrust > 0
      ? engines.reduce((sum, d) => sum + (d.isp || 0) * (d.thrust || 0), 0) / thrust
      : 0;
    const ignitionMass = massAtIgnition;
    const burnoutMass = Math.max(ignitionMass - stage.fuel, 0.001);
    const deltaV =
      stage.fuel > 0 && thrust > 0 && isp > 0
        ? isp * G0 * Math.log(ignitionMass / burnoutMass)
        : 0;
    massAtIgnition = Math.max(burnoutMass - stage.dry, 0.001);
    return {
      index,
      engines: stage.engines,
      engineCount: engines.length,
      fuel: stage.fuel,
      dry: stage.dry,
      thrust,
      isp,
      deltaV,
      twr: ignitionMass > 0 ? thrust / (ignitionMass * G0) : 0,
      ignitionMass,
      burnoutMass,
      hasSolids: engines.some((d) => d.fuelType === 'solid'),
      isJet: engines.some((d) => d.fuelType === 'jet'),
    };
  });
}

function newStage() {
  return { engines: [], parts: [], fuel: 0, dry: 0 };
}

export function computeStats(craft) {
  const empty = {
    mass: 0,
    dryMass: 0,
    fuelMass: 0,
    cost: 0,
    height: 0,
    length: 0,
    partCount: 0,
    crew: 0,
    hasScience: false,
    hasParachute: false,
    hasCockpit: false,
    stages: [],
    totalDeltaV: 0,
    twr: 0,
    engineCount: 0,
    wingArea: 0,
  };
  if (!craft || craft.parts.length === 0) return empty;

  let dryMass = 0;
  let fuelMass = 0;
  let cost = 0;
  let crew = 0;
  let hasScience = false;
  let hasParachute = false;
  let hasCockpit = false;
  let wingArea = 0;

  for (const instance of craft.parts) {
    const def = getPart(instance.partId);
    if (!def) continue;
    dryMass += def.dryMass || 0;
    fuelMass += resourceMass(def);
    cost += def.cost || 0;
    crew += def.crew || 0;
    if (def.category === 'science') hasScience = true;
    if (def.category === 'parachutes') hasParachute = true;
    if (def.category === 'pods' || def.category === 'cockpits') hasCockpit = true;
    if (def.category === 'wings' || def.liftArea) {
      wingArea += def.wingArea || def.area || def.liftArea || 2.4;
    }
  }

  const layout = layoutCraft(craft);
  const height = layout.reduce((max, e) => Math.max(max, e.y + (e.height || 1) / 2), 0);
  const length = layout.reduce((max, e) => Math.max(max, e.x + (e.length || 1) / 2), 0);
  const stages = computeStages(craft);
  const totalDeltaV = stages.reduce((sum, s) => sum + s.deltaV, 0);
  const mass = dryMass + fuelMass;

  return {
    mass,
    dryMass,
    fuelMass,
    cost,
    height,
    length,
    partCount: craft.parts.length,
    crew,
    hasScience,
    hasParachute,
    hasCockpit,
    stages,
    totalDeltaV,
    twr: stages[0] && mass > 0 ? stages[0].thrust / (mass * G0) : 0,
    engineCount: stages.reduce((sum, s) => sum + s.engineCount, 0),
    wingArea,
  };
}

export function validateCraft(craft) {
  const stats = computeStats(craft);
  const problems = [];
  if (stats.partCount === 0) problems.push('The craft is empty.');
  if (!stats.hasCockpit) problems.push('Add a command pod or cockpit.');
  if (stats.engineCount === 0) problems.push('Add at least one engine.');
  if (craft?.type === 'rocket' && !stats.hasParachute) {
    problems.push('Add a parachute so the crew can come home.');
  }
  return { ok: problems.length === 0, problems, stats };
}

export function cloneCraft(craft) {
  const idMap = new Map();
  const parts = craft.parts.map((part) => {
    const uid = newUid();
    idMap.set(part.uid, uid);
    return { ...part, uid };
  });
  for (const part of parts) {
    if (part.attachUid && idMap.has(part.attachUid)) {
      part.attachUid = idMap.get(part.attachUid);
    }
  }
  return {
    ...craft,
    id: newUid(),
    name: `${craft.name} (copy)`,
    parts,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

/* ------------------------------ starter craft ----------------------------- */

export function starterRocket() {
  const craft = emptyCraft('rocket', 'Kerbal I');
  const order = ['mk16', 'mk1pod', 'td12', 'flt400', 'lv909', 'td12', 'flt800', 'lvt45'];
  craft.parts = order.map((id) => makePart(id));
  const core = craft.parts[6];
  const fins = [];
  for (let i = 0; i < 4; i += 1) {
    fins.push(
      makePart('basicfin', {
        attachUid: core.uid,
        angle: (Math.PI / 2) * i,
      }),
    );
  }
  craft.parts = [...craft.parts, ...fins];
  return craft;
}

export function starterPlane() {
  const craft = emptyCraft('plane', 'Aeris I');
  const cockpit = makePart('mk1inline');
  const fuselage = makePart('mk1fuselage');
  const engine = makePart('juno');
  craft.parts = [cockpit, fuselage, engine];
  const wings = [];
  for (const side of ['left', 'right']) {
    wings.push(makePart('deltawing', { attachUid: fuselage.uid, side, angle: 0 }));
    wings.push(makePart('smallgear', { attachUid: fuselage.uid, side, offsetX: -1 }));
  }
  wings.push(makePart('tailfin', { attachUid: fuselage.uid, side: 'top' }));
  craft.parts = [...craft.parts, ...wings];
  return craft;
}
