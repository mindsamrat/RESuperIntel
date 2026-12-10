"use client";

import * as React from "react";
import type { RoomKind, TourPalette } from "@/data/tours";

const WOOD = "#6b4f38";
const WOOD_DARK = "#4f3a28";
const WHITE = "#e6e3dc";
const METAL = "#8a94a6";
const PLANT = "#3f7d4f";
const GLASS = "#bfe6ff";

type Vec3 = [number, number, number];

function Box({
  args,
  position,
  color,
  rotation,
  roughness = 0.8,
  metalness = 0,
  emissive,
  emissiveIntensity = 0,
}: {
  args: Vec3;
  position: Vec3;
  color: string;
  rotation?: Vec3;
  roughness?: number;
  metalness?: number;
  emissive?: string;
  emissiveIntensity?: number;
}) {
  return (
    <mesh position={position} rotation={rotation} castShadow receiveShadow>
      <boxGeometry args={args} />
      <meshStandardMaterial
        color={color}
        roughness={roughness}
        metalness={metalness}
        emissive={emissive}
        emissiveIntensity={emissiveIntensity}
      />
    </mesh>
  );
}

function Sofa({ fabric }: { fabric: string }) {
  return (
    <group>
      <Box args={[2.2, 0.4, 0.9]} position={[0, 0.35, 0]} color={fabric} />
      <Box args={[2.2, 0.6, 0.22]} position={[0, 0.65, -0.34]} color={fabric} />
      <Box args={[0.22, 0.5, 0.9]} position={[-1.1, 0.5, 0]} color={fabric} />
      <Box args={[0.22, 0.5, 0.9]} position={[1.1, 0.5, 0]} color={fabric} />
      <Box args={[0.95, 0.16, 0.8]} position={[-0.55, 0.5, 0.02]} color={fabric} roughness={0.95} />
      <Box args={[0.95, 0.16, 0.8]} position={[0.55, 0.5, 0.02]} color={fabric} roughness={0.95} />
    </group>
  );
}

function Bed({ fabric }: { fabric: string }) {
  return (
    <group>
      <Box args={[2, 0.35, 2.2]} position={[0, 0.28, 0]} color={WOOD} />
      <Box args={[2, 0.22, 2.2]} position={[0, 0.5, 0]} color={WHITE} roughness={0.95} />
      <Box args={[2.1, 0.9, 0.16]} position={[0, 0.55, -1.15]} color={fabric} />
      <Box args={[0.7, 0.16, 0.4]} position={[-0.5, 0.66, -0.8]} color={WHITE} roughness={1} />
      <Box args={[0.7, 0.16, 0.4]} position={[0.5, 0.66, -0.8]} color={WHITE} roughness={1} />
      <Box args={[0.4, 0.4, 0.4]} position={[-1.25, 0.2, -0.9]} color={WOOD_DARK} />
      <Box args={[0.4, 0.4, 0.4]} position={[1.25, 0.2, -0.9]} color={WOOD_DARK} />
    </group>
  );
}

function Kitchen({ accent }: { accent: string }) {
  return (
    <group>
      <Box args={[2.2, 0.9, 0.6]} position={[0, 0.45, -0.6]} color={WHITE} roughness={0.5} />
      <Box args={[0.6, 0.9, 1.6]} position={[-0.8, 0.45, 0.2]} color={WHITE} roughness={0.5} />
      <Box args={[2.3, 0.06, 0.65]} position={[0, 0.92, -0.6]} color="#2a2f3a" roughness={0.3} />
      <Box args={[0.65, 0.06, 1.7]} position={[-0.8, 0.92, 0.2]} color="#2a2f3a" roughness={0.3} />
      <Box args={[2.2, 0.6, 0.35]} position={[0, 1.9, -0.78]} color={accent} roughness={0.6} />
      <Box args={[2.2, 0.5, 0.04]} position={[0, 1.35, -0.86]} color={accent} emissive={accent} emissiveIntensity={0.06} />
    </group>
  );
}

function Wardrobe() {
  return (
    <group>
      <Box args={[1.8, 2.2, 0.55]} position={[0, 1.1, 0]} color={WOOD_DARK} roughness={0.6} />
      <Box args={[0.04, 2.1, 0.02]} position={[0, 1.1, 0.29]} color={METAL} metalness={0.8} roughness={0.3} />
    </group>
  );
}

function CoffeeTable() {
  return (
    <group>
      <Box args={[1.1, 0.08, 0.6]} position={[0, 0.4, 0]} color={WOOD} roughness={0.4} />
      <Box args={[0.08, 0.4, 0.08]} position={[-0.5, 0.2, -0.25]} color={WOOD_DARK} />
      <Box args={[0.08, 0.4, 0.08]} position={[0.5, 0.2, -0.25]} color={WOOD_DARK} />
      <Box args={[0.08, 0.4, 0.08]} position={[-0.5, 0.2, 0.25]} color={WOOD_DARK} />
      <Box args={[0.08, 0.4, 0.08]} position={[0.5, 0.2, 0.25]} color={WOOD_DARK} />
    </group>
  );
}

function TvUnit({ accent }: { accent: string }) {
  return (
    <group>
      <Box args={[2, 0.5, 0.45]} position={[0, 0.25, 0]} color={WOOD_DARK} roughness={0.5} />
      <Box args={[1.7, 0.95, 0.06]} position={[0, 1.35, -0.05]} color="#05070c" emissive={accent} emissiveIntensity={0.14} />
    </group>
  );
}

function Plant() {
  return (
    <group>
      <mesh position={[0, 0.25, 0]} castShadow>
        <cylinderGeometry args={[0.16, 0.2, 0.5, 12]} />
        <meshStandardMaterial color="#6b4f38" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.7, 0]} castShadow>
        <sphereGeometry args={[0.35, 16, 16]} />
        <meshStandardMaterial color={PLANT} roughness={1} />
      </mesh>
    </group>
  );
}

function BalconyRail() {
  return (
    <group>
      <Box args={[3, 0.08, 0.08]} position={[0, 1, 0]} color={METAL} metalness={0.7} roughness={0.3} />
      {Array.from({ length: 9 }, (_, i) => (
        <Box
          key={i}
          args={[0.03, 1, 0.03]}
          position={[-1.4 + i * 0.35, 0.5, 0]}
          color={METAL}
          metalness={0.7}
          roughness={0.3}
        />
      ))}
      <mesh position={[1.3, 0.02, 0.2]}>
        <boxGeometry args={[0.5, 0.04, 0.5]} />
        <meshStandardMaterial color={GLASS} transparent opacity={0.25} />
      </mesh>
    </group>
  );
}

/** Renders furniture appropriate to a room kind, centred at the origin. */
export function Furniture({ kind, palette }: { kind: RoomKind; palette: TourPalette }) {
  switch (kind) {
    case "living":
      return (
        <>
          <Sofa fabric={palette.fabric} />
          <CoffeeTable />
          <group position={[0, 0, 2.2]} rotation={[0, Math.PI, 0]}>
            <TvUnit accent={palette.accent} />
          </group>
          <group position={[2, 0, 0]}>
            <Plant />
          </group>
        </>
      );
    case "kitchen":
      return <Kitchen accent={palette.accent} />;
    case "master":
      return (
        <>
          <Bed fabric={palette.fabric} />
          <group position={[1.8, 0, -0.2]} rotation={[0, -Math.PI / 2, 0]}>
            <Wardrobe />
          </group>
        </>
      );
    case "bedroom":
      return (
        <>
          <group scale={0.9}>
            <Bed fabric={palette.fabric} />
          </group>
          <group position={[-1.6, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <Wardrobe />
          </group>
        </>
      );
    case "balcony":
      return (
        <>
          <group position={[0, 0, 0.4]}>
            <BalconyRail />
          </group>
          <group position={[-1.2, 0, -0.2]}>
            <Plant />
          </group>
        </>
      );
    default:
      return null;
  }
}
