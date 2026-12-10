"use client";

import * as React from "react";
import { Canvas, useThree, useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { DoorOpen } from "lucide-react";
import { Furniture } from "@/components/tour/furniture";
import type { Tour, TourRoom } from "@/data/tours";

const EYE = 1.6;
const WALL_H = 2.9;
const UP = new THREE.Vector3(0, 1, 0);

export interface TourControls {
  move: { fwd: number; strafe: number };
  goto: { pos: [number, number]; yaw: number } | null;
  recenter: boolean;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
function lerpAngle(a: number, b: number, t: number) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/* --------------------------- camera rig --------------------------- */

function Rig({
  tour,
  controls,
  onRoom,
  onPose,
}: {
  tour: Tour;
  controls: React.MutableRefObject<TourControls>;
  onRoom: (room: TourRoom) => void;
  onPose: (x: number, z: number, yaw: number) => void;
}) {
  const { camera, gl } = useThree();
  const yaw = React.useRef(Math.PI);
  const pitch = React.useRef(0);
  const pos = React.useRef(new THREE.Vector3(0, EYE, 0));
  const target = React.useRef<{ pos: THREE.Vector3; yaw: number } | null>(null);
  const keys = React.useRef<Record<string, boolean>>({});
  const lastRoom = React.useRef("");
  const frame = React.useRef(0);

  React.useEffect(() => {
    const start = tour.rooms.find((r) => r.kind === "living") ?? tour.rooms[0];
    pos.current.set(start.view.pos[0], EYE, start.view.pos[1]);
    yaw.current = start.view.yaw;
    camera.rotation.order = "YXZ";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      keys.current[e.code] = true;
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
      target.current = null;
    };
    const up = (e: KeyboardEvent) => {
      keys.current[e.code] = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  React.useEffect(() => {
    const el = gl.domElement;
    let dragging = false;
    let lx = 0;
    let ly = 0;
    const downP = (e: PointerEvent) => {
      dragging = true;
      lx = e.clientX;
      ly = e.clientY;
      target.current = null;
      el.style.cursor = "grabbing";
    };
    const moveP = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lx;
      const dy = e.clientY - ly;
      lx = e.clientX;
      ly = e.clientY;
      yaw.current -= dx * 0.005;
      pitch.current = clamp(pitch.current - dy * 0.005, -1.1, 1.1);
    };
    const upP = () => {
      dragging = false;
      el.style.cursor = "grab";
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const f = new THREE.Vector3();
      camera.getWorldDirection(f);
      f.y = 0;
      f.normalize();
      pos.current.addScaledVector(f, -e.deltaY * 0.0028);
      target.current = null;
    };
    el.style.cursor = "grab";
    el.addEventListener("pointerdown", downP);
    el.addEventListener("pointermove", moveP);
    window.addEventListener("pointerup", upP);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", downP);
      el.removeEventListener("pointermove", moveP);
      window.removeEventListener("pointerup", upP);
      el.removeEventListener("wheel", wheel);
    };
  }, [gl, camera]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const c = controls.current;

    if (c.goto) {
      target.current = {
        pos: new THREE.Vector3(c.goto.pos[0], EYE, c.goto.pos[1]),
        yaw: c.goto.yaw,
      };
      c.goto = null;
    }
    if (c.recenter) {
      pitch.current = 0;
      c.recenter = false;
    }

    const k = keys.current;
    let fwd =
      (k["KeyW"] || k["ArrowUp"] ? 1 : 0) - (k["KeyS"] || k["ArrowDown"] ? 1 : 0) + c.move.fwd;
    let str =
      (k["KeyD"] || k["ArrowRight"] ? 1 : 0) - (k["KeyA"] || k["ArrowLeft"] ? 1 : 0) + c.move.strafe;
    fwd = clamp(fwd, -1, 1);
    str = clamp(str, -1, 1);
    if (fwd !== 0 || str !== 0) target.current = null;

    if (target.current) {
      const s = 1 - Math.pow(0.0006, dt);
      pos.current.lerp(target.current.pos, s);
      yaw.current = lerpAngle(yaw.current, target.current.yaw, s);
      pitch.current = THREE.MathUtils.lerp(pitch.current, 0, 1 - Math.pow(0.02, dt));
      if (pos.current.distanceTo(target.current.pos) < 0.06) target.current = null;
    } else if (fwd !== 0 || str !== 0) {
      const dir = new THREE.Vector3();
      camera.getWorldDirection(dir);
      dir.y = 0;
      dir.normalize();
      const right = new THREE.Vector3().crossVectors(dir, UP).normalize();
      const speed = 2.6;
      pos.current.addScaledVector(dir, fwd * speed * dt);
      pos.current.addScaledVector(right, str * speed * dt);
    }

    const [minX, maxX, minZ, maxZ] = tour.bounds;
    pos.current.x = clamp(pos.current.x, minX + 0.45, maxX - 0.45);
    pos.current.z = clamp(pos.current.z, minZ + 0.45, maxZ - 0.45);
    pos.current.y = EYE;

    camera.position.copy(pos.current);
    camera.rotation.set(pitch.current, yaw.current, 0, "YXZ");

    frame.current++;
    if (frame.current % 6 === 0) {
      let nearest = tour.rooms[0];
      let best = Infinity;
      for (const r of tour.rooms) {
        const dx = r.center[0] - pos.current.x;
        const dz = r.center[1] - pos.current.z;
        const d = dx * dx + dz * dz;
        if (d < best) {
          best = d;
          nearest = r;
        }
      }
      if (nearest.id !== lastRoom.current) {
        lastRoom.current = nearest.id;
        onRoom(nearest);
      }
      onPose(pos.current.x, pos.current.z, yaw.current);
    }
  });

  return null;
}

/* ------------------------------ shell ----------------------------- */

function Shell({ tour }: { tour: Tour }) {
  const [minX, maxX, minZ, maxZ] = tour.bounds;
  const w = maxX - minX;
  const d = maxZ - minZ;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const t = 0.12;
  const wall = tour.palette.wall;

  const living = tour.rooms.find((r) => r.kind === "living") ?? tour.rooms[0];
  const master = tour.rooms.find((r) => r.kind === "master") ?? tour.rooms[0];

  return (
    <group>
      {/* floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, 0, cz]} receiveShadow>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial color={tour.palette.floor} roughness={0.75} metalness={0.05} />
      </mesh>
      {/* ceiling */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[cx, WALL_H, cz]}>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial color="#d7d2ca" roughness={1} side={THREE.FrontSide} />
      </mesh>

      {/* perimeter walls */}
      <mesh position={[cx, WALL_H / 2, minZ]} receiveShadow castShadow>
        <boxGeometry args={[w, WALL_H, t]} />
        <meshStandardMaterial color={wall} roughness={0.9} />
      </mesh>
      <mesh position={[cx, WALL_H / 2, maxZ]} receiveShadow castShadow>
        <boxGeometry args={[w, WALL_H, t]} />
        <meshStandardMaterial color={wall} roughness={0.9} />
      </mesh>
      <mesh position={[minX, WALL_H / 2, cz]} receiveShadow castShadow>
        <boxGeometry args={[t, WALL_H, d]} />
        <meshStandardMaterial color={wall} roughness={0.9} />
      </mesh>
      <mesh position={[maxX, WALL_H / 2, cz]} receiveShadow castShadow>
        <boxGeometry args={[t, WALL_H, d]} />
        <meshStandardMaterial color={wall} roughness={0.9} />
      </mesh>

      {/* windows + spill light */}
      <group>
        <mesh position={[living.center[0], 1.5, maxZ - 0.07]}>
          <planeGeometry args={[Math.min(w * 0.5, 3.2), 1.7]} />
          <meshStandardMaterial color="#dff1ff" emissive="#cfe6ff" emissiveIntensity={0.9} side={THREE.DoubleSide} />
        </mesh>
        <pointLight position={[living.center[0], 1.8, maxZ - 0.6]} intensity={9} distance={9} color="#eaf4ff" />

        <mesh position={[maxX - 0.07, 1.5, master.center[1]]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[2.2, 1.7]} />
          <meshStandardMaterial color="#dff1ff" emissive="#cfe6ff" emissiveIntensity={0.75} side={THREE.DoubleSide} />
        </mesh>
        <pointLight position={[maxX - 0.6, 1.8, master.center[1]]} intensity={7} distance={8} color="#eaf4ff" />
      </group>

      {/* framed art on the back wall */}
      <group position={[living.center[0] - w * 0.18, 1.6, minZ + 0.08]}>
        <mesh>
          <planeGeometry args={[1.1, 0.75]} />
          <meshStandardMaterial color={tour.palette.accent} emissive={tour.palette.accent} emissiveIntensity={0.16} />
        </mesh>
        <mesh position={[0, 0, -0.01]}>
          <planeGeometry args={[1.24, 0.89]} />
          <meshStandardMaterial color="#0c0f16" />
        </mesh>
      </group>

      <pointLight position={[cx, 2.5, cz]} intensity={8} distance={12} color="#ffe6c2" />
    </group>
  );
}

/* ----------------------------- hotspots --------------------------- */

function Hotspots({
  tour,
  currentRoomId,
  onGoto,
}: {
  tour: Tour;
  currentRoomId: string;
  onGoto: (view: TourRoom["view"]) => void;
}) {
  return (
    <>
      {tour.rooms
        .filter((r) => r.id !== currentRoomId)
        .map((r) => (
          <Html
            key={r.id}
            position={[r.center[0], 1.2, r.center[1]]}
            center
            zIndexRange={[20, 0]}
            style={{ pointerEvents: "auto" }}
            occlude={false}
          >
            <button
              onClick={() => onGoto(r.view)}
              className="group flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-medium shadow-lg backdrop-blur transition-colors"
              style={{
                whiteSpace: "nowrap",
                background: "rgba(13,13,22,0.85)",
                borderColor: "rgba(255,106,43,0.55)",
                color: "#ffcba6",
              }}
            >
              <span className="relative flex h-3.5 w-3.5 items-center justify-center">
                <span className="absolute h-full w-full animate-ping rounded-full" style={{ background: "rgba(255,106,43,0.4)" }} />
                <DoorOpen className="h-3 w-3" />
              </span>
              {r.name}
            </button>
          </Html>
        ))}
    </>
  );
}

/* ------------------------------ canvas ---------------------------- */

export function TourScene({
  tour,
  controls,
  currentRoomId,
  onRoom,
  onPose,
  onGoto,
}: {
  tour: Tour;
  controls: React.MutableRefObject<TourControls>;
  currentRoomId: string;
  onRoom: (room: TourRoom) => void;
  onPose: (x: number, z: number, yaw: number) => void;
  onGoto: (view: TourRoom["view"]) => void;
}) {
  return (
    <Canvas
      shadows
      flat
      dpr={[1, 1.8]}
      camera={{ fov: 72, near: 0.05, far: 60, position: [0, EYE, 0] }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.setClearColor("#0b0b14");
      }}
    >
      <fog attach="fog" args={["#0b0b14", 16, 34]} />
      <ambientLight intensity={0.85} color="#e8e1d6" />
      <hemisphereLight args={["#f1e9dd", "#2a2318", 0.75]} />
      <directionalLight
        position={[5, 8, 6]}
        intensity={0.8}
        color="#fff2dc"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-near={1}
        shadow-camera-far={30}
        shadow-camera-left={-10}
        shadow-camera-right={10}
        shadow-camera-top={10}
        shadow-camera-bottom={-10}
      />
      <Shell tour={tour} />
      {tour.rooms.map((r) => (
        <group key={r.id} position={[r.center[0], 0, r.center[1]]}>
          <Furniture kind={r.kind} palette={tour.palette} />
        </group>
      ))}
      <Hotspots tour={tour} currentRoomId={currentRoomId} onGoto={onGoto} />
      <Rig tour={tour} controls={controls} onRoom={onRoom} onPose={onPose} />
    </Canvas>
  );
}
