import { forwardRef, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

interface ShipProps {
  speed?: number;
  boost?: boolean;
}

export const Ship = forwardRef<THREE.Group, ShipProps>(function Ship({ speed = 0, boost = false }, ref) {
  const ring = useRef<THREE.Group>(null);
  const engineFlames = useRef<THREE.Group>(null);
  const speedRef = useRef(speed);
  const boostRef = useRef(boost);
  const moduleAngles = useMemo(
    () => Array.from({ length: 12 }, (_, index) => (index / 12) * Math.PI * 2),
    []
  );

  useFrame((_, dt) => {
    speedRef.current = THREE.MathUtils.damp(speedRef.current, speed, 6, dt);
    boostRef.current = boost;
    const thrust = THREE.MathUtils.clamp(speedRef.current / 380, 0.18, 1.45);
    if (ring.current) ring.current.rotation.z += dt * (0.08 + thrust * 0.34);
    if (engineFlames.current) {
      const flicker = 0.86 + Math.sin(performance.now() * 0.018) * 0.14;
      engineFlames.current.scale.setScalar((boostRef.current ? 1.55 : 1) * thrust * flicker);
      engineFlames.current.children.forEach((child) => {
        if (child instanceof THREE.Mesh && child.material instanceof THREE.Material) {
          child.material.opacity = THREE.MathUtils.clamp(0.3 + thrust * 0.38, 0.25, 0.86);
        }
      });
    }
  });

  return (
    <group ref={ref} scale={1.1}>
      <group ref={ring}>
        <mesh>
          <torusGeometry args={[4.2, 0.08, 10, 96]} />
          <meshStandardMaterial color="#aeb7bc" metalness={0.82} roughness={0.27} />
        </mesh>

        {moduleAngles.map((angle, index) => {
          const x = Math.cos(angle) * 4.2;
          const y = Math.sin(angle) * 4.2;
          const rot = angle + Math.PI / 2;
          const isEngine = index % 3 === 1;
          return (
            <group key={angle} position={[x, y, 0]} rotation={[0, 0, rot]}>
              <mesh castShadow>
                <boxGeometry args={[1.05, isEngine ? 1.45 : 1.1, 0.62]} />
                <meshStandardMaterial color={isEngine ? "#8f9aa1" : "#c3cbd0"} metalness={0.62} roughness={0.36} />
              </mesh>
              <mesh position={[0, -0.52, 0.34]}>
                <boxGeometry args={[0.76, 0.14, 0.05]} />
                <meshStandardMaterial color="#18222a" metalness={0.2} roughness={0.2} emissive="#254d66" emissiveIntensity={0.18} />
              </mesh>
              <mesh position={[0, isEngine ? 0.82 : 0.62, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.2, 0.28, 0.42, 18]} />
                <meshStandardMaterial color="#6d7880" metalness={0.8} roughness={0.24} />
              </mesh>
            </group>
          );
        })}
      </group>

      <mesh castShadow position={[0, 0, 0.18]}>
        <cylinderGeometry args={[0.52, 0.68, 5.4, 24]} />
        <meshStandardMaterial color="#9ca8af" metalness={0.76} roughness={0.31} />
      </mesh>

      <group position={[0, -0.4, -3.2]} rotation={[0.22, 0, 0]}>
        <mesh castShadow>
          <boxGeometry args={[1.25, 0.42, 2.2]} />
          <meshStandardMaterial color="#cbd2d5" metalness={0.55} roughness={0.26} />
        </mesh>
        <mesh position={[0, 0.06, -1.32]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.68, 1.3, 4]} />
          <meshStandardMaterial color="#7a858d" metalness={0.58} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.02, -2.16]}>
          <sphereGeometry args={[0.22, 20, 20]} />
          <meshBasicMaterial color="#8df0ff" transparent opacity={0.72} />
        </mesh>
      </group>

      <group ref={engineFlames} position={[0, 0, 3.25]}>
        {[[-0.42, 0], [0.42, 0], [0, 0.42], [0, -0.42]].map(([x, y]) => (
          <mesh key={`${x}-${y}`} position={[x, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.13, 0.22, 0.58, 16]} />
            <meshBasicMaterial color="#61ddff" transparent opacity={0.74} blending={THREE.AdditiveBlending} />
          </mesh>
        ))}
        <pointLight color="#68e6ff" intensity={boost ? 55 : 28} distance={24} />
      </group>
    </group>
  );
});
