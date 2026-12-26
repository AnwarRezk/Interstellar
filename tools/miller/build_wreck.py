"""Build what is left of Relay Four, for the game, in Blender.

    python tools/miller/build_wreck.py            # writes src/assets/wreck.glb

Each top-level object is placed by the game (src/lowwater/Scene.tsx): `mast` and
`dish` are scenery, and `antenna`, `cell`, `memory` and `drum` can be picked up.
Origins are on the sand. The shapes come from build_wave.py, so the rendered
film and the game show the same wreck.
"""

import math
import sys
from pathlib import Path

import bpy  # first: the standalone bpy package only exposes bmesh once it is loaded
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, str(Path(__file__).parent))
from build_wave import REPO, ball, block, build_dish, build_mast, solid, tube  # noqa: E402


def paint(name, colour, rough=0.6, metal=0.0, glow=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    surface = mat.node_tree.nodes["Principled BSDF"].inputs
    surface["Base Color"].default_value = (*colour, 1)
    surface["Roughness"].default_value, surface["Metallic"].default_value = rough, metal
    surface["Emission Color"].default_value, surface["Emission Strength"].default_value = (*colour, 1), glow
    return mat


def group(name):
    holder = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(holder)
    return holder


def many(parts):
    def build(bm):
        for part in parts:
            part(bm)
    return build


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bone = paint("bone", (0.52, 0.48, 0.38))
    rust = paint("rust", (0.20, 0.075, 0.03), 0.9)
    steel = paint("steel", (0.13, 0.135, 0.14), 0.45, 0.6)
    orange = paint("orange", (0.70, 0.17, 0.03), 0.55)
    dark = paint("dark", (0.025, 0.028, 0.03), 0.5)
    lamp = paint("beacon", (1.0, 0.36, 0.08), 0.4, glow=4)
    canvas = paint("canvas", (0.20, 0.23, 0.15), 0.95)

    mast = group("mast")
    build_mast(steel, mast)
    solid("mast lamp", lamp, build=ball((1.93, -0.35, 4.42), (0.08, 0.08, 0.10)), parent=mast)
    solid("mast foot", rust, 0.03, block((0, 0, 0.05), (1.5, 1.3, 0.3), (0.12, -0.1, 0.3)), mast)
    solid("mast plate", bone, 0.015, block((-1.2, 1.1, 0.25), (1.7, 0.06, 1.0), (0.5, 0.25, 0.3)), mast)
    cable = [Vector((1.8 - 0.35 * t, -0.35 + 0.25 * math.sin(t), 4.2 * (1 - t / 9) ** 3 + 0.03)) for t in range(10)]
    solid("mast cable", dark, build=many(tube(a, b, 0.022, sides=6) for a, b in zip(cable, cable[1:])), parent=mast)

    dish = group("dish")
    plate = build_dish(bone, steel, dish)
    plate.location, plate.rotation_euler = (0, 0, 0.9), (math.radians(118), math.radians(24), math.radians(62))
    solid("dish box", bone, 0.04, block((1.5, -0.6, 0.25), (0.9, 0.7, 0.9), (0.25, 0.15, 0.5)), dish)
    solid("dish plate", rust, 0.015, block((-1.9, -1.3, 0.12), (1.5, 0.05, 1.0), (1.15, 0.2, 0.8)), dish)

    antenna = group("antenna")
    solid("antenna rod", steel, build=many([tube((0, 0, 0), (0, 0, 1.15), 0.03), *(tube((-w, 0, z), (w, 0, z), 0.013, sides=8) for w, z in ((0.34, 0.45), (0.28, 0.62), (0.22, 0.79), (0.16, 0.96)))]), parent=antenna)
    solid("antenna box", orange, 0.02, block((0, 0, 0.18), (0.24, 0.2, 0.3)), antenna)
    solid("antenna lamp", lamp, build=ball((0, 0, 1.18), (0.045, 0.045, 0.045)), parent=antenna)

    cell = group("cell")
    solid("cell body", bone, 0.035, block((0, 0, 0.28), (0.5, 0.36, 0.56)), cell)
    solid("cell ends", orange, 0.02, many([block((0, 0, 0.55), (0.54, 0.40, 0.09)), block((0, 0, 0.04), (0.54, 0.40, 0.09))]), cell)
    solid("cell ribs", dark, 0.008, many([block((x, 0, 0.29), (0.035, 0.40, 0.42)) for x in (-0.15, 0, 0.15)]), cell)
    solid("cell handle", steel, build=many([tube((-0.16, 0, 0.58), (-0.16, 0, 0.70), 0.018), tube((-0.16, 0, 0.70), (0.16, 0, 0.70), 0.018), tube((0.16, 0, 0.70), (0.16, 0, 0.58), 0.018)]), parent=cell)
    solid("cell lamp", lamp, build=ball((0.19, 0, 0.63), (0.05, 0.05, 0.05)), parent=cell)

    memory = group("memory")
    solid("memory body", orange, 0.045, block((0, 0, 0.17), (0.62, 0.36, 0.34)), memory)
    solid("memory bands", dark, 0.01, many([block((x, 0, 0.17), (0.05, 0.385, 0.365)) for x in (-0.2, 0.2)]), memory)
    solid("memory handles", steel, build=many([part for x in (-0.33, 0.33) for part in (tube((x, -0.1, 0.2), (x * 1.18, -0.1, 0.2), 0.014), tube((x * 1.18, -0.1, 0.2), (x * 1.18, 0.1, 0.2), 0.014), tube((x * 1.18, 0.1, 0.2), (x, 0.1, 0.2), 0.014))]), parent=memory)
    solid("memory lamp", lamp, build=ball((0, 0, 0.355), (0.05, 0.05, 0.035)), parent=memory)

    drum = group("drum")
    lying = Matrix.Translation((0, 0, 0.36)) @ Euler((0, math.radians(90), 0.2)).to_matrix().to_4x4()
    at = lambda z: lying @ Vector((0, 0, z))
    solid("drum body", canvas, 0.02, tube(at(-0.5), at(0.5), 0.34, sides=36), drum)
    solid("drum hoops", orange, 0.012, many([tube(at(z - 0.03), at(z + 0.03), 0.365, sides=36) for z in (-0.46, -0.16, 0.16, 0.46)]), drum)
    solid("drum tag", bone, 0.006, block((0.02, -0.33, 0.45), (0.22, 0.03, 0.14), (0.35, 0, 0.2)), drum)

    path = REPO / "src/assets/wreck.glb"
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_apply=True, export_yup=True)
    print(f"Wrote {path}, {path.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
