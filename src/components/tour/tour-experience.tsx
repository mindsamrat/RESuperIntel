"use client";

import * as React from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  ArrowLeft,
  Compass,
  Maximize2,
  Minimize2,
  MousePointer2,
  Move,
  Crosshair,
  Info,
  Loader2,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type { TourControls } from "@/components/tour/tour-scene";
import type { Tour, TourRoom } from "@/data/tours";
import { cn } from "@/lib/utils";

const TourScene = dynamic(
  () => import("@/components/tour/tour-scene").then((m) => m.TourScene),
  {
    ssr: false,
    loading: () => (
      <div className="grid h-full w-full place-items-center bg-[#0b0b14]">
        <div className="flex flex-col items-center gap-3 text-[var(--fg-muted)]">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
          <p className="text-sm">Preparing the 3D walkthrough…</p>
        </div>
      </div>
    ),
  }
);

const chip = "rounded-full border border-white/12 bg-black/50 backdrop-blur";

export function TourExperience({ tour }: { tour: Tour }) {
  const controls = React.useRef<TourControls>({
    move: { fwd: 0, strafe: 0 },
    goto: null,
    recenter: false,
  });
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [entered, setEntered] = React.useState(false);
  const [room, setRoom] = React.useState<TourRoom>(tour.rooms[0]);
  const [pose, setPose] = React.useState({ x: 0, z: 0, yaw: Math.PI });
  const [fs, setFs] = React.useState(false);
  const [showHelp, setShowHelp] = React.useState(false);

  const onRoom = React.useCallback((r: TourRoom) => setRoom(r), []);
  const onPose = React.useCallback(
    (x: number, z: number, yaw: number) => setPose({ x, z, yaw }),
    []
  );
  const goTo = React.useCallback((posXY: [number, number], yaw: number) => {
    controls.current.goto = { pos: posXY, yaw };
  }, []);

  const hold = (fwd: number, strafe: number) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      controls.current.move = { fwd, strafe };
    },
    onPointerUp: () => (controls.current.move = { fwd: 0, strafe: 0 }),
    onPointerLeave: () => (controls.current.move = { fwd: 0, strafe: 0 }),
    onPointerCancel: () => (controls.current.move = { fwd: 0, strafe: 0 }),
  });

  const toggleFs = async () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      await containerRef.current.requestFullscreen?.().catch(() => {});
    } else {
      await document.exitFullscreen?.().catch(() => {});
    }
  };

  React.useEffect(() => {
    const onFsChange = () => setFs(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // minimap mapping
  const [minX, maxX, minZ, maxZ] = tour.bounds;
  const MW = 128;
  const MH = (MW * (maxZ - minZ)) / (maxX - minX);
  const mapX = (x: number) => ((x - minX) / (maxX - minX)) * MW;
  const mapY = (z: number) => ((z - minZ) / (maxZ - minZ)) * MH;
  const camX = mapX(pose.x);
  const camY = mapY(pose.z);
  const dirX = -Math.sin(pose.yaw);
  const dirY = -Math.cos(pose.yaw);

  return (
    <div ref={containerRef} className="relative h-dvh w-full overflow-hidden bg-[#0b0b14]">
      <div className="absolute inset-0 touch-none">
        {entered ? (
          <TourScene
            tour={tour}
            controls={controls}
            currentRoomId={room.id}
            onRoom={onRoom}
            onPose={onPose}
            onGoto={(view) => goTo(view.pos, view.yaw)}
          />
        ) : null}
      </div>

      {entered && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <Crosshair className="h-5 w-5 text-white/25" />
        </div>
      )}

      {/* Intro gate */}
      {!entered && (
        <div className="absolute inset-0 z-30 grid place-items-center bg-[#0b0b14]/95 px-6">
          <div className="animate-fade-up max-w-md text-center">
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-[linear-gradient(135deg,#ff6a2b,#ff2d6f)] shadow-[0_10px_40px_-10px_rgba(255,106,43,0.7)]">
              <Compass className="h-8 w-8 text-white" />
            </span>
            <h1 className="mt-6 text-2xl font-bold tracking-tight text-white">{tour.title}</h1>
            <p className="mt-2 text-sm text-[var(--fg-muted)]">{tour.description}</p>
            <p className="mt-2 font-mono text-xs text-[var(--fg-dim)]">
              {tour.projectName} · {tour.locality}, {tour.city}
            </p>
            <button
              onClick={() => setEntered(true)}
              className="pulse-ring mt-7 inline-flex items-center gap-2 rounded-full bg-[linear-gradient(100deg,#ff6a2b,#ff2d6f)] px-7 py-3 text-sm font-semibold text-white shadow-[0_8px_30px_-8px_rgba(255,106,43,0.7)] transition-all hover:brightness-110 active:scale-95"
            >
              <Compass className="h-4 w-4" /> Enter the walkthrough
            </button>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-[var(--fg-muted)]">
              <span className="flex items-center gap-1.5"><MousePointer2 className="h-3.5 w-3.5" /> Drag to look</span>
              <span className="flex items-center gap-1.5"><Move className="h-3.5 w-3.5" /> WASD / buttons to walk</span>
              <span className="flex items-center gap-1.5"><Compass className="h-3.5 w-3.5" /> Tap a room to jump</span>
            </div>
            <Link
              href="/tours"
              className="mt-6 inline-flex items-center gap-1.5 text-xs text-[var(--fg-muted)] transition-colors hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to all tours
            </Link>
          </div>
        </div>
      )}

      {entered && (
        <>
          {/* top bar */}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 p-4">
            <div className="flex items-center gap-2">
              <Link
                href="/tours"
                className={cn("pointer-events-auto grid h-9 w-9 place-items-center text-white transition-colors hover:bg-black/70", chip)}
                aria-label="Exit tour"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
              <div className={cn("pointer-events-auto px-3 py-1.5", chip)}>
                <p className="text-xs font-medium text-white">{tour.projectName}</p>
                <p className="font-mono text-[10px] text-[var(--fg-muted)]">{tour.config}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span
                className="flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium backdrop-blur"
                style={{ borderColor: "rgba(255,106,43,0.4)", background: "rgba(255,106,43,0.14)", color: "#ffcba6" }}
              >
                <Compass className="h-3.5 w-3.5" /> {room.name}
              </span>
              <button
                onClick={() => setShowHelp((v) => !v)}
                className={cn("pointer-events-auto grid h-9 w-9 place-items-center text-white transition-colors hover:bg-black/70", chip)}
                aria-label="Help"
              >
                <Info className="h-4 w-4" />
              </button>
              <button
                onClick={toggleFs}
                className={cn("pointer-events-auto grid h-9 w-9 place-items-center text-white transition-colors hover:bg-black/70", chip)}
                aria-label="Toggle fullscreen"
              >
                {fs ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* room blurb */}
          <div className="pointer-events-none absolute left-4 top-20 z-20 max-w-xs">
            <div className="rounded-xl border border-white/10 bg-black/45 px-3.5 py-2.5 backdrop-blur">
              <p className="text-xs leading-relaxed text-[var(--fg-muted)]">{room.blurb}</p>
            </div>
          </div>

          {/* help panel */}
          {showHelp && (
            <div className="animate-scale-in absolute right-4 top-16 z-30 w-64 rounded-xl border border-white/10 bg-black/75 p-4 text-sm backdrop-blur">
              <p className="font-semibold text-white">How to move</p>
              <ul className="mt-2 space-y-1.5 text-xs text-[var(--fg-muted)]">
                <li>• <b className="text-white">Drag</b> anywhere to look around</li>
                <li>• <b className="text-white">W A S D</b> or arrow keys to walk</li>
                <li>• <b className="text-white">Scroll</b> to glide forward / back</li>
                <li>• Use the <b className="text-white">D-pad</b> on touch devices</li>
                <li>• Tap a <b style={{ color: "#ffcba6" }}>room label</b> to teleport</li>
              </ul>
            </div>
          )}

          {/* room jump chips */}
          <div className="pointer-events-none absolute inset-x-0 bottom-24 z-20 flex justify-center px-4 sm:bottom-6 sm:left-4 sm:right-auto sm:justify-start">
            <div className="pointer-events-auto flex max-w-full flex-wrap gap-1.5 rounded-2xl border border-white/10 bg-black/50 p-1.5 backdrop-blur">
              {tour.rooms.map((r) => (
                <button
                  key={r.id}
                  onClick={() => goTo(r.view.pos, r.view.yaw)}
                  className={cn(
                    "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                    room.id === r.id ? "text-white" : "text-[var(--fg-muted)] hover:bg-white/10 hover:text-white"
                  )}
                  style={room.id === r.id ? { background: "rgba(255,106,43,0.2)", color: "#ffcba6" } : undefined}
                >
                  {r.name}
                </button>
              ))}
            </div>
          </div>

          {/* minimap */}
          <div className="absolute bottom-4 right-4 z-20 hidden rounded-xl border border-white/10 bg-black/55 p-2 backdrop-blur sm:block">
            <svg width={MW} height={MH} className="overflow-visible">
              <rect x={0} y={0} width={MW} height={MH} rx={4} fill="#0b0b14" stroke="#23232f" />
              {tour.rooms.map((r) => (
                <rect
                  key={r.id}
                  x={mapX(r.center[0] - r.size[0] / 2)}
                  y={mapY(r.center[1] - r.size[1] / 2)}
                  width={(r.size[0] / (maxX - minX)) * MW}
                  height={(r.size[1] / (maxZ - minZ)) * MH}
                  rx={2}
                  fill={room.id === r.id ? "rgba(255,106,43,0.18)" : "rgba(255,255,255,0.05)"}
                  stroke={room.id === r.id ? "#ff6a2b" : "#33333f"}
                  strokeWidth={1}
                />
              ))}
              <line x1={camX} y1={camY} x2={camX + dirX * 16} y2={camY + dirY * 16} stroke="#ff6a2b" strokeWidth={2} />
              <circle cx={camX} cy={camY} r={4} fill="#ff6a2b" stroke="#0b0b14" strokeWidth={1.5} />
            </svg>
          </div>

          {/* d-pad */}
          <div className="absolute bottom-4 left-1/2 z-20 -translate-x-1/2 sm:right-44 sm:left-auto sm:translate-x-0">
            <div className="grid grid-cols-3 grid-rows-2 gap-1.5">
              <div />
              <DpadBtn {...hold(1, 0)} label="Forward"><ChevronUp className="h-5 w-5" /></DpadBtn>
              <div />
              <DpadBtn {...hold(0, -1)} label="Left"><ChevronLeft className="h-5 w-5" /></DpadBtn>
              <DpadBtn {...hold(-1, 0)} label="Back"><ChevronDown className="h-5 w-5" /></DpadBtn>
              <DpadBtn {...hold(0, 1)} label="Right"><ChevronRight className="h-5 w-5" /></DpadBtn>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function DpadBtn({
  children,
  label,
  ...handlers
}: {
  children: React.ReactNode;
  label: string;
} & React.HTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      aria-label={label}
      className="grid h-11 w-11 touch-none select-none place-items-center rounded-xl border border-white/12 bg-black/55 text-white backdrop-blur transition-colors hover:bg-black/75 active:bg-[rgba(255,106,43,0.3)]"
      {...handlers}
    >
      {children}
    </button>
  );
}
