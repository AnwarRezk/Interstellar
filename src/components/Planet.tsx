import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import type { PlanetVisualKind } from "../data/journey";

interface PlanetProps {
  kind: PlanetVisualKind;
  position: THREE.Vector3 | [number, number, number];
  radius: number;
  label?: string;
}

type VisualBodyProps = Omit<PlanetProps, "kind">;

interface PlanetProfile {
  colors: string[];
  atmosphere: string;
  atmosphereOpacity: number;
  cloudOpacity: number;
  emissive: string;
  emissiveIntensity: number;
  roughness: number;
  metalness: number;
  flattenY: number;
  rotationRate: number;
}

const profiles: Record<string, PlanetProfile> = {
  sun: {
    colors: ["#ffb23d", "#fff1a8", "#ff6f1e", "#fff7cf", "#ffd05a"],
    atmosphere: "#ffd26a",
    atmosphereOpacity: 0.55,
    cloudOpacity: 0,
    emissive: "#ff9a2a",
    emissiveIntensity: 2.2,
    roughness: 0.35,
    metalness: 0,
    flattenY: 1,
    rotationRate: 0.018
  },
  earth: {
    colors: ["#0b4ea2", "#1473c6", "#19683f", "#d9ecf4", "#edf7ff"],
    atmosphere: "#73bfff",
    atmosphereOpacity: 0.24,
    cloudOpacity: 0.44,
    emissive: "#061b34",
    emissiveIntensity: 0.06,
    roughness: 0.72,
    metalness: 0.01,
    flattenY: 1,
    rotationRate: 0.028
  },
  moon: {
    colors: ["#8d8f8f", "#c7c8c4", "#4e5151", "#e4e2dc", "#6d7070"],
    atmosphere: "#d8d8d2",
    atmosphereOpacity: 0.02,
    cloudOpacity: 0,
    emissive: "#000000",
    emissiveIntensity: 0,
    roughness: 0.96,
    metalness: 0,
    flattenY: 1,
    rotationRate: 0.012
  },
  mars: {
    colors: ["#74301f", "#b8542d", "#d8955d", "#4e2119", "#f0b27a"],
    atmosphere: "#d7865c",
    atmosphereOpacity: 0.11,
    cloudOpacity: 0,
    emissive: "#000000",
    emissiveIntensity: 0,
    roughness: 0.92,
    metalness: 0,
    flattenY: 1,
    rotationRate: 0.022
  },
  jupiter: {
    colors: ["#c99154", "#e4c48c", "#7a5135", "#f3dfb5", "#a94e3f"],
    atmosphere: "#f5d9a5",
    atmosphereOpacity: 0.08,
    cloudOpacity: 0,
    emissive: "#1b0d07",
    emissiveIntensity: 0.03,
    roughness: 0.82,
    metalness: 0,
    flattenY: 0.94,
    rotationRate: 0.075
  },
  saturn: {
    colors: ["#c9aa70", "#e8d19a", "#8f7049", "#f6e4bb", "#b78a55"],
    atmosphere: "#f3dca7",
    atmosphereOpacity: 0.08,
    cloudOpacity: 0,
    emissive: "#160f06",
    emissiveIntensity: 0.02,
    roughness: 0.86,
    metalness: 0,
    flattenY: 0.91,
    rotationRate: 0.065
  },
  millerWater: {
    colors: ["#052b6c", "#0878c8", "#0fc0f2", "#b7f8ff", "#ffffff"],
    atmosphere: "#62e5ff",
    atmosphereOpacity: 0.32,
    cloudOpacity: 0.18,
    emissive: "#064a78",
    emissiveIntensity: 0.22,
    roughness: 0.12,
    metalness: 0.02,
    flattenY: 1,
    rotationRate: 0.04
  },
  mannIce: {
    colors: ["#e9eef2", "#b7c2ca", "#f8fbff", "#7e8a93", "#c9d6e0"],
    atmosphere: "#dceeff",
    atmosphereOpacity: 0.2,
    cloudOpacity: 0.28,
    emissive: "#07141d",
    emissiveIntensity: 0.08,
    roughness: 0.95,
    metalness: 0,
    flattenY: 1,
    rotationRate: 0.018
  },
  edmundHabitable: {
    colors: ["#173f84", "#2f7e54", "#9b7847", "#d8eef0", "#385c38"],
    atmosphere: "#8bd4ff",
    atmosphereOpacity: 0.24,
    cloudOpacity: 0.34,
    emissive: "#0e291a",
    emissiveIntensity: 0.07,
    roughness: 0.7,
    metalness: 0,
    flattenY: 1,
    rotationRate: 0.026
  },
  docking: {
    colors: ["#6d7784", "#b5c4cd", "#2f3842", "#f0f6ff"],
    atmosphere: "#9edfff",
    atmosphereOpacity: 0,
    cloudOpacity: 0,
    emissive: "#000000",
    emissiveIntensity: 0,
    roughness: 0.4,
    metalness: 0.75,
    flattenY: 1,
    rotationRate: 0.02
  }
};

function seededNoise(seed: number) {
  let value = seed % 2147483647;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

function drawBlob(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  color: string,
  alpha: number,
  rotation = 0
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(0, 0, radiusX, radiusY, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawStormBand(
  ctx: CanvasRenderingContext2D,
  y: number,
  height: number,
  color: string,
  alpha: number,
  random: () => number
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, y);
  for (let x = 0; x <= ctx.canvas.width; x += 22) {
    const wave = Math.sin(x * 0.017 + y * 0.04) * (height * 0.28);
    ctx.lineTo(x, y + wave + (random() - 0.5) * height * 0.18);
  }
  ctx.lineTo(ctx.canvas.width, y + height);
  ctx.lineTo(0, y + height);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function makeTexture(kind: PlanetVisualKind) {
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = 768;
  const ctx = canvas.getContext("2d")!;
  const profile = profiles[kind] ?? profiles.earth;
  const random = seededNoise(kind.length * 997 + 19);
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, profile.colors[1]);
  gradient.addColorStop(0.48, profile.colors[0]);
  gradient.addColorStop(1, profile.colors[2]);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (kind === "jupiter") {
    for (let y = 0; y < canvas.height; y += 24) {
      const color = profile.colors[Math.floor(random() * 4)];
      drawStormBand(ctx, y, 12 + random() * 28, color, 0.46 + random() * 0.3, random);
    }
    for (let i = 0; i < 120; i += 1) {
      drawBlob(
        ctx,
        random() * canvas.width,
        random() * canvas.height,
        26 + random() * 120,
        2 + random() * 10,
        random() > 0.55 ? "#fff0cc" : "#6f4630",
        0.08 + random() * 0.16
      );
    }
    drawBlob(ctx, canvas.width * 0.67, canvas.height * 0.58, 118, 50, "#a84d3a", 0.86, -0.08);
    drawBlob(ctx, canvas.width * 0.67, canvas.height * 0.58, 72, 26, "#d98968", 0.5, -0.08);
  } else if (kind === "saturn") {
    for (let y = 0; y < canvas.height; y += 20) {
      const color = profile.colors[Math.floor(random() * 4)];
      drawStormBand(ctx, y, 10 + random() * 20, color, 0.28 + random() * 0.22, random);
    }
    for (let i = 0; i < 70; i += 1) {
      drawBlob(
        ctx,
        random() * canvas.width,
        random() * canvas.height,
        48 + random() * 150,
        3 + random() * 10,
        random() > 0.5 ? "#f3e2b3" : "#8e704d",
        0.06 + random() * 0.12
      );
    }
  } else if (kind === "millerWater") {
    for (let i = 0; i < 84; i += 1) {
      ctx.strokeStyle = i % 3 === 0 ? "#d9fcff" : i % 2 ? "#50d9ff" : "#0567ad";
      ctx.globalAlpha = 0.12 + random() * 0.28;
      ctx.lineWidth = 2 + random() * 7;
      const y = random() * canvas.height;
      ctx.beginPath();
      for (let x = 0; x <= canvas.width; x += 28) {
        const wave = Math.sin(x * 0.014 + i * 0.53) * (10 + random() * 22);
        ctx.lineTo(x, y + wave);
      }
      ctx.stroke();
    }
    drawBlob(ctx, canvas.width * 0.42, canvas.height * 0.36, 240, 20, "#e9feff", 0.22);
  } else if (kind === "mannIce") {
    for (let i = 0; i < 125; i += 1) {
      ctx.strokeStyle = random() > 0.62 ? "#ffffff" : random() > 0.32 ? "#8d9aa4" : "#c2d1dc";
      ctx.globalAlpha = 0.16 + random() * 0.28;
      ctx.lineWidth = 1 + random() * 5;
      const x = random() * canvas.width;
      const y = random() * canvas.height;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (random() - 0.5) * 430, y + (random() - 0.5) * 130);
      ctx.stroke();
    }
    for (let i = 0; i < 40; i += 1) {
      drawBlob(
        ctx,
        random() * canvas.width,
        random() * canvas.height,
        36 + random() * 120,
        12 + random() * 42,
        "#f7fbff",
        0.16 + random() * 0.18,
        random() * Math.PI
      );
    }
  } else if (kind === "moon") {
    for (let i = 0; i < 130; i += 1) {
      const shade = profile.colors[Math.floor(random() * profile.colors.length)];
      drawBlob(
        ctx,
        random() * canvas.width,
        random() * canvas.height,
        8 + random() * 42,
        8 + random() * 34,
        shade,
        0.18 + random() * 0.28,
        random() * Math.PI
      );
    }
    for (let i = 0; i < 55; i += 1) {
      drawBlob(
        ctx,
        random() * canvas.width,
        random() * canvas.height,
        6 + random() * 24,
        4 + random() * 16,
        "#252727",
        0.16 + random() * 0.2
      );
    }
  } else {
    const count = kind === "mars" ? 110 : 150;
    for (let i = 0; i < count; i += 1) {
      const color =
        kind === "earth"
          ? random() > 0.62
            ? profile.colors[2]
            : random() > 0.84
              ? profile.colors[3]
              : profile.colors[0]
          : kind === "mars"
            ? profile.colors[Math.floor(random() * 5)]
            : random() > 0.62
              ? profile.colors[2]
              : random() > 0.28
                ? profile.colors[1]
                : profile.colors[4];
      drawBlob(
        ctx,
        random() * canvas.width,
        random() * canvas.height,
        18 + random() * (kind === "mars" ? 80 : 140),
        8 + random() * (kind === "mars" ? 40 : 78),
        color,
        0.18 + random() * 0.36,
        random() * Math.PI
      );
    }

    if (kind === "mars") {
      for (let i = 0; i < 35; i += 1) {
        drawBlob(
          ctx,
          random() * canvas.width,
          random() * canvas.height,
          8 + random() * 24,
          8 + random() * 24,
          "#2c1511",
          0.14 + random() * 0.2
        );
      }
      drawBlob(ctx, canvas.width * 0.5, canvas.height * 0.08, 210, 32, "#f1d3a5", 0.46);
    }
  }

  ctx.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 8;
  return texture;
}

function makeCloudTexture(kind: PlanetVisualKind) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  const random = seededNoise(kind.length * 1231 + 7);

  for (let i = 0; i < 95; i += 1) {
    const color =
      kind === "mannIce"
        ? "#ffffff"
        : kind === "millerWater"
          ? "#c8f8ff"
          : "#f4fbff";
    drawBlob(
      ctx,
      random() * canvas.width,
      random() * canvas.height,
      28 + random() * 160,
      8 + random() * 36,
      color,
      0.12 + random() * 0.22,
      random() * Math.PI
    );
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;
  return texture;
}

function makeRingTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createLinearGradient(0, 0, canvas.width, 0);
  gradient.addColorStop(0, "rgba(255,245,210,0)");
  gradient.addColorStop(0.08, "rgba(224,202,156,0.28)");
  gradient.addColorStop(0.24, "rgba(255,239,193,0.74)");
  gradient.addColorStop(0.45, "rgba(78,61,43,0.22)");
  gradient.addColorStop(0.52, "rgba(12,10,8,0.05)");
  gradient.addColorStop(0.62, "rgba(236,216,170,0.64)");
  gradient.addColorStop(0.86, "rgba(196,166,116,0.34)");
  gradient.addColorStop(1, "rgba(255,245,210,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function Label({ text, radius }: { text: string; radius: number }) {
  const { camera } = useThree();
  const sprite = useRef<THREE.Sprite>(null);
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext("2d")!;
    ctx.font = "600 42px Inter, Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "rgba(73, 177, 255, 0.9)";
    ctx.shadowBlur = 18;
    ctx.fillStyle = "#f4fbff";
    ctx.fillText(text, 256, 64);
    const labelTexture = new THREE.CanvasTexture(canvas);
    labelTexture.colorSpace = THREE.SRGBColorSpace;
    return labelTexture;
  }, [text]);

  useFrame(() => {
    if (!sprite.current) return;
    const distance = camera.position.distanceTo(sprite.current.getWorldPosition(new THREE.Vector3()));
    const maxDistance = Math.max(260, radius * 7.2);
    const minDistance = Math.max(80, radius * 1.5);
    const fadeIn = 1 - THREE.MathUtils.smoothstep(distance, minDistance, maxDistance);
    sprite.current.material.opacity = fadeIn;
    sprite.current.visible = fadeIn > 0.03;
  });

  return (
    <sprite ref={sprite} position={[0, radius * 1.35, 0]} scale={[radius * 1.8, radius * 0.45, 1]}>
      <spriteMaterial map={texture} transparent depthWrite={false} opacity={0} />
    </sprite>
  );
}

export function Planet({ kind, position, radius, label }: PlanetProps) {
  const group = useRef<THREE.Group>(null);
  const clouds = useRef<THREE.Mesh>(null);
  const texture = useMemo(() => makeTexture(kind), [kind]);
  const cloudTexture = useMemo(() => makeCloudTexture(kind), [kind]);
  const profile = profiles[kind] ?? profiles.earth;

  useFrame((_, dt) => {
    if (!group.current) return;
    group.current.rotation.y += dt * profile.rotationRate;
    if (clouds.current) clouds.current.rotation.y += dt * profile.rotationRate * 1.8;
  });

  if (kind === "gargantua") {
    return <Gargantua position={position} radius={radius} label={label} />;
  }

  if (kind === "sun") {
    return <Sun position={position} radius={radius} label={label} />;
  }

  if (kind === "wormhole") {
    return <Wormhole position={position} radius={radius} label={label} />;
  }

  if (kind === "asteroidBelt") {
    return <AsteroidBelt position={position} radius={radius} label={label} />;
  }

  if (kind === "docking") {
    return <DockingWaypoint position={position} radius={radius} label={label} />;
  }

  const surfaceScale: [number, number, number] = [1, profile.flattenY, 1];
  const bumpStrength =
    kind === "mars" || kind === "moon"
      ? 0.65
      : kind === "mannIce"
        ? 0.42
        : kind === "edmundHabitable"
          ? 0.18
          : 0.05;

  return (
    <group ref={group} position={position}>
      <mesh castShadow receiveShadow scale={surfaceScale}>
        <sphereGeometry args={[radius, 96, 96]} />
        <meshStandardMaterial
          map={texture}
          bumpMap={texture}
          bumpScale={bumpStrength}
          roughness={profile.roughness}
          metalness={profile.metalness}
          emissive={profile.emissive}
          emissiveIntensity={profile.emissiveIntensity}
        />
      </mesh>

      {profile.atmosphereOpacity > 0 ? (
        <mesh scale={surfaceScale}>
          <sphereGeometry args={[radius * 1.035, 64, 64]} />
          <meshBasicMaterial
            color={profile.atmosphere}
            transparent
            opacity={profile.atmosphereOpacity}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ) : null}

      {profile.cloudOpacity > 0 ? (
        <mesh ref={clouds} scale={surfaceScale}>
          <sphereGeometry args={[radius * 1.022, 64, 64]} />
          <meshBasicMaterial
            map={cloudTexture}
            transparent
            opacity={profile.cloudOpacity}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ) : null}

      {kind === "saturn" ? <SaturnRings radius={radius} /> : null}
      {kind === "millerWater" ? <TidalGlints radius={radius} /> : null}
      {label ? <Label text={label} radius={radius} /> : null}
    </group>
  );
}

function SaturnRings({ radius }: { radius: number }) {
  const texture = useMemo(() => makeRingTexture(), []);
  const particles = useRef<THREE.InstancedMesh>(null);
  const matrix = useMemo(() => new THREE.Matrix4(), []);
  const dust = useMemo(() => {
    const random = seededNoise(7477);
    return Array.from({ length: 180 }, () => {
      const angle = random() * Math.PI * 2;
      const band = radius * (1.38 + random() * 1.2);
      return {
        position: new THREE.Vector3(Math.cos(angle) * band, Math.sin(angle) * band, (random() - 0.5) * 2.2),
        scale: 0.28 + random() * 1.1
      };
    });
  }, [radius]);

  useFrame(() => {
    if (!particles.current) return;
    dust.forEach((grain, index) => {
      matrix.compose(grain.position, new THREE.Quaternion(), new THREE.Vector3(grain.scale, grain.scale, grain.scale));
      particles.current!.setMatrixAt(index, matrix);
    });
    particles.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group rotation={[Math.PI / 2.18, 0.12, 0.18]}>
      <mesh>
        <ringGeometry args={[radius * 1.28, radius * 2.72, 224]} />
        <meshStandardMaterial
          map={texture}
          color="#f1d9aa"
          transparent
          opacity={0.84}
          side={THREE.DoubleSide}
          roughness={0.56}
          depthWrite={false}
        />
      </mesh>
      <mesh>
        <ringGeometry args={[radius * 1.78, radius * 1.92, 224]} />
        <meshBasicMaterial color="#050403" transparent opacity={0.45} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <instancedMesh ref={particles} args={[undefined, undefined, dust.length]} frustumCulled={false}>
        <sphereGeometry args={[1, 8, 8]} />
        <meshBasicMaterial color="#fff1c8" transparent opacity={0.5} />
      </instancedMesh>
    </group>
  );
}

function TidalGlints({ radius }: { radius: number }) {
  const group = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (group.current) group.current.rotation.y -= dt * 0.09;
  });

  return (
    <group ref={group}>
      {[0.98, 1.01].map((scale, index) => (
        <mesh key={scale} rotation={[Math.PI / 2.1 + index * 0.3, 0.2, 0.1]}>
          <torusGeometry args={[radius * scale, radius * 0.008, 8, 160]} />
          <meshBasicMaterial
            color={index === 0 ? "#ffffff" : "#8df2ff"}
            transparent
            opacity={0.48}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}
    </group>
  );
}

function Sun({ position, radius, label }: VisualBodyProps) {
  const group = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (group.current) group.current.rotation.y += dt * 0.018;
  });

  return (
    <group ref={group} position={position}>
      <pointLight color="#ffd27a" intensity={1800} distance={1500} />
      <mesh>
        <sphereGeometry args={[radius, 80, 80]} />
        <meshBasicMaterial color="#ffb33d" />
      </mesh>
      {[1.08, 1.24, 1.46].map((scale, index) => (
        <mesh key={scale}>
          <sphereGeometry args={[radius * scale, 64, 64]} />
          <meshBasicMaterial
            color={index === 0 ? "#fff1a8" : index === 1 ? "#ff9a2a" : "#ff5f1c"}
            transparent
            opacity={index === 0 ? 0.22 : 0.08}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ))}
      <mesh rotation={[Math.PI / 2.2, 0.2, 0]}>
        <torusGeometry args={[radius * 1.62, radius * 0.018, 12, 180]} />
        <meshBasicMaterial color="#fff0a0" transparent opacity={0.18} blending={THREE.AdditiveBlending} />
      </mesh>
      {label ? <Label text={label} radius={radius} /> : null}
    </group>
  );
}

function Wormhole({ position, radius, label }: VisualBodyProps) {
  const group = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (!group.current) return;
    group.current.rotation.y += dt * 0.7;
    group.current.rotation.z -= dt * 0.34;
  });

  return (
    <group ref={group} position={position}>
      <pointLight color="#b28cff" intensity={360} distance={430} />
      <mesh>
        <sphereGeometry args={[radius, 80, 80]} />
        <meshBasicMaterial
          color="#8f6dff"
          transparent
          opacity={0.17}
          wireframe
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      {[0.55, 0.82, 1.08, 1.32].map((scale, index) => (
        <mesh key={scale} rotation={[Math.PI / 2 + index * 0.38, index * 0.7, 0]}>
          <torusGeometry args={[radius * scale, radius * (0.025 + index * 0.004), 16, 140]} />
          <meshBasicMaterial
            color={index % 2 ? "#fff0ae" : "#78cfff"}
            transparent
            opacity={0.62}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}
      {label ? <Label text={label} radius={radius} /> : null}
    </group>
  );
}

function Gargantua({ position, radius, label }: VisualBodyProps) {
  const disk = useRef<THREE.Group>(null);
  const lens = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (disk.current) disk.current.rotation.z += dt * 0.14;
    if (lens.current) lens.current.rotation.z -= dt * 0.045;
    if (halo.current) halo.current.rotation.y += dt * 0.025;
  });

  return (
    <group position={position}>
      <pointLight color="#ffcf7a" intensity={1620} distance={1500} />
      <mesh>
        <sphereGeometry args={[radius, 96, 96]} />
        <meshBasicMaterial color="#000000" />
      </mesh>
      <mesh>
        <sphereGeometry args={[radius * 0.992, 96, 96]} />
        <meshBasicMaterial color="#000000" />
      </mesh>
      <mesh>
        <sphereGeometry args={[radius * 1.035, 80, 80]} />
        <meshBasicMaterial
          color="#fff1b3"
          transparent
          opacity={0.16}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      <mesh>
        <torusGeometry args={[radius * 1.08, radius * 0.012, 18, 220]} />
        <meshBasicMaterial color="#fff7c9" transparent opacity={0.78} blending={THREE.AdditiveBlending} />
      </mesh>
      <group ref={disk} rotation={[Math.PI / 2.08, 0.18, 0.23]}>
        {[1.18, 1.32, 1.48, 1.72, 2.06, 2.52, 3.08].map((scale, index) => (
          <mesh key={scale}>
            <torusGeometry args={[radius * scale, radius * (0.045 + index * 0.012), 24, 260]} />
            <meshBasicMaterial
              color={
                index === 0
                  ? "#fff9c7"
                  : index === 1
                    ? "#ffcf76"
                    : index === 2
                      ? "#ff8739"
                      : index === 3 || index === 4
                        ? "#b94323"
                        : "#67cfff"
              }
              transparent
              opacity={index >= 5 ? 0.16 : 0.58}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        ))}
        <GargantuaAccretionParticles radius={radius} />
      </group>
      <group ref={lens}>
        {[1.42, 1.9, 2.82, 4.1].map((scale, index) => (
          <mesh key={scale} rotation={[index * 0.42, Math.PI / 2 + index * 0.2, 0]}>
            <torusGeometry args={[radius * scale, radius * 0.008, 12, 220]} />
            <meshBasicMaterial
              color={index === 2 ? "#6ccfff" : "#ffe29a"}
              transparent
              opacity={index === 0 ? 0.34 : index === 3 ? 0.08 : 0.18}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>
      <group ref={halo}>
        {[2.2, 3.4, 5.2].map((scale, index) => (
          <mesh key={scale} rotation={[Math.PI / 2 + index * 0.35, index * 0.6, 0]}>
            <torusGeometry args={[radius * scale, radius * 0.004, 8, 240]} />
            <meshBasicMaterial
              color={index % 2 ? "#ffc46d" : "#82d8ff"}
              transparent
              opacity={index === 0 ? 0.2 : 0.08}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>
      {label ? <Label text={label} radius={radius} /> : null}
    </group>
  );
}

function GargantuaAccretionParticles({ radius }: { radius: number }) {
  const hotMatter = useRef<THREE.InstancedMesh>(null);
  const coolMatter = useRef<THREE.InstancedMesh>(null);
  const matrix = useMemo(() => new THREE.Matrix4(), []);
  const quaternion = useMemo(() => new THREE.Quaternion(), []);
  const hot = useMemo(() => makeAccretionParticles(radius, 260, 1.18, 2.0, 1.6), [radius]);
  const cool = useMemo(() => makeAccretionParticles(radius, 220, 1.9, 3.35, 0.85), [radius]);

  useFrame((_, dt) => {
    updateAccretionMesh(hotMatter.current, hot, matrix, quaternion, dt, radius);
    updateAccretionMesh(coolMatter.current, cool, matrix, quaternion, dt, radius);
  });

  return (
    <>
      <instancedMesh ref={hotMatter} args={[undefined, undefined, hot.length]} frustumCulled={false}>
        <sphereGeometry args={[1, 8, 8]} />
        <meshBasicMaterial color="#fff0a8" transparent opacity={0.72} blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={coolMatter} args={[undefined, undefined, cool.length]} frustumCulled={false}>
        <sphereGeometry args={[1, 8, 8]} />
        <meshBasicMaterial color="#ff6f2c" transparent opacity={0.42} blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>
    </>
  );
}

function makeAccretionParticles(
  radius: number,
  count: number,
  innerBand: number,
  outerBand: number,
  speedMultiplier: number
) {
  const random = seededNoise(Math.round(radius * 17 + count * 31 + innerBand * 100));
  return Array.from({ length: count }, () => {
    const band = radius * (innerBand + random() * (outerBand - innerBand));
    return {
      angle: random() * Math.PI * 2,
      band,
      verticalOffset: (random() - 0.5) * radius * 0.05,
      scale: radius * (0.006 + random() * 0.018),
      speed: speedMultiplier * (0.18 + random() * 0.34) * (radius / band)
    };
  });
}

function updateAccretionMesh(
  mesh: THREE.InstancedMesh | null,
  particles: ReturnType<typeof makeAccretionParticles>,
  matrix: THREE.Matrix4,
  quaternion: THREE.Quaternion,
  dt: number,
  radius: number
) {
  if (!mesh) return;
  particles.forEach((particle, index) => {
    particle.angle += particle.speed * dt;
    const pulse = 0.78 + Math.sin(performance.now() * 0.006 + index) * 0.22;
    const position = new THREE.Vector3(
      Math.cos(particle.angle) * particle.band,
      Math.sin(particle.angle) * particle.band,
      particle.verticalOffset + Math.sin(particle.angle * 3 + index) * radius * 0.01
    );
    const scale = new THREE.Vector3(particle.scale * 1.8, particle.scale * 0.42, particle.scale).multiplyScalar(pulse);
    matrix.compose(position, quaternion, scale);
    mesh.setMatrixAt(index, matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
}

function DockingWaypoint({ position, radius, label }: VisualBodyProps) {
  const group = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (group.current) group.current.rotation.z += dt * 0.18;
  });

  return (
    <group ref={group} position={position}>
      <pointLight color="#9edfff" intensity={110} distance={180} />
      <mesh>
        <torusGeometry args={[radius, 1.2, 12, 96]} />
        <meshStandardMaterial color="#b8c8d0" metalness={0.7} roughness={0.32} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[radius * 0.62, 0.75, 12, 80]} />
        <meshStandardMaterial color="#6e8291" metalness={0.8} roughness={0.28} />
      </mesh>
      {label ? <Label text={label} radius={radius} /> : null}
    </group>
  );
}

function AsteroidBelt({ position, radius, label }: VisualBodyProps) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const matrix = useMemo(() => new THREE.Matrix4(), []);
  const asteroids = useMemo(() => {
    const random = seededNoise(4109);
    return Array.from({ length: 420 }, () => {
      const angle = random() * Math.PI * 2;
      const spread = radius * (0.32 + random() * 0.95);
      return {
        position: new THREE.Vector3(
          Math.cos(angle) * spread,
          (random() - 0.5) * 74,
          (random() - 0.5) * radius * 2.2
        ),
        scale: 0.7 + random() * 5.4,
        rotation: new THREE.Euler(random() * Math.PI, random() * Math.PI, random() * Math.PI)
      };
    });
  }, [radius]);

  useFrame((_, dt) => {
    if (!mesh.current) return;
    asteroids.forEach((asteroid, index) => {
      asteroid.rotation.x += dt * 0.08;
      asteroid.rotation.y += dt * 0.05;
      matrix.compose(
        asteroid.position,
        new THREE.Quaternion().setFromEuler(asteroid.rotation),
        new THREE.Vector3(asteroid.scale, asteroid.scale * 0.72, asteroid.scale * 1.2)
      );
      mesh.current!.setMatrixAt(index, matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group position={position}>
      <instancedMesh ref={mesh} args={[undefined, undefined, asteroids.length]} frustumCulled={false}>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#8a7b68" roughness={0.95} />
      </instancedMesh>
      {label ? <Label text={label} radius={30} /> : null}
    </group>
  );
}
