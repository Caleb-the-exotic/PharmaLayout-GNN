import React, { useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Html, Line, OrbitControls } from "@react-three/drei";

interface HeroRoomSpec {
  id: string;
  name: string;
  iso: string;
  pressure: string;
  x: number;
  z: number;
  l: number;
  w: number;
  h: number;
  color: string;
}

const HERO_ROOMS: HeroRoomSpec[] = [
  { id: "rms", name: "Raw Material", iso: "CNC", pressure: "+5 Pa", x: -8.5, z: -4.0, l: 5.0, w: 4.5, h: 2.8, color: "#94A3B8" },
  { id: "mal", name: "MAL-01", iso: "ISO 8", pressure: "+15 Pa", x: -3.5, z: -4.0, l: 3.2, w: 4.5, h: 2.6, color: "#FBBF24" },
  { id: "comp", name: "Compounding", iso: "ISO 7", pressure: "+30 Pa", x: 1.5, z: -4.0, l: 6.8, w: 4.5, h: 2.9, color: "#A78BFA" },
  { id: "corr", name: "Clean Corridor Spine", iso: "ISO 8", pressure: "+20 Pa", x: -2.0, z: -0.35, l: 18.0, w: 2.6, h: 2.5, color: "#2185D5" },
  { id: "pal", name: "PAL-01 Airlock", iso: "ISO 7", pressure: "+25 Pa", x: -6.2, z: 3.2, l: 3.8, w: 4.4, h: 2.6, color: "#2DD4BF" },
  { id: "fill", name: "Aseptic Filling Core", iso: "ISO 5", pressure: "+45 Pa", x: -0.3, z: 3.2, l: 7.8, w: 4.4, h: 3.1, color: "#36C5E8" },
  { id: "pack", name: "Packaging & QC", iso: "ISO 8", pressure: "+15 Pa", x: 6.5, z: 3.2, l: 5.6, w: 4.4, h: 2.7, color: "#FBBF24" },
];

const HeroRoom3D: React.FC<{ room: HeroRoomSpec }> = ({ room }) => {
  const wallT = 0.12;
  return (
    <group position={[room.x, 0, room.z]}>
      {/* Floor slab */}
      <mesh position={[0, 0.03, 0]} receiveShadow>
        <boxGeometry args={[room.l, 0.06, room.w]} />
        <meshStandardMaterial color={room.color} transparent opacity={0.35} roughness={0.7} />
      </mesh>

      {/* Boundary outline */}
      <Line
        points={[
          [-room.l / 2, 0.07, -room.w / 2],
          [room.l / 2, 0.07, -room.w / 2],
          [room.l / 2, 0.07, room.w / 2],
          [-room.l / 2, 0.07, room.w / 2],
          [-room.l / 2, 0.07, -room.w / 2],
        ]}
        color={room.color}
        lineWidth={1.6}
      />

      {/* 4 Translucent Walls */}
      <mesh position={[0, room.h / 2, -room.w / 2 + wallT / 2]} castShadow>
        <boxGeometry args={[room.l, room.h, wallT]} />
        <meshStandardMaterial color={room.color} transparent opacity={0.48} roughness={0.5} />
      </mesh>
      <mesh position={[0, room.h / 2, room.w / 2 - wallT / 2]} castShadow>
        <boxGeometry args={[room.l, room.h, wallT]} />
        <meshStandardMaterial color={room.color} transparent opacity={0.48} roughness={0.5} />
      </mesh>
      <mesh position={[-room.l / 2 + wallT / 2, room.h / 2, 0]} castShadow>
        <boxGeometry args={[wallT, room.h, room.w]} />
        <meshStandardMaterial color={room.color} transparent opacity={0.48} roughness={0.5} />
      </mesh>
      <mesh position={[room.l / 2 - wallT / 2, room.h / 2, 0]} castShadow>
        <boxGeometry args={[wallT, room.h, room.w]} />
        <meshStandardMaterial color={room.color} transparent opacity={0.48} roughness={0.5} />
      </mesh>

      {/* Room Label */}
      <Html position={[0, room.h + 0.4, 0]} center distanceFactor={22} zIndexRange={[5, 0]}>
        <div className="px-2 py-0.5 rounded bg-[#0B111D]/90 border border-slate-700/80 text-[10.5px] leading-tight text-white whitespace-nowrap pointer-events-none shadow">
          <span className="font-semibold">{room.name}</span>{" "}
          <span className="text-[#36C5E8] font-mono">{room.iso}</span>{" "}
          <span className="text-slate-400 font-mono">{room.pressure}</span>
        </div>
      </Html>
    </group>
  );
};

export const HeroCleanroom3D: React.FC = () => {
  const [autoRotate, setAutoRotate] = useState(true);

  return (
    <div className="relative isolate w-full h-[380px] sm:h-[440px] rounded-lg bg-[#0B111D] overflow-hidden">
      <div className="absolute top-2.5 right-2.5 z-10 px-2.5 py-1 rounded-md bg-[#101827]/85 border border-slate-700 text-[10px] text-slate-300 pointer-events-none">
        Drag to orbit 3D model
      </div>

      <Canvas shadows camera={{ position: [19, 17, 22], fov: 38, near: 0.1, far: 200 }}>
        <color attach="background" args={["#0B111D"]} />
        <hemisphereLight args={["#E2E8F0", "#0B111D", 0.6]} />
        <ambientLight intensity={0.45} />
        <directionalLight position={[18, 28, 16]} intensity={1.2} castShadow />

        <gridHelper args={[44, 22, "#1E293B", "#131C2E"]} position={[-0.5, 0, 0]} />

        <OrbitControls
          enableZoom={false}
          enablePan={false}
          autoRotate={autoRotate}
          autoRotateSpeed={0.75}
          minPolarAngle={Math.PI / 6}
          maxPolarAngle={Math.PI / 2.2}
          onStart={() => setAutoRotate(false)}
        />

        {HERO_ROOMS.map((room) => (
          <HeroRoom3D key={room.id} room={room} />
        ))}

        {/* 3D Equipment: Storage Tank in Raw Material */}
        <mesh position={[-8.5, 1.0, -4.0]} castShadow>
          <cylinderGeometry args={[0.9, 0.9, 2.0, 24]} />
          <meshStandardMaterial color="#64748B" metalness={0.5} roughness={0.35} />
        </mesh>

        {/* 3D Equipment: Mixing Vessel in Compounding */}
        <mesh position={[1.5, 1.05, -4.0]} castShadow>
          <cylinderGeometry args={[1.05, 1.05, 2.1, 24]} />
          <meshStandardMaterial color="#36C5E8" metalness={0.45} roughness={0.3} />
        </mesh>

        {/* 3D Equipment: Isolator Filler in Aseptic Filling Core */}
        <mesh position={[-0.3, 1.0, 3.2]} castShadow>
          <boxGeometry args={[3.8, 2.0, 1.8]} />
          <meshStandardMaterial color="#22D3EE" metalness={0.35} roughness={0.35} />
        </mesh>

        {/* 3D Equipment: Packaging Line in Packaging & QC */}
        <mesh position={[6.5, 0.85, 3.2]} castShadow>
          <boxGeometry args={[3.2, 1.7, 1.6]} />
          <meshStandardMaterial color="#4ADE80" metalness={0.3} roughness={0.45} />
        </mesh>

        {/* 3D Material Flow Path */}
        <Line
          points={[
            [-8.5, 0.35, -4.0],
            [-3.5, 0.35, -4.0],
            [-3.5, 0.35, -0.35],
            [1.5, 0.35, -0.35],
            [1.5, 0.35, -4.0],
            [-0.3, 0.35, -0.35],
            [-0.3, 0.35, 3.2],
            [6.5, 0.35, 3.2],
          ]}
          color="#34D399"
          lineWidth={2.5}
        />

        {/* 3D Personnel Flow Path */}
        <Line
          points={[
            [-8.5, 0.35, 3.2],
            [-6.2, 0.35, 3.2],
            [-0.3, 0.35, 3.2],
          ]}
          color="#36C5E8"
          lineWidth={2.5}
          dashed
        />
      </Canvas>

      {/* Bottom Legend Bar */}
      <div className="absolute bottom-2.5 left-2.5 right-2.5 z-10 px-3 py-1.5 rounded-md bg-[#101827]/90 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-300 pointer-events-none">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#36C5E8]" /> ISO 5 (+45 Pa)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#A78BFA]" /> ISO 7 (+30 Pa)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#FBBF24]" /> ISO 8 (+15 Pa)
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1 text-[#34D399]">— Material Flow</span>
          <span className="flex items-center gap-1 text-[#36C5E8]">-- Personnel Flow</span>
        </div>
      </div>
    </div>
  );
};
