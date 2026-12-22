import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitCamera, disposeScene, resizeToDisplay } from '../lib/threeSetup.js';
import { buildCraftObject, createParachute, createPlume } from '../lib/threeParts.js';
import { buildCampusWorld } from './KSCScene.jsx';
import { createWalker } from '../lib/kerbal.js';
import { LAUNCH_SITES, launchSiteFor } from '../data/buildings.js';
import { plasmaColor } from '../lib/reentry.js';
import { isModEnabled } from '../lib/mods.js';
import {
  KERBIN_R,
  createSkyDome,
  createKerbinGlobe,
  createCloudDeck,
  createWindStreaks,
} from '../lib/kerbinWorld.js';

/* Stars ring the vessel well inside the far plane; the opaque sky dome writes no
   depth, so the planet occludes stars naturally while space stays starry. */
function starField() {
  const count = 1400;
  const positions = new Float32Array(count * 3);
  const radius = 300000;
  for (let i = 0; i < count; i += 1) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = Math.abs(radius * Math.cos(phi)) * 0.9;
    positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: '#e9f2ff',
    size: 1400,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  return new THREE.Points(geometry, material);
}

const IVA_THETA = [0, 1.35, -1.35, Math.PI * 0.72];

export default function FlightScene({
  craft,
  state,
  view = 'chase',
  launchSite,
  eva = false,
  onExitEva,
  crewName,
  thermal = null,
  ivaWindow = 0,
}) {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const stateRef = useRef(state);
  const thermalRef = useRef(thermal);
  const ivaWindowRef = useRef(ivaWindow);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    thermalRef.current = thermal;
  }, [thermal]);

  useEffect(() => {
    ivaWindowRef.current = ivaWindow;
  }, [ivaWindow]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return undefined;

    // VAB builds launch from the pad, SPH builds from the west end of the runway.
    const site = (launchSite && LAUNCH_SITES[launchSite]) || launchSiteFor(craft);
    const isPlane = site.id === 'runway' || craft?.type === 'plane';

    // Logarithmic depth keeps the 600 km planet sharp from the pad to orbit.
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      logarithmicDepthBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = false;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0b1220');
    scene.fog = new THREE.FogExp2('#8fc4e2', 0.00018);

    const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 50000000);
    const orbit = new OrbitCamera(camera, canvas, {
      distance: isPlane ? 28 : 34,
      minDistance: 5,
      maxDistance: 500,
      theta: isPlane ? -Math.PI / 2 + 0.7 : 0.9,
      phi: 1.22,
      minPhi: 0.09,
      maxPhi: 3.05,
      target: new THREE.Vector3(0, 5, 0),
    });

    scene.add(new THREE.HemisphereLight('#d6ecfa', '#3c5a38', 1.15));
    const sun = new THREE.DirectionalLight('#fff4dc', 2.1);
    sun.position.set(160, 220, 120);
    scene.add(sun);
    const bounce = new THREE.DirectionalLight('#9fe08a', 0.35);
    bounce.position.set(-120, 30, -90);
    scene.add(bounce);

    /* Spherical Kerbin: R = 600,000 m with its centre at (0, -R, 0) so the
       surface sits at y = 0 directly beneath the KSC launchpad and runway. */
    const globe = createKerbinGlobe();
    globe.position.set(0, -KERBIN_R, 0);
    scene.add(globe);

    /* The full daylight Kerbal Space Center peninsula, shifted so the active
       launch site sits at the world origin directly under the vessel. */
    const world = buildCampusWorld();
    world.position.set(-site.position[0], -site.position[1], -site.position[2]);
    scene.add(world);

    const skyDome = createSkyDome();
    scene.add(skyDome);

    const stars = starField();
    scene.add(stars);

    const cloudDeck = createCloudDeck();
    scene.add(cloudDeck);

    const streaks = createWindStreaks();
    scene.add(streaks);

    /* ---------------------------------------------------------- vessel */
    const vessel = new THREE.Group();
    const model = craft ? buildCraftObject(craft) : new THREE.Group();
    vessel.add(model);
    model.updateMatrixWorld(true);

    const bounds = new THREE.Box3().setFromObject(model);
    const minY = Number.isFinite(bounds.min.y) ? bounds.min.y : 0;
    const maxY = Number.isFinite(bounds.max.y) ? bounds.max.y : minY + 4;
    const height = Math.max(2.5, maxY - minY);
    const span = Math.max(
      2.5,
      (Number.isFinite(bounds.max.x) ? bounds.max.x : 1.5) -
        (Number.isFinite(bounds.min.x) ? bounds.min.x : -1.5),
    );
    // Lowest bounding-box point sits exactly on the pad deck / runway surface.
    model.position.y = -minY;
    scene.add(vessel);

    const plumes = [];
    (model.userData.layout || []).forEach((entry) => {
      if (!entry.def || !entry.def.thrust) return;
      const plume = createPlume();
      const len = entry.length || entry.height || 2;
      if (isPlane) {
        plume.position.set(entry.x + len / 2, entry.y + 0.1, entry.z || 0);
        plume.rotation.z = Math.PI / 2;
      } else {
        plume.position.set(entry.x, entry.y - len / 2, entry.z || 0);
      }
      plume.visible = false;
      model.add(plume);
      plumes.push({ mesh: plume, stage: entry.stage ?? 0 });
    });

    const chute = createParachute();
    chute.position.set(0, height + 2.5, 0);
    chute.visible = false;
    vessel.add(chute);

    /* ---------------------------------------- Firefly / Deadly Reentry plasma */
    const plasmaGroup = new THREE.Group();
    const plasmaShell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 20, 14),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#7c6cff'),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    );
    plasmaShell.scale.setScalar(Math.max(span, height) * 0.85);
    plasmaShell.position.y = height * 0.5;
    plasmaGroup.add(plasmaShell);

    const plasmaTrail = [];
    for (let i = 0; i < 44; i += 1) {
      const spark = new THREE.Mesh(
        new THREE.SphereGeometry(0.28 + Math.random() * 0.55, 5, 4),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#ffb347'),
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      spark.userData.seed = Math.random();
      spark.userData.speed = 0.6 + Math.random() * 1.6;
      plasmaGroup.add(spark);
      plasmaTrail.push(spark);
    }
    vessel.add(plasmaGroup);

    // Waterfall: an extra additive glow sleeve around every engine plume.
    const waterfall = isModEnabled('waterfall');
    if (waterfall) {
      plumes.forEach(({ mesh }) => {
        const glow = new THREE.Mesh(
          new THREE.CylinderGeometry(0.85, 1.35, 3.4, 10, 1, true),
          new THREE.MeshBasicMaterial({
            color: new THREE.Color('#8fd4ff'),
            transparent: true,
            opacity: 0.34,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
        glow.position.y = -1.9;
        mesh.add(glow);
      });
    }

    // EVA: a controllable Kerbal walks the pad next to the vessel.
    let walker = null;
    if (eva) {
      walker = createWalker({
        scene,
        camera,
        domElement: canvas,
        spawn: new THREE.Vector3(isPlane ? 9 : 7, 0, 7),
        groundHeight: 0,
        bounds: 70,
        suit: 'eva',
        name: crewName || 'Jebediah Kerman',
        onBoard: () => onExitEva?.(),
      });
      walker.enable();
      walker.kerbal.visible = true;
    }

    orbit.target.set(0, height * 0.5, 0);
    orbit.distance = Math.max(isPlane ? 26 : 30, height * 1.9, span * 1.7);

    /* FreeIVA: sit the camera inside the command pod at the chosen window. */
    const interior = view === 'iva';
    const ivaQuat = new THREE.Quaternion();
    if (interior) {
      model.visible = false;
      orbit.target.set(0, height * 0.72, 0);
      orbit.distance = 4.4;
      orbit.phi = 1.36;
      orbit.theta = IVA_THETA[0];
    }
    orbit.apply();

    const resize = () => resizeToDisplay(renderer, camera, container);
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    let raf = 0;
    let last = performance.now();
    let disposed = false;

    const tick = () => {
      if (disposed) return;
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;

      const s = stateRef.current || {};
      const altitude = Math.max(0, s.altitude || 0);

      /* --------------------------- altitude-driven sky, fog and planet */
      skyDome.position.copy(camera.position);
      skyDome.material.uniforms.uAltitude.value = altitude;
      stars.position.copy(camera.position);
      stars.material.opacity = Math.max(0, Math.min(1, (altitude - 26000) / 22000));

      globe.position.y = -KERBIN_R - altitude;
      globe.userData.clouds.rotation.y += dt * 0.004;

      // Exponential fog that thins with altitude and clears above 25 km.
      scene.fog.density = altitude >= 25000 ? 0 : 0.00018 * Math.exp(-altitude / 7500);

      // Drifting 3D cloud deck at 2.5–4 km for altitude and speed reference.
      cloudDeck.position.y = -altitude;
      cloudDeck.visible = altitude < 52000;
      cloudDeck.children.forEach((plane, index) => {
        plane.position.x = Math.sin(now * 0.00003 * (index + 1)) * 4200;
        plane.position.y = [2500, 3200, 3900][index];
      });

      // Speed-wind streaks give a sense of velocity and orientation.
      const speed = s.speed || 0;
      streaks.position.copy(camera.position);
      streaks.visible = speed > 60 && altitude < 32000 && !interior;
      streaks.material.opacity = Math.min(0.5, Math.max(0, (speed - 60) / 1100));
      streaks.rotation.z = ((s.roll || 0) * Math.PI) / 180;

      // Local peninsula model stays visible up to 35 km, then hands over to the globe.
      world.visible = altitude < 35000;
      world.position.y = -site.position[1] - altitude;

      const pitch = Math.min(90, Math.max(-15, s.pitch ?? 90));
      const heading = ((s.yaw || 0) * Math.PI) / 180;
      if (isPlane) {
        model.rotation.set(0, Math.PI + heading, ((pitch * Math.PI) / 180) * 0.45, 'YXZ');
        model.rotation.z += ((s.roll || 0) * Math.PI) / 180;
      } else {
        model.rotation.set(0, heading, -(((90 - pitch) * Math.PI) / 180) * 0.9, 'YXZ');
      }

      const active = s.activeStage ?? s.stageIndex ?? 0;
      plumes.forEach(({ mesh, stage: plumeStage }) => {
        const live = s.throttle > 0.02 && plumeStage >= active && !s.ended;
        mesh.visible = live;
        if (live) {
          mesh.scale.y = 0.6 + s.throttle * 1.1 + Math.sin(now * 0.03) * 0.08;
        }
      });

      chute.visible = Boolean(s.chuteDeployed);

      const heat = thermalRef.current;
      const plasma = heat?.plasma || 0;
      plasmaGroup.visible = plasma > 0.02;
      if (plasmaGroup.visible) {
        const tint = plasmaColor(plasma);
        plasmaShell.material.color.set(tint);
        plasmaShell.material.opacity = Math.min(0.72, plasma * 0.62) * (0.85 + Math.sin(now * 0.012) * 0.15);
        plasmaShell.scale.setScalar(Math.max(span, height) * (0.8 + plasma * 0.35));
        plasmaTrail.forEach((spark) => {
          const phase = (now * 0.0012 * spark.userData.speed + spark.userData.seed) % 1;
          spark.position.set(
            (spark.userData.seed - 0.5) * span * 1.1,
            -phase * height * 1.9,
            (Math.sin(spark.userData.seed * 9.1) * 0.5) * span * 0.7,
          );
          spark.material.color.set(tint);
          spark.material.opacity = plasma * 0.75 * (1 - phase);
          spark.scale.setScalar(0.7 + (1 - phase) * 0.9);
        });
      }
      if (chute.visible) {
        const agl = Math.max(0, Number(s.altitude ?? 0));
        const reef = THREE.MathUtils.clamp((4500 - agl) / 3000, 0.05, 1);
        chute.scale.setScalar(reef * (1 + Math.sin(now * 0.004) * 0.03));
        const invQuat = vessel.getWorldQuaternion(new THREE.Quaternion()).invert();
        const localUp = new THREE.Vector3(0, 1, 0).applyQuaternion(invQuat).normalize();
        chute.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), localUp);
        chute.rotateZ(Math.sin(now * 0.0016) * 0.09);
        chute.rotateX(Math.cos(now * 0.0013) * 0.06);
      }

      if (interior) {
        orbit.theta = IVA_THETA[ivaWindowRef.current % IVA_THETA.length] + heading;
        ivaQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0);
        orbit.target.set(0, height * 0.72, 0);
        orbit.distance = 4.4;
        orbit.apply();
      } else if (walker) {
        walker.state.groundHeight = -altitude;
        walker.update(dt);
        orbit.target.y = height * 0.5;
        orbit.apply();
      } else {
        orbit.target.y = height * 0.5;
        // Keep the polar angle inside the 5° top-down … 175° upward window.
        orbit.phi = Math.min(3.05, Math.max(0.09, orbit.phi));
        orbit.distance = Math.min(500, Math.max(5, orbit.distance));
        orbit.update?.(dt);
        orbit.apply();
      }
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      if (walker) walker.dispose();
      disposeScene(scene, renderer);
    };
  }, [craft, view, launchSite, eva]);

  return (
    <div className="flight-scene" ref={containerRef}>
      <canvas ref={canvasRef} />
      {view === 'iva' && (
        <div className="iva-frame" aria-label="FreeIVA interior view">
          <span className="iva-window" />
          <div className="iva-meta">
            <strong>FREEIVA · CABIN VIEW</strong>
            <span>{crewName || 'Jebediah Kerman'} at the forward window</span>
          </div>
          <div className="iva-dash">
            <i />
            <i />
            <i />
          </div>
        </div>
      )}
    </div>
  );
}
