/**
 * Built-in KSP mod pack catalog for the Mod Manager.
 *
 * Each pack is a self-contained feature bundle: `parts` are the part ids it
 * injects into the VAB/SPH catalog (see data/modParts.js) and `features` is the
 * checklist shown on the pack card. `defaultOn` marks the packs that are part of
 * the visual baseline (they can still be switched off).
 */
export const MOD_PACKS = [
  {
    id: 'mechjeb',
    name: 'MechJeb 2',
    version: '2.14.3',
    author: 'sarbian',
    category: 'Autopilot',
    accent: '#7ee787',
    blurb: 'Flight computer with ascent guidance, Smart A.S.S., maneuver execution and landing autopilot.',
    description:
      'The classic KSP autopilot. Adds the AR202 surface-attached flight computer case and a MECHJEB drawer in flight with Ascent Guidance, Smart A.S.S. attitude hold, a maneuver planner with node executor, and landing guidance.',
    features: [
      'AR202 MechJeb case part (Command & Control)',
      'Ascent Guidance — target apoapsis, inclination, turn start',
      'Smart A.S.S. prograde / retrograde / normal / radial / target hold',
      'Maneuver planner + EXECUTE NEXT NODE with auto-warp',
      'Landing guidance — de-orbit, braking, suicide burn, chutes',
    ],
    parts: ['mj_ar202'],
    defaultOn: false,
  },
  {
    id: 'nearfuture',
    name: 'Near Future Propulsion & Solar',
    version: '1.3.6',
    author: 'Nertea',
    accent: '#79c0ff',
    blurb: 'High-ISP Hall-effect thrusters, nuclear reactors, curved trusses and folding blanket solar arrays.',
    description:
      'Deep-space electric propulsion: Argon and Xenon Hall thrusters with very high Isp and tiny thrust, reactor cores to feed them, curved structural trusses, and huge folding blanket solar arrays.',
    features: [
      'Argon / Xenon Hall-effect thrusters (Isp 1800–4200 s)',
      'Nuclear reactor cores with ElectricCharge output',
      'Curved 2.5 m truss segments',
      'Folding blanket solar arrays',
      'Argon and Xenon propellant tanks',
    ],
    parts: ['nf_hall_argon', 'nf_hall_xenon', 'nf_reactor', 'nf_truss_curved', 'nf_blanket_solar', 'nf_tank_argon', 'nf_tank_xenon'],
    defaultOn: false,
  },
  {
    id: 'kas',
    name: 'Kerbal Attachment System & KIS',
    version: '1.12',
    author: 'KospY / IgorZ',
    accent: '#f0b429',
    blurb: 'Winches, fuel harpoons, connector struts and EVA tools so Kerbals can link craft on the surface.',
    description:
      'Surface logistics kit: a motorised winch, a detachable fuel harpoon, linkable connector struts, and an EVA ground-attachment tool so a walking Kerbal can couple rovers and base modules together.',
    features: [
      'Motorised winch with cable',
      'Detachable fuel harpoon (cross-feed)',
      'KAS connector struts',
      'EVA ground-attachment tool',
      'Link rovers and bases on EVA',
    ],
    parts: ['kas_winch', 'kas_harpoon', 'kas_strut', 'kas_eva_tool'],
    defaultOn: false,
  },
  {
    id: 'opm',
    name: 'Outer Planets Mod',
    version: '2.2.4',
    author: 'CaptRobau / Galileo',
    accent: '#c9a227',
    blurb: 'Sarnus, Urlum, Neidon and Plock with their moons — the Kerbol system beyond Eeloo.',
    description:
      'Expands the solar system past Eeloo: the pale-gold ringed gas giant Sarnus with Hale, Ovok, Eeloo, Slate and Tekto; the tilted ice giant Urlum with Polta, Priax, Wal and Tal; the deep-violet Neidon with Thatmo and Nissee; and binary dwarf planet Plock with Karen.',
    features: [
      'Sarnus — ringed gas giant + Hale, Ovok, Eeloo, Slate, Tekto',
      'Urlum — tilted ice giant + Polta, Priax, Wal, Tal',
      'Neidon — violet ice giant + Thatmo, Nissee',
      'Plock and Karen in a binary orbit',
      'Full SOI, transfer phase angle and Δv data in the map and planner',
    ],
    parts: [],
    defaultOn: false,
  },
  {
    id: 'eve',
    name: 'EVE & Scatterer',
    version: '1.11.6',
    author: 'rbray89 / blackrack',
    accent: '#8bd5ca',
    blurb: 'Multi-layer cloud decks, night-side city lights and Rayleigh atmospheric haze.',
    description:
      'Environmental Visual Enhancements adds rotating volumetric cloud decks over Kerbin, Eve, Duna, Jool and Laythe, glowing city-light clusters on Kerbin at night, and Scatterer-style Rayleigh scattering rim glow around every body with an atmosphere.',
    features: [
      'Rotating multi-layer 3D cloud decks',
      'Night-side city lights on Kerbin',
      'Rayleigh scattering rim glow (Kerbin, Eve, Duna, Jool, Laythe, Tekto)',
      'Volumetric city lights on the menu globe',
    ],
    parts: [],
    defaultOn: true,
  },
  {
    id: 'waterfall',
    name: 'Waterfall',
    version: '0.9.0',
    author: 'Nertea',
    accent: '#ffa657',
    blurb: 'Mesh-based volumetric engine plumes that bloom into shock diamonds and vacuum bells.',
    description:
      'Replaces particle exhaust with additive GLSL plume meshes: a tight bright core that expands into wide bell-shaped shock diamonds at sea level and a huge diffuse vacuum plume as ambient pressure drops to 0 kPa.',
    features: [
      'Additive volumetric plume mesh',
      'Shock diamond rings at sea level',
      'Vacuum plume expansion below 1 kPa',
      'Jet and rocket variants',
    ],
    parts: [],
    defaultOn: true,
  },
  {
    id: 'chatterer',
    name: 'Chatterer',
    version: '1.9.99',
    author: 'cardboard',
    accent: '#d2a8ff',
    blurb: 'Synthesised Kerbal radio chatter, telemetry beeps and mission control squelch.',
    description:
      'Web Audio synthesised radio traffic: reversed-syllable Kerbal chatter bursts on launch and staging, telemetry beeps during burns, and mission control squelch clicks — with a mute and volume control in the flight HUD.',
    features: [
      'Kerbal chatter bursts on launch and staging',
      'Telemetry beeps during burns',
      'Mission control squelch clicks',
      'Mute / volume in the flight HUD',
    ],
    parts: [],
    defaultOn: false,
  },
  {
    id: 'reentry',
    name: 'Deadly Reentry + Firefly',
    version: '7.8 / 1.1',
    author: 'Starwaster / rsparkyc',
    accent: '#ff7b72',
    blurb: 'Shock heating, ablative heat shields, G-limits and a 3D bow-shock plasma envelope.',
    description:
      'Firefly renders an additive bow-shock plasma envelope with incandescent sparks along the retrograde vector. Deadly Reentry adds per-part skin temperatures, ablator consumption, heat-shield charring, unshielded part destruction, and 9G crew/structure limits.',
    features: [
      '3D bow-shock plasma shader (blue-purple → white-gold)',
      'Spark and smoke ribbons along the retrograde vector',
      'Skin temperature + red-hot emissive warning',
      'Ablative heat shields (1.25 / 2.5 / 3.75 m, inflatable)',
      'Ablator burn-off and heat-shield charring',
      'G-force warnings, G-LOC and structural failure',
      'SKIN TEMP + ABLATOR % flight readouts',
    ],
    parts: ['dr_heatshield_125', 'dr_heatshield_25', 'dr_heatshield_375', 'dr_heatshield_inflatable'],
    defaultOn: false,
  },
  {
    id: 'trajectories',
    defaultOn: true,
    name: 'Trajectories',
    version: '2.4.2',
    author: 'firov',
    accent: '#ff9b6a',
    blurb: 'Live atmospheric entry prediction with a surface impact marker.',
    description:
      'Draws a red/amber atmospheric prediction arc on the orbital map, accounting for drag and lift, ending in an X marker where the vessel will touch down.',
    features: ['Atmospheric prediction arc on the map', 'Surface impact X marker', 'Entry interface readout'],
    parts: [],
  },
  {
    id: 'dpai',
    defaultOn: true,
    name: 'Docking Port Alignment Indicator',
    version: '6.9.6',
    author: 'navyguy21 / mihara',
    accent: '#56d364',
    blurb: 'Green/orange docking reticle with alignment needles, roll and closing rate.',
    description:
      'When another vessel or Clamp-O-Tron port is within 2.5 km, overlays an alignment reticle showing relative pitch/yaw needles, roll angle, lateral drift and closing distance.',
    features: ['Alignment reticle within 2.5 km', 'Pitch / yaw needles', 'Roll angle', 'Lateral drift and closing rate'],
    parts: ['dpai_clampotron'],
  },
  {
    id: 'scansat',
    defaultOn: true,
    name: 'SCANsat',
    version: '20.4',
    author: 'DMagic / technogeeky',
    accent: '#a5d6ff',
    blurb: 'Radar altimetry and multispectral biome scanning that reveals planetary maps.',
    description:
      'Science scanners that progressively reveal coloured elevation and biome maps of any planet or moon as the satellite passes overhead.',
    features: ['RADAR altimetry scanner', 'Multispectral biome scanner', 'Progressive map reveal per body'],
    parts: ['ss_altimetry', 'ss_multispectral'],
  },
  {
    id: 'freeiva',
    defaultOn: true,
    name: 'FreeIVA',
    version: '0.11.5',
    author: 'JonnyOThan',
    accent: '#e3b341',
    blurb: 'First-person cockpit interior with look-around and seat switching.',
    description:
      'Adds an IVA camera mode inside the command pod: glowing instrument panels, window frames looking out at space, mouse-drag look-around and seat switching between crew members.',
    features: ['IVA camera inside the pod', 'Mouse-drag look-around', 'Switch seats between crew', 'Live instrument glow'],
    parts: [],
  },
  {
    id: 'stationparts',
    name: 'Stockalike Station Parts + Planetary Base Systems',
    version: '1.5.1',
    author: 'Nertea / Nils277',
    accent: '#a7c7e7',
    blurb: 'Centrifuge habitat rings, 6-way hubs, Cupola domes and modular surface base modules.',
    description:
      'Station and base construction: inflatable centrifuge habitat rings with a spin toggle, six-way station hub connectors, Cupola observation domes, and flat-bottomed planetary habitats, greenhouses and deployable base legs.',
    features: [
      'Inflatable centrifuge habitat ring (spin toggle)',
      '6-way station hub connector',
      'Cupola observation dome',
      'Planetary base habitat + greenhouse',
      'Deployable base legs',
    ],
    parts: ['sp_centrifuge', 'sp_hub6', 'sp_cupola', 'pbs_habitat', 'pbs_greenhouse', 'pbs_legs'],
    defaultOn: false,
  },
  {
    id: 'robotics',
    name: 'Infernal Robotics',
    version: '3.0.1',
    author: 'sirkut / ZodiusInfuser',
    accent: '#f778ba',
    blurb: 'Motorised hinges, 360° rotators and hydraulic pistons with a Servo Control window.',
    description:
      'Build folding rover arms, cargo ramps and variable-sweep wings with motorised hinges, continuous rotators and extendable hydraulic pistons, driven from a compact Servo Control slider window in flight.',
    features: ['Motorised hinge', '360° rotator', 'Extendable hydraulic piston', 'Servo Control slider window in flight'],
    parts: ['ir_hinge', 'ir_rotator', 'ir_piston'],
    defaultOn: false,
  },
  {
    id: 'tweakscale',
    name: 'TweakScale',
    version: '2.4.7',
    author: 'pellinor / Lisias',
    accent: '#ffd166',
    blurb: 'Resize any part 50%–400%, scaling mesh, nodes, mass, fuel and thrust.',
    description:
      'Adds a SCALE slider to the part context menu in the VAB and SPH. Resizing scales the 3D mesh, attachment nodes, dry mass, fuel capacity and engine thrust proportionally.',
    features: ['SCALE slider 50% – 400%', 'Scales mesh and attachment nodes', 'Scales dry mass and fuel', 'Scales engine thrust'],
    parts: [],
    defaultOn: false,
  },
];

export const MOD_PACK_MAP = Object.fromEntries(MOD_PACKS.map((pack) => [pack.id, pack]));

export const DEFAULT_MODS = MOD_PACKS.filter((pack) => pack.defaultOn).map((pack) => pack.id);
