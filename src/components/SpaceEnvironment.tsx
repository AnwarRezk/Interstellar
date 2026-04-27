import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";

function seededNoise(seed: number) {
  let value = seed % 2147483647;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

export function Starfield() {
  const points = useRef<THREE.Points>(null);
  const { camera } = useThree();
  const geometry = useMemo(() => {
    const random = seededNoise(1901);
    const positions = new Float32Array(3200 * 3);
    const colors = new Float32Array(3200 * 3);
    const color = new THREE.Color();

    for (let i = 0; i < 3200; i += 1) {
      const radius = 1500 + random() * 1800;
      const theta = random() * Math.PI * 2;
      const phi = Math.acos(2 * random() - 1);
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.cos(phi);
      positions[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta) - 800;

      color.set(random() > 0.8 ? "#b9dfff" : random() > 0.55 ? "#fff1cc" : "#ffffff");
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }

    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    buffer.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return buffer;
  }, []);

  useFrame((_, dt) => {
    if (!points.current) return;
    points.current.position.copy(camera.position);
    points.current.rotation.y += dt * 0.003;
  });

  return (
    <points ref={points} geometry={geometry}>
      <pointsMaterial size={2.2} sizeAttenuation vertexColors transparent opacity={0.92} />
    </points>
  );
}

export function WormholeTunnel({ active }: { active: boolean }) {
  const group = useRef<THREE.Group>(null);
  const { camera } = useThree();
  const direction = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, dt) => {
    if (!group.current) return;
    camera.getWorldDirection(direction);
    group.current.position.copy(camera.position).addScaledVector(direction, 72);
    group.current.rotation.z += dt * 2.3;
    group.current.scale.setScalar(THREE.MathUtils.damp(group.current.scale.x, active ? 1 : 0.001, 8, dt));
  });

  return (
    <group ref={group} scale={0.001}>
      {Array.from({ length: 18 }, (_, index) => (
        <mesh key={index} position={[0, 0, -index * 18]} rotation={[0, 0, index * 0.38]}>
          <torusGeometry args={[10 + index * 1.8, 0.08, 8, 88]} />
          <meshBasicMaterial
            color={index % 2 ? "#8bdcff" : "#f4d7ff"}
            transparent
            opacity={active ? 0.48 : 0}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}
    </group>
  );
}
