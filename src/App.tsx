import { Canvas } from "@react-three/fiber";
import { useState } from "react";
import { InterstellarGame } from "./components/InterstellarGame";
import { HUD, type HudState } from "./components/HUD";

const initialHud: HudState = {
  title: "Earth Launch",
  body: "Ignition sequence complete. Follow the trajectory through the solar system toward Saturn.",
  phase: "launch",
  speed: 0,
  distance: 0,
  scanProgress: 0,
  prompt: "Hold W to thrust. Use A/D or arrow keys to steer.",
  warning: ""
};

export default function App() {
  const [hud, setHud] = useState<HudState>(initialHud);

  return (
    <main className="app-shell">
      <Canvas
        shadows
        dpr={[1, 1.75]}
        camera={{ position: [0, 18, 48], fov: 62, near: 0.1, far: 24000 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
      >
        <InterstellarGame onHudUpdate={setHud} />
      </Canvas>
      <HUD state={hud} />
    </main>
  );
}
