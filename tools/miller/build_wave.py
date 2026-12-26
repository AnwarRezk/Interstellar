"""Build and render the wave on Miller's planet in Blender.

The Godwit stands in knee-deep water, someone wades back to it with the relay's
memory in their arms, and a wave 400 metres high has come up over the horizon.
Everything is made here from scratch except the ship, which is the game's own
model (tools/ship/build_godwit.py).

    python tools/miller/build_wave.py OUT_DIR --still wave.png [--width 1920] [--samples 160]
    python tools/miller/build_wave.py OUT_DIR --film [--seconds 6] [--every 2] [--width 1280]
    python tools/miller/build_wave.py OUT_DIR --blend miller-wave.blend

Needs a Python that has the `bpy` package (pip install bpy numpy). One unit is
one metre. +Y looks towards the wave.
"""

import argparse
import math
from pathlib import Path

import bpy  # first: the standalone bpy package only exposes bmesh once it is loaded
import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector

REPO = Path(__file__).resolve().parents[2]
FPS = 24
WAVE_HEIGHT = 400.0
WAVE_SPEED = 70.0
WAVE_AT = 1350.0  # metres from the camera to the crest at the start of the film
HAZE = 3400.0  # metres until most of a thing is lost in the air
AIR = (0.150, 0.200, 0.232)  # colour of the haze
rng = np.random.default_rng(7)


# ------------------------------------------------------------------ helpers

class Nodes:
    """A few short words for building node trees."""

    def __init__(self, tree):
        self.nodes, self.links = tree.nodes, tree.links

    def add(self, kind, inputs=None, **values):
        node = self.nodes.new(kind)
        for key, value in values.items():
            setattr(node, key, value)
        for key, value in (inputs or {}).items():
            self.feed(node.inputs[key], value)
        return node

    def feed(self, socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.links.new(value, socket)
        elif isinstance(value, tuple) and len(value) == 3 and socket.type == "RGBA":
            socket.default_value = (*value, 1)
        else:
            socket.default_value = value

    def math(self, op, a, b=0.0, clamp=False):
        node = self.add("ShaderNodeMath", operation=op, use_clamp=clamp)
        self.feed(node.inputs[0], a)
        self.feed(node.inputs[1], b)
        return node.outputs[0]

    def ramp(self, value, low, high, to_low=0.0, to_high=1.0):
        return self.add("ShaderNodeMapRange", {"Value": value, "From Min": low, "From Max": high, "To Min": to_low, "To Max": to_high},
                        interpolation_type="SMOOTHSTEP", clamp=True).outputs[0]

    def mix(self, factor, a, b):
        node = self.add("ShaderNodeMix", data_type="RGBA")
        self.feed(node.inputs[0], factor)
        self.feed(node.inputs[6], a)
        self.feed(node.inputs[7], b)
        return node.outputs[2]

    def noise(self, vector, scale, detail=6.0, rough=0.55, warp=0.0, dims="3D"):
        node = self.add("ShaderNodeTexNoise", {"Vector": vector, "Scale": scale, "Detail": detail, "Roughness": rough, "Distortion": warp}, noise_dimensions=dims)
        return node.outputs[0]

    def stretch(self, vector, scale, location=(0, 0, 0)):
        return self.add("ShaderNodeMapping", {"Vector": vector, "Scale": scale, "Location": location}).outputs[0]


def material(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.node_tree.nodes.clear()
    return mat, Nodes(mat.node_tree)


def with_haze(n, surface, thickness=1 / 3400.0, bright=1.0):
    """Mixes a surface into the air by its distance from the camera. Much quicker than real fog, and without noise."""
    ray = n.add("ShaderNodeLightPath")
    away = n.add("ShaderNodeCameraData").outputs["View Distance"]
    clear = n.math("EXPONENT", n.math("MULTIPLY", away, -thickness))
    haze = n.math("MULTIPLY", n.math("SUBTRACT", 1.0, clear), ray.outputs["Is Camera Ray"])
    air = n.add("ShaderNodeEmission", {"Color": AIR, "Strength": bright})
    return n.add("ShaderNodeMixShader", {0: haze, 1: surface, 2: air.outputs[0]}).outputs[0]


def output(n, surface, displacement=None):
    out = n.add("ShaderNodeOutputMaterial", {"Surface": surface})
    if displacement:
        n.links.new(displacement, out.inputs["Displacement"])


def grid_mesh(name, points, uv, mat):
    """A mesh from a (rows, columns, 3) array of points."""
    rows, columns, _ = points.shape
    index = np.arange(rows * columns).reshape(rows, columns)
    faces = np.stack([index[:-1, :-1], index[:-1, 1:], index[1:, 1:], index[1:, :-1]], -1).reshape(-1, 4)
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(rows * columns)
    mesh.vertices.foreach_set("co", points.astype(np.float32).ravel())
    mesh.loops.add(faces.size)
    mesh.loops.foreach_set("vertex_index", faces.astype(np.int32).ravel())
    mesh.polygons.add(len(faces))
    mesh.polygons.foreach_set("loop_start", np.arange(0, faces.size, 4, dtype=np.int32))
    mesh.update(calc_edges=True)
    mesh.polygons.foreach_set("use_smooth", np.ones(len(faces), dtype=bool))
    layer = mesh.uv_layers.new(name="uv")
    layer.data.foreach_set("uv", uv.reshape(-1, 2)[faces.ravel()].astype(np.float32).ravel())
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def value_noise(x, y, seed):
    """Smooth random hills between -1 and 1."""
    table = np.random.default_rng(seed).uniform(-1, 1, (256, 256))
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x - x0, y - y0
    fx, fy = fx ** 3 * (fx * (fx * 6 - 15) + 10), fy ** 3 * (fy * (fy * 6 - 15) + 10)
    at = lambda i, j: table[(x0 + i) % 256, (y0 + j) % 256]
    return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy


def hills(x, y, octaves, seed, ridged=False):
    total, size = 0.0, 0.5
    for octave in range(octaves):
        layer = value_noise(x * 2 ** octave, y * 2 ** octave, seed + octave)
        total = total + size * ((1 - 2 * np.abs(layer)) if ridged else layer)
        size *= 0.5
    return total


# ----------------------------------------------------------------- the wave

def wave_material():
    mat, n = material("wave")
    uv = n.add("ShaderNodeUVMap", uv_map="uv").outputs[0]  # metres along the crest, metres up the face
    split = n.add("ShaderNodeSeparateXYZ", {"Vector": uv})
    height = n.math("DIVIDE", n.add("ShaderNodeSeparateXYZ", {"Vector": n.add("ShaderNodeNewGeometry").outputs["Position"]}).outputs[2], WAVE_HEIGHT)

    # Water dragged up the face leaves long streaks. Foam gathers in them, and tears.
    long_ = n.noise(n.stretch(uv, (1 / 15, 1 / 70, 1)), 1.0, 8, 0.66, 1.1)
    fine = n.noise(n.stretch(uv, (1 / 3.6, 1 / 11, 1)), 1.0, 6, 0.68, 0.8)
    patches = n.noise(n.stretch(uv, (1 / 230, 1 / 170, 1), (3, 1, 0)), 1.0, 7, 0.62, 0.5)
    veins = n.math("SUBTRACT", 1.0, n.math("ABSOLUTE", n.math("MULTIPLY", n.math("SUBTRACT", long_, 0.5), 7.0)), True)
    threads = n.math("SUBTRACT", 1.0, n.math("ABSOLUTE", n.math("MULTIPLY", n.math("SUBTRACT", fine, 0.5), 6.0)), True)
    lace = n.math("MULTIPLY", n.math("ADD", n.math("MULTIPLY", veins, 0.75), n.math("MULTIPLY", threads, 0.5)), n.ramp(patches, 0.47, 0.70), True)
    ragged = n.math("ADD", height, n.math("ADD", n.math("MULTIPLY", n.math("SUBTRACT", long_, 0.5), 0.5), n.math("MULTIPLY", n.math("SUBTRACT", fine, 0.5), 0.25)))
    breaking = n.ramp(n.math("ADD", ragged, n.math("MULTIPLY", n.math("SUBTRACT", patches, 0.5), 0.5)), 0.88, 1.08)
    foot = n.ramp(ragged, 0.10, -0.06)
    foam = n.math("MAXIMUM", n.math("MULTIPLY", lace, 0.46), n.math("MAXIMUM", breaking, n.math("MULTIPLY", foot, 0.9)), True)

    # Bumps from swell the size of a house down to ripples.
    swell = n.noise(n.stretch(uv, (1 / 46, 1 / 60, 1)), 1.0, 11, 0.64, 0.2)
    bump = n.add("ShaderNodeBump", {"Height": n.math("ADD", swell, n.math("MULTIPLY", foam, 0.06)), "Strength": 0.9, "Distance": 17.0}).outputs[0]

    # Light comes through the wave where it is thin, near the top.
    deep = n.mix(n.ramp(height, 0.15, 0.80), (0.004, 0.014, 0.019), (0.008, 0.050, 0.055))
    water = n.add("ShaderNodeBsdfPrincipled", {"Base Color": deep, "Roughness": 0.22, "IOR": 1.33, "Normal": bump}).outputs[0]
    glow = n.add("ShaderNodeEmission", {"Color": (0.05, 0.34, 0.31), "Strength": n.math("MULTIPLY", n.ramp(height, 0.60, 1.02), 0.13)}).outputs[0]
    water = n.add("ShaderNodeAddShader", {0: water, 1: glow}).outputs[0]
    white = n.add("ShaderNodeBsdfDiffuse", {"Color": (0.72, 0.78, 0.79), "Normal": bump}).outputs[0]
    surface = n.add("ShaderNodeMixShader", {0: foam, 1: water, 2: white}).outputs[0]
    output(n, with_haze(n, surface, 1 / HAZE))
    return mat


def crest_height(along):
    """The top is not level: it sags and peaks over kilometres, and is ragged up close."""
    return 1.02 + 0.34 * hills(along / 1250 + 9.55, along * 0 + 0.5, 3, 40) + 0.05 * hills(along / 170, along * 0 + 2.5, 5, 50)


def build_wave():
    # Finer in the middle, where the camera looks.
    along = np.sinh(np.linspace(-1, 1, 1500) * 3.0) / math.sinh(3.0) * 9000
    share = np.linspace(0, 1, 620)
    grid_along, up = np.meshgrid(along, share)
    # A concave front, a lip that leans forward, and a long back.
    front = up < 0.72
    rise = np.clip(up / 0.72, 0, 1)
    ahead = np.where(front, 620 * (1 - rise) ** 1.9 - 26 * np.sin(np.clip((rise - 0.72) / 0.28, 0, 1) * np.pi) ** 2, -((up - 0.72) / 0.28) * 1500)
    height = np.where(front, rise ** 1.75, np.cos(np.clip((up - 0.72) / 0.28, 0, 1) * np.pi / 2) ** 1.4)
    height *= WAVE_HEIGHT * crest_height(grid_along)
    # Shoulders and hollows that run up the face.
    body = np.sin(np.clip(height / WAVE_HEIGHT, 0, 1) * np.pi * 0.82) + 0.12
    push = body * (58 * hills(grid_along / 520, up * 3.2, 3, 3) + 20 * hills(grid_along / 105, up * 9, 5, 11, True) + 5 * hills(grid_along / 22, up * 34, 4, 23, True))
    # The whole front bends, so it doesn't look ruled.
    bend = 420 * hills(grid_along / 2100 + 4.2, up * 0 + 1.5, 2, 31) + (grid_along / 9000) ** 2 * -1800
    points = np.stack([grid_along, -ahead - push + bend, height - 1.5 * (rise < 0.02)], -1)
    metres = np.concatenate([np.zeros((1, along.size)), np.cumsum(np.linalg.norm(np.diff(points[:, :, 1:], axis=0), axis=2), axis=0)])
    wave = grid_mesh("wave", points, np.stack([grid_along, metres], -1), wave_material())
    crest = np.argmax(points[:, :, 2], axis=0)
    line = points[crest, np.arange(along.size)]
    spray = [build_spray(wave, along, line, "torn", 34, 150, 0), build_spray(wave, along, line, "drift", 120, 60, 5)]
    foot = points[np.argmax(height > 14, axis=0), np.arange(along.size)]
    spray.append(build_spray(wave, along, foot, "boil", 95, 70, 9, foot=True))
    return wave


def spray_material(kind):
    mat, n = material(f"spray {kind}")
    uv = n.add("ShaderNodeUVMap", uv_map="uv").outputs[0]
    split = n.add("ShaderNodeSeparateXYZ", {"Vector": uv})
    up = split.outputs[1]  # 0 at the bottom of the sheet, 1 at the top
    clock = n.add("ShaderNodeValue", name="clock").outputs[0]
    # Blown back over the crest, or boiling up at the foot.
    drift = n.add("ShaderNodeCombineXYZ", {0: n.math("MULTIPLY", split.outputs[0], 1 / (46 if kind == "torn" else 120)), 1: n.math("SUBTRACT", n.math("MULTIPLY", up, 1.0 if kind == "torn" else 0.8), clock), 2: n.math("MULTIPLY", clock, 0.4)}).outputs[0]
    puffs = n.noise(drift, 1.0, 9, 0.62, 0.6)
    strength = {"torn": 0.95, "drift": 0.5, "boil": 0.85}[kind]
    low = n.math("ADD", 0.30, n.math("MULTIPLY", up, 0.42))
    thick = n.add("ShaderNodeMapRange", {"Value": puffs, "From Min": low, "From Max": n.math("ADD", low, 0.30)}, interpolation_type="SMOOTHSTEP", clamp=True).outputs[0]
    thick = n.math("MULTIPLY", n.math("MULTIPLY", thick, n.ramp(up, 1.0, 0.45)), n.math("MULTIPLY", n.ramp(up, 0.0, 0.10), strength))
    lit = n.mix(n.ramp(up, 0.0, 0.9), (0.30, 0.37, 0.40), (0.52, 0.56, 0.56))
    mist = n.add("ShaderNodeAddShader", {
        0: n.add("ShaderNodeBsdfTranslucent", {"Color": (0.75, 0.8, 0.8)}).outputs[0],
        1: n.add("ShaderNodeEmission", {"Color": lit, "Strength": 0.42}).outputs[0]}).outputs[0]
    clear = n.add("ShaderNodeBsdfTransparent").outputs[0]
    output(n, n.add("ShaderNodeMixShader", {0: thick, 1: clear, 2: with_haze(n, mist, 1 / HAZE)}).outputs[0])
    return mat


def build_spray(wave, along, line, kind, size, lean, seed, foot=False):
    """Sheets of mist that follow the crest or the foot, one behind the other."""
    mat = spray_material(kind)
    layers = []
    for layer in range(3):
        rows = np.linspace(0, 1, 7)[:, None]
        tall = size * (0.7 + 0.6 * (hills(along / 260 + layer * 7.7, along * 0 + layer, 3, 60 + seed + layer) + 0.5)) * (0.7 + 0.3 * layer)
        x = np.repeat(line[None, :, 0], 7, 0)
        y = line[None, :, 1] + rows ** 1.4 * lean * (1 if not foot else 0.4) + (layer - 1) * (9 if not foot else -26)
        z = line[None, :, 2] - (6 if not foot else 16) + rows * tall[None]
        sheet = grid_mesh(f"{kind} {layer}", np.stack([x, y, z], -1), np.stack([x + layer * 911, np.repeat(rows, along.size, 1)], -1), mat)
        sheet.parent = wave
        sheet.visible_shadow = False
        layers.append(sheet)
    return layers


# ------------------------------------------------------------- the shallows

def shallows_material():
    mat, n = material("shallows")
    place = n.add("ShaderNodeNewGeometry").outputs["Position"]
    clock = n.add("ShaderNodeValue", name="clock").outputs[0]
    moving = n.add("ShaderNodeVectorMath", {0: place, 1: n.add("ShaderNodeCombineXYZ", {0: n.math("MULTIPLY", clock, 0.3), 1: n.math("MULTIPLY", clock, 1.1), 2: 0.0}).outputs[0]}, operation="ADD").outputs[0]
    away = n.add("ShaderNodeCameraData").outputs["View Distance"]
    # Wind on the water in patches: smooth and mirror-like here, rough there.
    wind = n.ramp(n.noise(n.stretch(place, (1 / 60, 1 / 24, 1)), 1.0, 4, 0.55, 0.4), 0.38, 0.66)
    small = n.noise(n.stretch(moving, (1.3, 2.9, 1)), 1.0, 5, 0.55, 0.3)
    large = n.noise(n.stretch(moving, (0.16, 0.42, 1)), 1.0, 5, 0.5, 0.3)
    ripples = n.math("ADD", n.math("MULTIPLY", small, n.math("ADD", 0.022, n.math("MULTIPLY", wind, 0.035))), n.math("MULTIPLY", large, 0.22))
    fade = n.math("DIVIDE", 1.0, n.math("ADD", 1.0, n.math("DIVIDE", away, 260.0)))
    bump = n.add("ShaderNodeBump", {"Height": ripples, "Strength": fade, "Distance": 1.0}).outputs[0]
    # Pale sand shows through where it is shallowest.
    sand = n.ramp(n.noise(n.stretch(place, (1 / 30, 1 / 11, 1), (2, 5, 0)), 1.0, 5, 0.55, 0.5), 0.45, 0.70)
    colour = n.mix(sand, (0.016, 0.034, 0.036), (0.100, 0.098, 0.076))
    # Thin foam lines, all being dragged the same way: towards the wave.
    drag = n.noise(n.stretch(moving, (1.1, 0.10, 1)), 1.0, 7, 0.62, 0.9)
    line = n.math("SUBTRACT", 1.0, n.math("ABSOLUTE", n.math("MULTIPLY", n.math("SUBTRACT", drag, 0.5), 26.0)), True)
    foam = n.math("MULTIPLY", n.math("MULTIPLY", line, n.ramp(n.noise(n.stretch(place, (1 / 9, 1 / 26, 1)), 1.0, 4), 0.47, 0.66)), 0.55)
    water = n.add("ShaderNodeBsdfPrincipled", {"Base Color": colour, "Roughness": n.math("ADD", 0.035, n.math("MULTIPLY", n.ramp(away, 60, 900), 0.22)), "IOR": 1.33, "Normal": bump}).outputs[0]
    white = n.add("ShaderNodeBsdfDiffuse", {"Color": (0.6, 0.66, 0.67)}).outputs[0]
    output(n, with_haze(n, n.add("ShaderNodeMixShader", {0: foam, 1: water, 2: white}).outputs[0], 1 / HAZE))
    return mat


def build_shallows():
    far = np.sinh(np.linspace(-1, 1, 260) * 5) / math.sinh(5) * 9000
    x, y = np.meshgrid(far, np.concatenate([np.linspace(-30, 0, 8)[:-1], np.sinh(np.linspace(0, 1, 260) * 5) / math.sinh(5) * 3000]))
    swell = 0.05 * hills(x / 9, y / 4, 3, 71) * np.exp(-np.hypot(x, y) / 300)
    return grid_mesh("shallows", np.stack([x, y, swell], -1), np.stack([x, y], -1), shallows_material())


# ---------------------------------------------------------- ship and people

def simple_material(name, colour, rough=0.6, metal=0.0, emit=0.0):
    mat, n = material(name)
    place = n.add("ShaderNodeTexCoord").outputs["Object"]
    dirt = n.ramp(n.noise(place, 5.0, 8, 0.65), 0.38, 0.72)
    base = n.mix(n.math("MULTIPLY", dirt, 0.55), colour, tuple(c * 0.28 for c in colour))
    bump = n.add("ShaderNodeBump", {"Height": n.noise(place, 24.0, 5), "Strength": 0.25, "Distance": 0.02}).outputs[0]
    shader = n.add("ShaderNodeBsdfPrincipled", {"Base Color": base, "Roughness": rough, "Metallic": metal, "Normal": bump, "Emission Color": colour, "Emission Strength": emit})
    output(n, with_haze(n, shader.outputs[0], 1 / HAZE))
    return mat


def solid(name, mat, bevel=0.0, build=None, parent=None):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    build(bm)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if bevel:
        edge = obj.modifiers.new("bevel", "BEVEL")
        edge.width, edge.segments = bevel, 3
        obj.modifiers.new("normals", "WEIGHTED_NORMAL")
    obj.parent = parent
    return obj


def tube(a, b, start, end=None, sides=16):
    a, b = Vector(a), Vector(b)
    way = b - a
    where = Matrix.Translation((a + b) / 2) @ way.to_track_quat("Z", "Y").to_matrix().to_4x4()
    return lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=start, radius2=start if end is None else end, depth=way.length, matrix=where)


def block(centre, size, turn=(0, 0, 0)):
    where = Matrix.Translation(centre) @ Euler(turn).to_matrix().to_4x4() @ Matrix.Diagonal((*size, 1))
    return lambda bm: bmesh.ops.create_cube(bm, size=1, matrix=where)


def ball(centre, size):
    where = Matrix.Translation(centre) @ Matrix.Diagonal((*size, 1))
    return lambda bm: bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=18, radius=1, matrix=where)


def build_ship():
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(REPO / "src/assets/godwit.glb"))
    made = [obj for obj in bpy.data.objects if obj not in before]
    holder = bpy.data.objects.new("Godwit", None)
    bpy.context.scene.collection.objects.link(holder)
    for obj in made:
        if obj.parent is None:
            obj.parent = holder
    for mat in {slot.material for obj in made for slot in obj.material_slots if slot.material}:
        # The same air lies in front of the ship.
        n = Nodes(mat.node_tree)
        out = next(node for node in n.nodes if node.type == "OUTPUT_MATERIAL" and node.is_active_output)
        surface = out.inputs["Surface"].links[0].from_socket
        n.links.new(with_haze(n, surface, 1 / HAZE), out.inputs["Surface"])
    # Skids on the sand, half a metre under water. Its cabin faces the camera a little.
    holder.location = (15.5, 47, 2.08 - 0.5)
    holder.rotation_euler = (0, 0, math.radians(118))
    lamp = bpy.data.lights.new("cabin light", "AREA")
    lamp.energy, lamp.color, lamp.size = 160, (1, 0.62, 0.32), 2.2
    light = bpy.data.objects.new("cabin light", lamp)
    bpy.context.scene.collection.objects.link(light)
    light.parent = holder
    light.visible_glossy = False
    light.location, light.rotation_euler = (0, 9.2, 0.4), (math.radians(68), 0, 0)
    return holder


def build_wader():
    """Someone in a suit, mid-stride, leaning into the water. Seen from behind."""
    suit = simple_material("suit", (0.40, 0.37, 0.31), 0.7)
    orange = simple_material("suit orange", (0.78, 0.20, 0.035), 0.6)
    dark = simple_material("suit dark", (0.05, 0.055, 0.06), 0.5)
    lamp = simple_material("lamp", (1.0, 0.45, 0.12), 0.4, emit=5.0)
    who = bpy.data.objects.new("wader", None)
    bpy.context.scene.collection.objects.link(who)

    def body(bm):
        # Legs from the hip through the knee to the boot, one ahead of the other.
        for part in (
            tube((-0.12, 0, 0.92), (-0.15, 0.24, 0.50), 0.135, 0.115), tube((-0.15, 0.24, 0.50), (-0.15, 0.10, 0.0), 0.115, 0.10), ball((-0.15, 0.24, 0.50), (0.12, 0.12, 0.12)),
            tube((0.12, 0, 0.92), (0.14, -0.10, 0.48), 0.135, 0.115), tube((0.14, -0.10, 0.48), (0.14, -0.42, 0.05), 0.115, 0.10), ball((0.14, -0.10, 0.48), (0.12, 0.12, 0.12)),
            ball((0, 0, 0.96), (0.235, 0.18, 0.18)), tube((0, 0, 0.95), (0, 0.10, 1.40), 0.20, 0.235, 24), ball((0, 0.10, 1.38), (0.27, 0.19, 0.17)),
            # Arms bent forward around the load.
            ball((-0.29, 0.11, 1.42), (0.12, 0.12, 0.12)), tube((-0.29, 0.11, 1.42), (-0.37, 0.20, 1.13), 0.098, 0.085), ball((-0.37, 0.20, 1.13), (0.09, 0.09, 0.09)), tube((-0.37, 0.20, 1.13), (-0.20, 0.44, 1.14), 0.085, 0.07),
            ball((0.29, 0.11, 1.42), (0.12, 0.12, 0.12)), tube((0.29, 0.11, 1.42), (0.37, 0.20, 1.13), 0.098, 0.085), ball((0.37, 0.20, 1.13), (0.09, 0.09, 0.09)), tube((0.37, 0.20, 1.13), (0.20, 0.44, 1.14), 0.085, 0.07),
        ):
            part(bm)

    figure = solid("suit", suit, build=body, parent=who)
    melt = figure.modifiers.new("melt", "REMESH")
    melt.mode, melt.voxel_size, melt.use_smooth_shade = "VOXEL", 0.016, True
    smooth = figure.modifiers.new("smooth", "SMOOTH")
    smooth.factor, smooth.iterations = 0.6, 9
    # Folds in the cloth.
    folds = bpy.data.textures.new("folds", "CLOUDS")
    folds.noise_scale, folds.noise_depth = 0.09, 3
    crease = figure.modifiers.new("folds", "DISPLACE")
    crease.texture, crease.strength, crease.mid_level = folds, 0.035, 0.5

    solid("helmet", suit, build=ball((0, 0.16, 1.69), (0.175, 0.19, 0.19)), parent=who)
    solid("collar", dark, 0.015, tube((0, 0.10, 1.50), (0, 0.13, 1.57), 0.17, 0.165, 32), who)
    solid("stripe", orange, 0.006, block((0, 0.115, 1.80), (0.07, 0.24, 0.17)), who)
    solid("pack", suit, 0.05, block((0, -0.19, 1.27), (0.43, 0.24, 0.60), (math.radians(-10), 0, 0)), who)
    solid("pack lid", orange, 0.025, block((0, -0.265, 1.49), (0.36, 0.17, 0.12), (math.radians(-10), 0, 0)), who)
    solid("pack side", dark, 0.02, block((0, -0.30, 1.17), (0.26, 0.08, 0.24), (math.radians(-10), 0, 0)), who)
    for side in (-1, 1):
        solid(f"bottle {side}", dark, 0.02, tube((side * 0.245, -0.19, 1.04), (side * 0.245, -0.13, 1.44), 0.055), who)
        solid(f"arm band {side}", orange, 0.008, tube((side * 0.315, 0.135, 1.33), (side * 0.330, 0.150, 1.27), 0.112, 0.108, 24), who)
    solid("pack lamp", lamp, build=ball((0.13, -0.345, 1.52), (0.022, 0.022, 0.022)), parent=who)
    solid("memory", orange, 0.03, block((0, 0.50, 1.16), (0.58, 0.32, 0.30)), who)
    who.location = (-1.55, 12.5, -0.44)
    # Turned towards the ship, and leaning into it.
    who.rotation_euler = (math.radians(-9), 0, math.radians(-26))
    return who


def build_mast(steel, parent):
    """A lattice mast, bent over by the last wave."""
    def mast(bm):
        posts = [Vector((math.cos(a) * 0.26, math.sin(a) * 0.26, 0)) for a in (0.3, 2.394, 4.489)]
        bend = lambda t: Vector((1.9 * t ** 1.8, -0.35 * t, 4.9 * t * (1 - 0.13 * t)))
        steps = 11
        for post in posts:
            for step in range(steps):
                tube(bend(step / steps) + post, bend((step + 1) / steps) + post, 0.032, sides=8)(bm)
        for step in range(steps):
            for index in range(3):
                tube(bend(step / steps) + posts[index], bend((step + 1) / steps) + posts[(index + 1) % 3], 0.014, sides=6)(bm)

    return solid("mast frame", steel, build=mast, parent=parent)


def build_dish(paint, steel, parent):
    """Three quarters of a dish, with one edge crumpled."""
    def dish(bm):
        rings, spokes = 9, 40
        rows = []
        for ring in range(rings + 1):
            r = ring / rings * 1.35
            row = []
            for spoke in range(spokes + 1):
                a = spoke / spokes * math.pi * 1.45
                # One edge is crumpled.
                dent = 0.22 * max(0.0, math.sin(a * 1.3 + 0.6)) ** 4 * (ring / rings) ** 3
                row.append(bm.verts.new((r * math.cos(a) * (1 - dent), r * math.sin(a), 0.30 * (r / 1.35) ** 2 + dent * 1.3)))
            rows.append(row)
        for ring in range(rings):
            for spoke in range(spokes):
                corners = [rows[ring][spoke], rows[ring + 1][spoke], rows[ring + 1][spoke + 1], rows[ring][spoke + 1]]
                bm.faces.new(corners)

    plate = solid("dish bowl", paint, build=dish, parent=parent)
    plate.modifiers.new("thick", "SOLIDIFY").thickness = 0.03

    def ribs(bm):
        curve = lambda r, a: (r * math.cos(a), r * math.sin(a), 0.30 * (r / 1.35) ** 2 - 0.05)
        for index in range(9):
            a = 0.1 + index / 8 * math.pi * 1.35
            for step in range(4):
                tube(curve(step / 4 * 1.25, a), curve((step + 1) / 4 * 1.25, a), 0.03, sides=6)(bm)
        tube((0, 0, 0.0), (0, 0, -0.55), 0.13, 0.09)(bm)
        tube((0, 0, 0.05), (0, 0, 0.95), 0.025)(bm)
        ball((0, 0, 0.98), (0.09, 0.09, 0.12))(bm)

    solid("dish ribs", steel, build=ribs, parent=plate)
    return plate


def build_wreck():
    """What is left of the relay near the camera: a bent mast, half a dish and torn plates."""
    paint = simple_material("wreck paint", (0.62, 0.58, 0.48), 0.6)
    rust = simple_material("wreck rust", (0.23, 0.085, 0.035), 0.85)
    steel = simple_material("wreck steel", (0.16, 0.165, 0.17), 0.45, 0.7)
    lamp = simple_material("wreck lamp", (1.0, 0.36, 0.08), 0.4, emit=5.0)
    holder = bpy.data.objects.new("wreck", None)
    bpy.context.scene.collection.objects.link(holder)

    build_mast(steel, holder)
    plate = build_dish(paint, steel, holder)
    plate.location, plate.rotation_euler = (1.75, 0.55, 0.55), (math.radians(118), math.radians(24), math.radians(62))
    for index, (at, size, turn_) in enumerate((((-1.5, 1.2, 0.02), (1.5, 0.05, 0.9), (0.45, 0.25, 0.3)), ((2.9, 2.2, 0.05), (1.1, 0.06, 0.8), (-0.6, 0.2, 1.1)), ((-0.6, -0.7, 0.0), (0.9, 0.05, 0.55), (0.25, -0.5, 0.7)))):
        solid(f"plate {index}", rust if index % 2 else paint, 0.012, block(at, size, turn_), holder)
    solid("box", paint, 0.04, block((0.45, -0.25, 0.22), (0.62, 0.42, 0.62), (0.2, 0.14, 0.5)), holder)
    solid("beacon", lamp, build=ball((1.93, -0.35, 4.42), (0.07, 0.07, 0.09)), parent=holder)
    glow = bpy.data.lights.new("beacon", "POINT")
    glow.energy, glow.color, glow.shadow_soft_size = 60, (1, 0.42, 0.12), 0.1
    light = bpy.data.objects.new("beacon light", glow)
    bpy.context.scene.collection.objects.link(light)
    light.parent, light.location = holder, (1.93, -0.52, 4.42)
    holder.location, holder.rotation_euler = (-6.6, 13.6, -0.45), (0, 0, math.radians(8))
    return holder


# ------------------------------------------------------------ sky and light

def build_sky():
    """Heavy cloud with one gap, low down, where Gargantua's light comes in."""
    world = bpy.data.worlds.new("sky")
    bpy.context.scene.world = world
    world.use_nodes = True
    n = Nodes(world.node_tree)
    n.nodes.clear()
    way = n.add("ShaderNodeTexCoord").outputs["Generated"]
    split = n.add("ShaderNodeSeparateXYZ", {"Vector": way})
    up = split.outputs[2]
    lift = n.math("ADD", n.math("MAXIMUM", up, 0.0), 0.13)
    sheet = n.add("ShaderNodeCombineXYZ", {0: n.math("DIVIDE", split.outputs[0], lift), 1: n.math("DIVIDE", split.outputs[1], lift), 2: n.math("MULTIPLY", n.add("ShaderNodeValue", name="clock").outputs[0], 0.05)}).outputs[0]
    broad = n.noise(sheet, 0.62, 8, 0.58, 0.15)
    torn = n.noise(sheet, 2.1, 8, 0.64, 0.25)
    cloud = n.math("ADD", n.math("MULTIPLY", broad, 0.65), n.math("MULTIPLY", torn, 0.35))
    # The light of the ring, spread through the cloud around the gap.
    glow_way = Vector((-0.42, 0.86, 0.29)).normalized()
    near = n.add("ShaderNodeVectorMath", {0: way, 1: tuple(glow_way)}, operation="DOT_PRODUCT").outputs["Value"]
    warm = n.math("MULTIPLY", n.math("POWER", n.math("MAXIMUM", near, 0.0), 30.0), n.ramp(cloud, 0.34, 0.66, 0.35, 1.2))
    colour = n.add("ShaderNodeMix", {}, data_type="RGBA", blend_type="ADD")
    n.feed(colour.inputs[0], n.math("MULTIPLY", warm, 0.9))
    n.feed(colour.inputs[7], (1.0, 0.52, 0.22))
    base = n.mix(n.ramp(cloud, 0.36, 0.64), (0.012, 0.018, 0.024), (0.150, 0.190, 0.215))
    n.feed(colour.inputs[6], n.mix(n.ramp(up, 0.30, 0.0), base, AIR))
    # Gargantua itself, in the gap, with its lower half already behind the wave. The picture is the game's own (tools/sky).
    middle = Vector((-0.30, 0.88, 0.345)).normalized()
    side = middle.cross(Vector((0, 0, 1))).normalized()
    above = side.cross(middle)
    dot = lambda axis: n.add("ShaderNodeVectorMath", {0: way, 1: tuple(axis)}, operation="DOT_PRODUCT").outputs["Value"]
    ahead = n.math("MAXIMUM", dot(middle), 0.05)
    across, lifted = n.math("DIVIDE", dot(side), ahead), n.math("DIVIDE", dot(above), ahead)
    wide = 1.4
    at = n.add("ShaderNodeCombineXYZ", {0: n.math("ADD", n.math("DIVIDE", across, wide), 0.5), 1: n.math("ADD", n.math("DIVIDE", lifted, wide * 9 / 16), 0.5), 2: 0.0}).outputs[0]
    picture = n.add("ShaderNodeTexImage", {"Vector": at}, image=bpy.data.images.load(str(REPO / "src/assets/gargantua.jpg")), extension="EXTEND").outputs[0]
    reach = n.math("SQRT", n.math("ADD", n.math("POWER", n.math("MULTIPLY", across, 0.62), 2.0), n.math("POWER", lifted, 2.0)))
    ragged = n.math("ADD", reach, n.math("MULTIPLY", n.math("SUBTRACT", cloud, 0.5), 1.1))
    gap = n.math("MULTIPLY", n.ramp(ragged, 0.40, 0.24), n.ramp(dot(middle), 0.2, 0.4))
    bright = n.add("ShaderNodeVectorMath", {0: picture, "Scale": 2.6}, operation="SCALE").outputs[0]
    beyond = n.mix(n.ramp(up, 0.30, 0.10, 0.0, 0.35), bright, AIR)
    n.add("ShaderNodeOutputWorld", {"Surface": n.add("ShaderNodeBackground", {"Color": n.mix(gap, colour.outputs[2], beyond), "Strength": 1.0}).outputs[0]})

    sun = bpy.data.lights.new("ring light", "SUN")
    sun.energy, sun.color, sun.angle = 2.6, (1.0, 0.66, 0.40), math.radians(9)
    light = bpy.data.objects.new("ring light", sun)
    bpy.context.scene.collection.objects.link(light)
    light.rotation_euler = glow_way.to_track_quat("Z", "Y").to_euler()
    fill = bpy.data.lights.new("open sky", "SUN")
    fill.energy, fill.color, fill.angle = 0.45, (0.62, 0.80, 0.95), math.radians(60)
    soft = bpy.data.objects.new("open sky", fill)
    bpy.context.scene.collection.objects.link(soft)
    soft.rotation_euler = Vector((0.5, -0.75, 0.8)).to_track_quat("Z", "Y").to_euler()


def build_camera():
    lens = bpy.data.cameras.new("camera")
    lens.lens, lens.clip_end = 27, 30000
    lens.dof.use_dof, lens.dof.focus_distance, lens.dof.aperture_fstop = True, 13, 4.0
    camera = bpy.data.objects.new("camera", lens)
    bpy.context.scene.collection.objects.link(camera)
    bpy.context.scene.camera = camera
    return camera


def set_moment(scene, seconds):
    """Everything that moves, at one moment of the film."""
    scene["wave"].location.y = WAVE_AT - WAVE_SPEED * seconds
    for mat in bpy.data.materials:
        clock = mat.node_tree.nodes.get("clock") if mat.node_tree else None
        if clock:
            clock.outputs[0].default_value = seconds * (0.055 if mat.name.startswith("spray") else 1.0)
    bpy.context.scene.world.node_tree.nodes["clock"].outputs[0].default_value = seconds
    camera = scene["camera"]
    # A slow push along the water, rising a little as the wave does.
    camera.location = (0.0, 0.25 * seconds, 1.25 + 0.035 * seconds)
    camera.rotation_euler = (math.radians(98.4 + 0.35 * seconds), 0, 0)
    who = scene["wader"]
    step = seconds * 1.15
    who.location = (-1.55 + 0.30 * step, 12.5 + 0.62 * step, -0.44 + 0.03 * abs(math.sin(seconds * 3.4)))
    who.rotation_euler = (math.radians(-9), math.radians(2.4) * math.sin(seconds * 3.4), math.radians(-26))


def build_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build_sky()
    build_shallows()
    build_ship()
    build_wreck()
    return {"wave": build_wave(), "wader": build_wader(), "camera": build_camera()}


def set_render(width, samples):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.render.fps = FPS
    scene.render.resolution_x, scene.render.resolution_y = width, round(width * 9 / 16 / 2) * 2
    cycles = scene.cycles
    cycles.samples, cycles.use_denoising, cycles.denoiser = samples, True, "OPENIMAGEDENOISE"
    cycles.use_adaptive_sampling, cycles.adaptive_threshold = True, 0.02
    cycles.max_bounces, cycles.transparent_max_bounces = 4, 24
    cycles.diffuse_bounces, cycles.glossy_bounces = 2, 3
    cycles.sample_clamp_indirect = 4
    scene.render.use_persistent_data = True
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = 0.55


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("out", type=Path)
    parser.add_argument("--still")
    parser.add_argument("--film", action="store_true")
    parser.add_argument("--blend")
    parser.add_argument("--at", type=float, default=4.0, help="moment of the still, in seconds")
    parser.add_argument("--seconds", type=float, default=6)
    parser.add_argument("--every", type=int, default=1, help="render every n-th frame of the film, to fill in the rest afterwards")
    parser.add_argument("--width", type=int, default=1920)
    parser.add_argument("--samples", type=int, default=160)
    options = parser.parse_args()
    options.out.mkdir(parents=True, exist_ok=True)

    scene = build_scene()
    set_render(options.width, options.samples)
    render = bpy.context.scene.render
    set_moment(scene, options.at)
    if options.blend:
        bpy.ops.file.pack_all()
        bpy.ops.wm.save_as_mainfile(filepath=str(options.out / options.blend), compress=True)
    if options.still:
        render.image_settings.file_format = "PNG"
        render.filepath = str(options.out / options.still)
        bpy.ops.render.render(write_still=True)
    if options.film:
        render.image_settings.file_format = "JPEG"
        render.image_settings.quality = 95
        for frame in range(0, round(options.seconds * FPS) + 1, options.every):
            path = options.out / f"frame-{frame:04d}.jpg"
            if path.exists():
                continue
            set_moment(scene, frame / FPS)
            render.filepath = str(path)
            bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
