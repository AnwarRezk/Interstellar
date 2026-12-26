"""Build the Godwit, the player ship, from scratch in Blender.

The Godwit is an original design: a long-haul tug with a transverse
"hammerhead" crew cabin, six foil-wrapped tanks and forward-swept, drooping
radiators. It is named after the bird that makes the longest non-stop flights.

    blender --background --python tools/ship/build_godwit.py -- OUT_DIR [--size 2048]

(or run it with a Python that has the `bpy` package installed)

Writes OUT_DIR/godwit.blend (editable parts plus the baked game model) and
OUT_DIR/godwit.glb. Blender +Y is forward, which glTF turns into three.js -Z.
"""

import argparse
import math
import random
import sys
from pathlib import Path

import bpy  # first: the standalone bpy package only exposes bmesh once it is loaded
import bmesh
from mathutils import Matrix, Vector

PANEL_UV = "panel"  # real-world-sized UVs that drive the hull plating
BAKE_UV = "bake"  # the texture atlas used by the game model
SPINS = "spins"  # face attribute: True on the dish, which turns separately in the game
DISH_PIVOT = Vector((0.0, -2.35, 2.05))

rng = random.Random(4)
materials = {}
parts = []  # every opaque part: baked into one atlas
lights = []  # glass, lamps and engine glow: kept as separate emissive materials


# --------------------------------------------------------------- materials

def plated_material(name, color, *, rough=0.55, metal=0.0, plate=(1.1, 0.55),
                    wear=0.5, grime=0.5, groove=1.0, crinkle=0.0):
    """Painted plating with seams, chipped edges and soot.

    The colour and the packed occlusion/roughness/metalness values are kept on
    named reroutes so that the bake can read them directly.
    """
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = (*color, 1)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]

    def node(kind, **values):
        n = nodes.new(kind)
        for key, value in values.items():
            setattr(n, key, value)
        return n

    def math_node(op, a, b=None, clamp=True):
        n = node("ShaderNodeMath", operation=op, use_clamp=clamp)
        for socket, value in zip(n.inputs, (a, b)):
            if value is None:
                continue
            if isinstance(value, (int, float)):
                socket.default_value = value
            else:
                links.new(value, socket)
        return n.outputs[0]

    def mix(factor, a, b, blend="MIX"):
        n = node("ShaderNodeMix", data_type="RGBA", blend_type=blend)
        for socket, value in ((n.inputs[0], factor), (n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(value, tuple):
                socket.default_value = (*value, 1)
            elif isinstance(value, (int, float)):
                socket.default_value = value
            else:
                links.new(value, socket)
        return n.outputs[2]

    def noise(scale, detail=5, stretch=None, rough_=0.6):
        coords = node("ShaderNodeTexCoord").outputs["Object"]
        if stretch:
            mapping = node("ShaderNodeMapping")
            mapping.inputs["Scale"].default_value = stretch
            links.new(coords, mapping.inputs["Vector"])
            coords = mapping.outputs[0]
        n = node("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough_
        links.new(coords, n.inputs["Vector"])
        return n.outputs[0]

    def remap(value, low, high):
        n = node("ShaderNodeMapRange", clamp=True, interpolation_type="SMOOTHSTEP")
        n.inputs["From Min"].default_value = low
        n.inputs["From Max"].default_value = high
        links.new(value, n.inputs["Value"])
        return n.outputs[0]

    uv = node("ShaderNodeUVMap", uv_map=PANEL_UV).outputs[0]
    plates = node("ShaderNodeTexBrick", offset=0.37)
    plates.inputs["Color1"].default_value = (0.78, 0.78, 0.78, 1)
    plates.inputs["Color2"].default_value = (1.12, 1.12, 1.12, 1)
    plates.inputs["Mortar"].default_value = (1, 1, 1, 1)
    plates.inputs["Scale"].default_value = 1
    plates.inputs["Mortar Size"].default_value = 0.012
    plates.inputs["Mortar Smooth"].default_value = 0.3
    plates.inputs["Brick Width"].default_value = plate[0]
    plates.inputs["Row Height"].default_value = plate[1]
    links.new(uv, plates.inputs["Vector"])
    seams = math_node("MULTIPLY", plates.outputs["Fac"], groove)

    # Edge mask: where the rounded normal leaves the true one.
    rounded = node("ShaderNodeBevel", samples=4)
    rounded.inputs["Radius"].default_value = 0.035
    geometry = node("ShaderNodeNewGeometry")
    dot = node("ShaderNodeVectorMath", operation="DOT_PRODUCT")
    links.new(rounded.outputs[0], dot.inputs[0])
    links.new(geometry.outputs["Normal"], dot.inputs[1])
    edges = remap(math_node("SUBTRACT", 1.0, dot.outputs["Value"]), 0.004, 0.06)

    chips = remap(noise(5.5, 8), 0.40, 0.52)
    scuffs = remap(noise(2.3, 10, rough_=0.72), 0.60, 0.64)
    bare = math_node("MULTIPLY", math_node("MAXIMUM", math_node("MULTIPLY", edges, chips), scuffs), wear)

    occlusion_node = node("ShaderNodeAmbientOcclusion", samples=8)
    occlusion_node.inputs["Distance"].default_value = 0.9
    occlusion = occlusion_node.outputs["AO"]
    streaks = remap(noise(1.6, 6, stretch=(2.6, 0.35, 2.6)), 0.42, 0.74)
    crevice = math_node("SUBTRACT", 1.0, remap(occlusion, 0.15, 0.85))
    soot = math_node("MULTIPLY", math_node("ADD", math_node("MULTIPLY", streaks, 0.8), crevice), grime)

    paint = mix(1.0, color, plates.outputs["Color"], "MULTIPLY")
    paint = mix(math_node("MULTIPLY", remap(noise(0.7, 3), 0.35, 0.7), 0.3), paint,
                tuple(min(1, c * 1.25 + 0.06) for c in color))  # sun-bleached patches
    base = mix(bare, paint, (0.36, 0.34, 0.31))
    base = mix(math_node("MULTIPLY", soot, 0.8), base, (0.035, 0.028, 0.022))
    base = mix(math_node("MULTIPLY", seams, 0.75), base, (0.02, 0.018, 0.016))

    roughness = math_node("ADD", rough - 0.12, math_node("MULTIPLY", noise(3.1, 6), 0.24))
    roughness = math_node("ADD", roughness, math_node("MULTIPLY", soot, 0.3))
    metalness = math_node("MAXIMUM", metal, math_node("MULTIPLY", bare, 0.75))

    height = math_node("SUBTRACT", 1.0, seams)
    if crinkle:
        foil = node("ShaderNodeTexVoronoi", feature="F1")
        foil.inputs["Scale"].default_value = 5
        links.new(node("ShaderNodeTexCoord").outputs["Object"], foil.inputs["Vector"])
        height = math_node("ADD", height, math_node("MULTIPLY", foil.outputs["Distance"], crinkle), clamp=False)
    bump = node("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.6
    bump.inputs["Distance"].default_value = 0.03
    links.new(height, bump.inputs["Height"])
    links.new(rounded.outputs[0], bump.inputs["Normal"])

    packed = node("ShaderNodeCombineColor")
    for socket, value in zip(packed.inputs, (occlusion, roughness, metalness)):
        links.new(value, socket)
    base_out, packed_out = node("NodeReroute", name="base_out"), node("NodeReroute", name="packed_out")
    links.new(base, base_out.inputs[0])
    links.new(packed.outputs[0], packed_out.inputs[0])

    links.new(base_out.outputs[0], bsdf.inputs["Base Color"])
    links.new(roughness, bsdf.inputs["Roughness"])
    links.new(metalness, bsdf.inputs["Metallic"])
    links.new(bump.outputs[0], bsdf.inputs["Normal"])
    materials[name] = mat


def light_material(name, base, emission, strength, rough=0.15):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = (*emission, 1)
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*base, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Emission Color"].default_value = (*emission, 1)
    bsdf.inputs["Emission Strength"].default_value = strength
    materials[name] = mat


def make_materials():
    plated_material("hull_green", (0.075, 0.19, 0.165), wear=0.8, grime=0.6)
    plated_material("cabin_bone", (0.56, 0.49, 0.37), wear=0.55, grime=0.6, plate=(0.95, 0.6))
    plated_material("signal_orange", (0.62, 0.15, 0.025), wear=0.85, grime=0.5, groove=0.0)
    plated_material("tank_foil", (0.48, 0.25, 0.09), rough=0.42, metal=0.55, wear=0.15, grime=0.45,
                    plate=(1.5, 0.75), groove=0.6, crinkle=1.4)
    plated_material("bare_metal", (0.27, 0.26, 0.25), rough=0.42, metal=0.8, wear=0.5, grime=0.6, plate=(0.6, 0.4))
    plated_material("dark_metal", (0.05, 0.05, 0.052), rough=0.5, metal=0.6, wear=0.45, grime=0.4, groove=0.5)
    plated_material("nozzle", (0.16, 0.115, 0.09), rough=0.4, metal=0.85, wear=0.2, grime=0.8, plate=(0.14, 9), groove=0.8)
    plated_material("radiator", (0.10, 0.105, 0.11), rough=0.45, metal=0.35, wear=0.5, grime=0.35, plate=(1.05, 0.42))
    light_material("window_glass", (0.02, 0.025, 0.03), (1.0, 0.55, 0.2), 0.55)
    light_material("window_unlit", (0.012, 0.018, 0.024), (0.0, 0.0, 0.0), 0.0, rough=0.08)
    light_material("engine_glow", (0.0, 0.0, 0.0), (0.35, 0.72, 1.0), 9.0)
    light_material("nav_red", (0.2, 0, 0), (1.0, 0.04, 0.02), 12.0)
    light_material("nav_green", (0, 0.2, 0.05), (0.03, 1.0, 0.25), 12.0)
    light_material("lamp_white", (0.5, 0.5, 0.5), (1.0, 0.9, 0.75), 10.0)


# ---------------------------------------------------------------- geometry

def finish(name, bm, material, matrix=None, sharp=35):
    if matrix is not None:
        bm.transform(matrix)
        if matrix.determinant() < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=math.radians(sharp))
    mesh.materials.append(materials[material])
    mesh.attributes.new(SPINS, "BOOLEAN", "FACE")
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    is_light = material in {"window_glass", "engine_glow", "nav_red", "nav_green", "lamp_white", "window_unlit"}
    (lights if is_light else parts).append(obj)
    return obj


def project_box_uv(bm):
    """Plate UVs for flat-sided parts: project each face along its main axis."""
    uv = bm.loops.layers.uv.new(PANEL_UV)
    bm.normal_update()
    for face in bm.faces:
        axis = max(range(3), key=lambda i: abs(face.normal[i]))
        u, v = ((1, 2), (1, 0), (0, 2))[axis]
        for loop in face.loops:
            loop[uv].uv = (loop.vert.co[u], loop.vert.co[v])


def box(name, material, center, size, bevel=0.04, taper=(1, 1), rotation=None):
    """A bevelled box. `taper` scales the +Y end in X and Z."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        front = v.co.y > 0
        v.co = Vector((v.co.x * size[0] * (taper[0] if front else 1), v.co.y * size[1],
                       v.co.z * size[2] * (taper[1] if front else 1)))
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=1, affect="EDGES")
    project_box_uv(bm)
    matrix = Matrix.Translation(center) @ (rotation or Matrix()).to_4x4()
    return finish(name, bm, material, matrix)


def lathe(name, material, profile, segments=32, matrix=None, sharp=35):
    """Spin (radius, y) points around the Y axis; the normals face outward
    when y increases along the profile."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new(PANEL_UV)
    widest = max(r for r, _ in profile)
    rings, travelled, distance = [], [], 0.0
    for i, (r, y) in enumerate(profile):
        if i:
            distance += math.dist(profile[i - 1], (r, y))
        travelled.append(distance)
        if r < 1e-5:
            rings.append([bm.verts.new((0, y, 0))] * segments)
        else:
            rings.append([bm.verts.new((r * math.cos(a), y, r * math.sin(a)))
                          for a in (2 * math.pi * s / segments for s in range(segments))])
    for i in range(len(rings) - 1):
        for s in range(segments):
            t = (s + 1) % segments
            corners = [(rings[i][s], s, i), (rings[i + 1][s], s, i + 1),
                       (rings[i + 1][t], s + 1, i + 1), (rings[i][t], s + 1, i)]
            unique = list({id(c[0]): c for c in corners}.values())
            if len(unique) < 3:
                continue
            face = bm.faces.new([c[0] for c in unique])
            for loop, (_, step, ring) in zip(face.loops, unique):
                loop[uv].uv = (2 * math.pi * widest * step / segments, travelled[ring])
    return finish(name, bm, material, matrix, sharp)


def strut_into(bm, uv, a, b, radius, sides):
    a, b = Vector(a), Vector(b)
    turn = (b - a).to_track_quat("Y", "Z").to_matrix()
    ends = [[bm.verts.new(p + turn @ Vector((radius * math.cos(t), 0, radius * math.sin(t))))
             for t in (2 * math.pi * s / sides for s in range(sides))] for p in (a, b)]
    faces = [bm.faces.new((ends[0][s], ends[1][s], ends[1][(s + 1) % sides], ends[0][(s + 1) % sides]))
             for s in range(sides)]
    faces += [bm.faces.new(ends[0]), bm.faces.new(ends[1][::-1])]
    for face in faces:
        for loop in face.loops:
            loop[uv].uv = (0.2, (loop.vert.co - a).length + 0.2)


def struts(name, material, segments, radius=0.05, sides=8, matrix=None):
    """Tubes along a list of (start, end) pairs, as one object."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new(PANEL_UV)
    for a, b in segments:
        strut_into(bm, uv, a, b, radius, sides)
    return finish(name, bm, material, matrix)


def pipe(name, material, points, radius=0.05, sides=8, matrix=None):
    return struts(name, material, list(zip(points, points[1:])), radius, sides, matrix)


def slab(name, material, outline, thickness, matrix):
    """Extrude an (x, y) outline symmetrically in Z."""
    bm = bmesh.new()
    top = [bm.verts.new((x, y, thickness / 2)) for x, y in outline]
    bottom = [bm.verts.new((x, y, -thickness / 2)) for x, y in outline]
    count = len(outline)
    bm.faces.new(top)
    bm.faces.new(bottom[::-1])
    for i in range(count):
        j = (i + 1) % count
        bm.faces.new((top[j], top[i], bottom[i], bottom[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    project_box_uv(bm)
    return finish(name, bm, material, matrix)


def lettering(name, material, body, size, matrix):
    """Stencilled text as thin geometry. It reads along local X, facing local Z."""
    curve = bpy.data.curves.new(name, "FONT")
    curve.body = body
    curve.size = size
    curve.align_x, curve.align_y = "CENTER", "CENTER"
    curve.resolution_u = 2
    curve.space_character = 1.12
    text = bpy.data.objects.new(name, curve)
    bpy.context.scene.collection.objects.link(text)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(text.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bm = bmesh.new()
    bm.from_mesh(mesh)
    for layer in list(bm.loops.layers.uv):
        bm.loops.layers.uv.remove(layer)
    project_box_uv(bm)
    bpy.data.objects.remove(text)
    bpy.data.meshes.remove(mesh)
    return finish(name, bm, material, matrix)


def at(x, y, z):
    return Matrix.Translation((x, y, z))


def turn(axis, degrees):
    return Matrix.Rotation(math.radians(degrees), 4, axis)


def basis(x_axis, z_axis, origin):
    x, z = Vector(x_axis).normalized(), Vector(z_axis).normalized()
    y = z.cross(x)
    return Matrix.Translation(origin) @ Matrix((x, y, z)).transposed().to_4x4()


# --------------------------------------------------------------- the ship

def build_cabin():
    """The hammerhead: a pressure hull lying across the direction of flight."""
    center = Vector((0, 4.55, 0.12))
    across = at(*center) @ turn("Z", -90)  # lathe Y becomes ship +X
    r = 1.08
    lathe("cabin_hull", "cabin_bone",
          [(0.55, -2.32), (0.8, -2.24), (1.0, -2.02), (r, -1.78), (r, -0.9), (r, 0), (r, 0.9), (r, 1.78),
           (1.0, 2.02), (0.8, 2.24), (0.55, 2.32)], 48, across)
    for x in (-1.72, 1.72):
        lathe(f"cabin_band_{x:+.0f}", "signal_orange",
              [(r - .02, x - 0.15), (r + 0.03, x - 0.13), (r + 0.03, x + 0.13), (r - .02, x + 0.15)], 48, across)
    for x in (-0.95, 0.95):
        lathe(f"cabin_rib_{x:+.0f}", "bare_metal",
              [(r - .02, x - 0.07), (r + 0.06, x - 0.05), (r + 0.06, x + 0.05), (r - .02, x + 0.07)], 48, across)

    # Window band: seven framed panes looking forward and slightly down the nose.
    for row, (pitch, columns, width) in enumerate(((14, 7, 0.4), (50, 3, 0.46))):
        for i in range(columns):
            x = (i - (columns - 1) / 2) * (width + 0.075)
            frame = at(center.x + x, center.y, center.z) @ turn("X", pitch) @ at(0, r, 0)
            box(f"window_frame_{row}{i}", "dark_metal", (0, 0, 0), (width + 0.06, 0.16, 0.46), 0.03).data.transform(frame)
            pane = "window_unlit" if (row, i) in {(0, 1), (0, 5), (1, 2)} else "window_glass"
            box(f"window_{row}{i}", pane, (0, 0.055, 0), (width - 0.05, 0.08, 0.35), 0.025).data.transform(frame)
    box("cabin_brow", "hull_green", (0, center.y + 0.80, center.z + 0.80), (3.5, 0.5, 0.07), 0.02,
        rotation=turn("X", -42).to_3x3())
    box("cabin_chin", "hull_green", (0, center.y + 0.5, center.z - 0.98), (2.2, 1.3, 0.34), 0.08, (0.75, 0.6))
    for x in (-0.7, 0.7):
        lathe(f"chin_lamp_{x:+.0f}", "dark_metal", [(0.0, -0.1), (0.15, -0.1), (0.17, 0.12), (0.13, 0.12)], 16,
              at(x, center.y + 1.1, center.z - 0.98))
        lathe(f"chin_lamp_glass_{x:+.0f}", "lamp_white", [(0.13, 0.08), (0.0, 0.1)], 16,
              at(x, center.y + 1.1, center.z - 0.98))

    # Port end: docking collar.
    dock = at(*center) @ turn("Z", 90)
    lathe("dock_collar", "bare_metal",
          [(0.62, 2.2), (0.7, 2.3), (0.7, 2.5), (0.6, 2.52), (0.6, 2.72), (0.5, 2.74), (0.46, 2.6), (0.0, 2.58)], 32, dock)
    for i in range(6):
        a = math.tau * i / 6
        box(f"dock_latch_{i}", "signal_orange", (0, 0, 0), (0.13, 0.34, 0.1), 0.02).data.transform(
            dock @ at(0.66 * math.cos(a), 2.58, 0.66 * math.sin(a)) @ turn("Y", -math.degrees(a)))

    # Starboard end: the long sensor boom, the bird's bill.
    end = Vector((2.38, center.y, center.z))
    lathe("boom_root", "bare_metal", [(0.55, 2.25), (0.5, 2.42), (0.32, 2.5), (0.0, 2.52)], 24, across)
    tip = Vector((2.62, 8.9, -0.12))
    knee = Vector((2.62, 5.1, 0.12))
    pipe("boom_main", "bare_metal", [end, knee, tip], 0.075, 10)
    struts("boom_brace", "dark_metal", [((2.2, 5.35, 0.12), (2.62, 6.7, 0.02)), ((2.45, 4.9, 0.75), (2.62, 6.7, 0.02))], 0.035)
    for i, y in enumerate((5.6, 6.3, 7.0, 7.7)):
        lathe(f"boom_ring_{i}", "signal_orange" if i % 2 else "dark_metal",
              [(0.06, -0.07), (0.12, -0.06), (0.12, 0.06), (0.06, 0.07)], 12, at(2.62, y, 0.12 - 0.24 * (y - 5.1) / 3.8))
    lathe("boom_sensor", "cabin_bone", [(0.0, -0.35), (0.15, -0.3), (0.2, 0.0), (0.15, 0.3), (0.05, 0.42), (0.0, 0.43)],
          20, at(*tip))
    struts("boom_antennae", "bare_metal", [((2.62, 8.4, -0.1), (3.05, 8.25, 0.25)), ((2.62, 8.4, -0.1), (2.2, 8.25, 0.25)),
                                         ((2.62, 8.4, -0.1), (2.62, 8.25, -0.65))], 0.015, 6)

    # Roof hardware.
    box("roof_hatch", "bare_metal", (-0.35, center.y - 0.15, center.z + 1.08), (0.72, 0.72, 0.16), 0.05)
    box("roof_hatch_lid", "signal_orange", (-0.35, center.y - 0.15, center.z + 1.18), (0.5, 0.5, 0.06), 0.03)
    box("roof_box", "hull_green", (0.62, center.y - 0.2, center.z + 1.08), (0.6, 0.85, 0.26), 0.05)
    struts("roof_rails", "bare_metal", [((-1.3, center.y - 0.45, center.z + 1.13), (1.3, center.y - 0.45, center.z + 1.13)),
                                       ((-1.3, center.y + 0.28, center.z + 1.16), (1.3, center.y + 0.28, center.z + 1.16))], 0.022, 6)


def build_spine():
    box("neck", "hull_green", (0, 3.05, 0.05), (1.5, 1.5, 1.35), 0.12, (1.15, 1.1))
    for y in (2.6, 3.0, 3.4):
        box(f"neck_rib_{y}", "bare_metal", (0, y, 0.05), (1.72, 0.09, 1.5), 0.03)
    box("spine", "hull_green", (0, -0.9, 0), (0.86, 6.6, 0.95), 0.08)
    # Cross-braced truss above and below the tank row.
    for z, side in ((0.74, "top"), (-0.74, "bottom")):
        rails, braces = [], []
        for x in (-0.55, 0.55):
            rails.append(((x, 2.3, z), (x, -3.9, z)))
        ys = [2.3 - i * 1.03 for i in range(7)]
        for i, (a, b) in enumerate(zip(ys, ys[1:])):
            s = 1 if i % 2 else -1
            braces += [((0.55 * s, a, z), (-0.55 * s, b, z)), ((-0.55, a, z), (0.55, a, z))]
        struts(f"truss_rails_{side}", "bare_metal", rails, 0.055)
        struts(f"truss_braces_{side}", "dark_metal", braces, 0.035, 6)


def build_tanks():
    radius = 0.97
    arc = [(radius * math.sin(math.pi * i / 16), -radius * math.cos(math.pi * i / 16)) for i in range(17)]
    arc[0], arc[-1] = (0, -radius), (0, radius)
    for side in (-1, 1):
        for i, y in enumerate((1.65, -0.35, -2.35)):
            tag = f"{'port' if side < 0 else 'starboard'}_{i}"
            place = at(side * 1.42, y, -0.02)
            upright = place @ turn("X", 90)
            lathe(f"tank_{tag}", "tank_foil", arc, 36, upright)
            band = [(radius - 0.02, -0.08), (radius + 0.035, -0.06), (radius + 0.035, 0.06), (radius - 0.02, 0.08)]
            lathe(f"tank_belt_{tag}", "bare_metal", band, 36, upright)
            lathe(f"tank_strap_{tag}", "dark_metal", band, 36, place)
            lathe(f"tank_cap_{tag}", "signal_orange", [(0.3, 0.9), (0.27, 1.0), (0.16, 1.06), (0.0, 1.07)], 20, upright)
            pipe(f"tank_feed_{tag}", "bare_metal",
                 [(side * 1.42, y, 1.0), (side * 1.42, y, 1.2), (side * 0.75, y, 1.2), (side * 0.5, y, 0.85)], 0.055)
    # Outboard manifold tying the three tanks of a side together.
    for side in (-1, 1):
        x = side * 2.44
        pipe(f"manifold_{side}", "bare_metal", [(x, 2.0, -0.02), (x, -3.3, -0.02), (side * 1.3, -4.3, 0)], 0.07, 10)
        for i, y in enumerate((1.65, -0.35, -2.35)):
            box(f"valve_{side}_{i}", "signal_orange" if i == 1 else "dark_metal", (x, y, -0.02), (0.24, 0.34, 0.28), 0.04)


def build_deckhouse():
    """Service block on top of the spine: name plate, plumbing, dish mast."""
    box("deckhouse", "cabin_bone", (0, 0.75, 1.42), (0.95, 3.1, 0.82), 0.09, (0.92, 0.8))
    box("deckhouse_stripe", "signal_orange", (0, -0.62, 1.42), (0.985, 0.2, 0.86), 0.05)
    box("deckhouse_aft", "hull_green", (0, -1.75, 1.22), (0.9, 1.6, 0.5), 0.07)
    for side in (-1, 1):
        # Forward is to the right on the starboard side and to the left on the port side.
        lettering(f"name_{side}", "dark_metal", "GODWIT", 0.46,
                  basis((0, side, 0.0), (side, 0.012, 0), (side * 0.482, 0.62, 1.43)))
    for i in range(16):
        w, l, h = rng.uniform(.1, .32), rng.uniform(.12, .4), rng.uniform(.06, .18)
        aft = i % 2
        y = rng.uniform(-2.35, -1.15) if aft else rng.uniform(-0.3, 1.9)
        top = 1.47 if aft else 1.83 - (y + 0.8) * 0.026
        box(f"deck_kit_{i}", rng.choice(["bare_metal", "dark_metal", "hull_green", "bare_metal"]),
            (rng.uniform(-0.26, 0.26), y, top + h / 2 - 0.05), (w, l, h), 0.015)
    for i, x in enumerate((-0.3, 0.33)):
        pipe(f"deck_pipe_{i}", "bare_metal", [(x, 2.6, 0.9), (x, 2.45, 1.84), (x, -0.75, 1.93), (x, -1.1, 1.5), (x, -4.2, 1.2)], 0.035)

    struts("dish_mast", "bare_metal", [((0, -2.35, 1.3), DISH_PIVOT), ((0.3, -2.7, 1.3), DISH_PIVOT - Vector((0, 0, .25))),
                                      ((-0.3, -2.7, 1.3), DISH_PIVOT - Vector((0, 0, .25)))], 0.045)


def build_dish():
    """Built around DISH_PIVOT so that the game can turn it on its mast."""
    first = len(parts)
    aim = at(*DISH_PIVOT) @ at(0, 0, 0.18) @ turn("X", 38)
    bowl = [(0.82 * i / 8, 0.30 * (i / 8) ** 2) for i in range(9)]
    lathe("dish_bowl", "cabin_bone", [(0.0, -0.04)] + [(r, y - 0.04) for r, y in bowl[1:]] + [(0.84, 0.29)]
          + bowl[::-1], 36, aim)
    lathe("dish_hub", "dark_metal", [(0.0, -0.26), (0.16, -0.24), (0.2, -0.02), (0.0, 0.0)], 16, aim)
    struts("dish_feed_legs", "bare_metal",
           [((0.6 * math.cos(a), 0.16, 0.6 * math.sin(a)), (0, 0.72, 0)) for a in (0.5, 2.6, 4.7)], 0.018, 6, aim)
    lathe("dish_feed", "signal_orange", [(0.0, 0.62), (0.07, 0.63), (0.09, 0.78), (0.0, 0.8)], 12, aim)
    lathe("dish_yoke", "bare_metal", [(0.0, -0.1), (0.12, -0.1), (0.12, 0.14), (0.0, 0.14)], 16, at(*DISH_PIVOT) @ turn("X", 90))
    for obj in parts[first:]:
        for value in obj.data.attributes[SPINS].data:
            value.value = True


def build_radiators():
    """Forward-swept, drooping heat radiators on hinge arms."""
    for side in (-1, 1):
        tag = "port" if side < 0 else "starboard"
        mirror = Matrix.Diagonal((side, 1, 1, 1))
        fin = mirror @ at(1.45, -3.15, 0.5) @ turn("Y", 19)
        outline = [(0, 0.0), (4.5, 1.95), (4.85, 1.7), (4.85, 0.2), (4.5, -0.25), (0, -1.95)]
        lead = lambda s: 1.95 * s / 4.5
        trail = lambda s: -1.95 + 1.7 * s / 4.5
        slab(f"radiator_{tag}", "radiator", outline, 0.07, fin)
        slab(f"radiator_tip_{tag}", "signal_orange", [(4.32, 1.9), (4.5, 1.97), (4.88, 1.72), (4.88, 0.18), (4.5, -0.28), (4.32, -0.34)], 0.12, fin)
        slab(f"radiator_stripe_{tag}", "signal_orange", [(3.55, lead(3.55)), (3.75, lead(3.75)), (3.75, trail(3.75)), (3.55, trail(3.55))], 0.085, fin)
        struts(f"radiator_spars_{tag}", "bare_metal",
               [((0, 0, 0), (4.5, 1.95, 0)), ((0, -1.95, 0), (4.5, -0.25, 0)), ((0, 0, 0), (0, -1.95, 0))], 0.075, 8, fin)
        pipes = []
        for i in range(1, 8):
            f = i / 8
            pipes += [((0.05, -1.95 * f, z), (4.4, 1.9 - 2.18 * f, z)) for z in (0.05, -0.05)]
        struts(f"radiator_pipes_{tag}", "dark_metal", pipes, 0.028, 6, fin)
        struts(f"radiator_ribs_{tag}", "bare_metal",
               [((s, lead(s), z), (s, trail(s), z)) for s in (0.9, 1.9) for z in (0.06, -0.06)], 0.035, 6, fin)
        # A flat plate between the pipes carries the registration, readable from behind.
        plate = [(2.12, lead(2.12) - 0.28), (3.42, lead(3.42) - 0.28), (3.42, trail(3.42) + 0.28), (2.12, trail(2.12) + 0.28)]
        slab(f"registration_plate_{tag}", "cabin_bone", plate, 0.19, fin)
        lettering(f"registration_{tag}", "hull_green", "GW-04", 0.42,
                  fin @ at(2.77, 0.14, 0.1) @ Matrix.Diagonal((side, 1, 1, 1)) @ turn("Z", side * 22))
        # Hinge arms to the thrust block.
        arms = [((1.0, y, 0.25), (1.5, y, 0.48)) for y in (-3.4, -4.1, -4.8)]
        struts(f"radiator_arms_{tag}", "bare_metal", arms, 0.12, 10, mirror)
        lathe(f"nav_{tag}", "nav_red" if side < 0 else "nav_green",
              [(0.0, -0.11), (0.08, -0.08), (0.1, 0.0), (0.08, 0.08), (0.0, 0.11)], 12, fin @ at(4.9, 1.0, 0))


def build_engines():
    lathe("thrust_block", "hull_green", [(0.9, -5.45), (1.55, -5.4), (1.72, -5.2), (1.62, -4.3), (1.2, -3.85), (0.6, -3.7)],
          8, turn("Y", 22.5), sharp=20)
    lathe("thrust_band", "signal_orange", [(1.62, -5.0), (1.76, -4.98), (1.73, -4.75), (1.6, -4.73)], 8, turn("Y", 22.5), sharp=20)
    lathe("thrust_plate", "dark_metal", [(0.0, -5.5), (1.42, -5.5), (1.5, -5.42)], 8, turn("Y", 22.5), sharp=20)

    for name, x, z, scale in (("port", -0.98, -0.42, 1.0), ("starboard", 0.98, -0.42, 1.0), ("dorsal", 0.0, 0.92, 0.82)):
        place = at(x, -5.4, z) @ Matrix.Scale(scale, 4)
        lathe(f"engine_head_{name}", "bare_metal",
              [(0.0, -0.62), (0.3, -0.62), (0.34, -0.5), (0.5, -0.42), (0.52, -0.1), (0.62, -0.05), (0.62, 0.2)], 24, place)
        bell = [(0.27, -0.5), (0.34, -0.72), (0.5, -1.0), (0.65, -1.3), (0.76, -1.62), (0.82, -1.92)]
        lathe(f"engine_bell_{name}", "nozzle",
              [(r - 0.05, y) for r, y in bell] + [(0.80, -1.96)] + bell[::-1], 40, place)
        for i, (r, y) in enumerate(((0.52, -1.0), (0.78, -1.62))):
            lathe(f"engine_hoop_{name}_{i}", "dark_metal", [(r - .02, y - 0.05), (r + 0.05, y - 0.04), (r + 0.03, y + 0.04), (r - .04, y + 0.05)], 40, place)
        lathe(f"engine_glow_{name}", "engine_glow", [(0.0, -0.80), (0.36, -0.82)], 32, place)
        struts(f"engine_gimbal_{name}", "bare_metal",
               [((0.55 * math.cos(a), 0.0, 0.55 * math.sin(a)), (0.5 * math.cos(a + .3), -0.95, 0.5 * math.sin(a + .3)))
                for a in (math.tau * i / 6 for i in range(6))], 0.035, 6, place)
        flame = bpy.data.objects.new(f"flame_{name}", None)
        flame.location = (x, -5.4 - 1.9 * scale, z)
        flame.empty_display_size = 0.4
        bpy.context.scene.collection.objects.link(flame)


def build_landing_gear():
    for side in (-1, 1):
        x = side * 1.15
        z = -1.95
        pipe(f"skid_{side}", "dark_metal", [(x, 3.35, z + 0.42), (x, 2.8, z + 0.06), (x, 2.3, z), (x, -3.6, z), (x, -4.0, z + 0.15)], 0.1, 10)
        legs = []
        for y in (2.0, -0.9, -3.2):
            legs += [((x, y, z), (side * 0.45, y + 0.25, -0.5)), ((x, y, z), (side * 0.45, y - 0.55, -0.5))]
        struts(f"skid_legs_{side}", "bare_metal", legs, 0.055)
        for i, y in enumerate((2.0, -0.9, -3.2)):
            box(f"skid_foot_{side}_{i}", "signal_orange", (x, y, z), (0.27, 0.5, 0.25), 0.04)


def build_thrusters():
    """Small attitude thrusters on the cabin and the thrust block."""
    spots = [(-1.35, 4.2, 1.2, 0), (1.35, 4.2, 1.2, 0), (-1.35, 4.2, -1.0, 180), (1.35, 4.2, -1.0, 180),
             (0, -4.6, 1.72, 0), (0, -4.6, -1.62, 180)]
    for i, (x, y, z, flip) in enumerate(spots):
        place = at(x, y, z) @ turn("Y", flip)
        box(f"rcs_{i}", "bare_metal", (0, 0, 0), (0.36, 0.36, 0.2), 0.04).data.transform(place)
        for j, tilt in enumerate((-90, 0, 90, 180)):
            cone = place @ at(0, 0, 0.04) @ turn("Z", tilt) @ at(0, 0.16, 0)
            lathe(f"rcs_{i}_{j}", "dark_metal", [(0.0, 0.03), (0.045, 0.0), (0.09, 0.17), (0.07, 0.17), (0.0, 0.05)], 12, cone)
    lathe("strobe", "lamp_white", [(0.0, -0.07), (0.06, 0.0), (0.0, 0.08)], 12, at(0, 0.3, 1.98) @ turn("X", 90))


# ---------------------------------------------------------- bake and export

def select_only(objects):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def joined_copy(name, sources):
    copies = []
    for source in sources:
        copy = source.copy()
        copy.data = source.data.copy()
        bpy.context.scene.collection.objects.link(copy)
        copies.append(copy)
    select_only(copies)
    if len(copies) > 1:
        bpy.ops.object.join()
    result = bpy.context.view_layer.objects.active
    result.name = result.data.name = name
    return result


def bake_atlas(ship, size):
    """Flatten the procedural materials of `ship` into three textures."""
    scene = bpy.context.scene
    ship.data.uv_layers.new(name=BAKE_UV)
    ship.data.uv_layers.active = ship.data.uv_layers[BAKE_UV]
    ship.data.uv_layers[BAKE_UV].active_render = True
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0012, area_weight=0.2)
    bpy.ops.object.mode_set(mode="OBJECT")

    scene.render.engine = "CYCLES"
    scene.cycles.use_denoising = False
    scene.cycles.samples = 8
    scene.render.bake.margin = 6
    images = {}
    for key, socket in (("color", "base_out"), ("orm", "packed_out"), ("normal", None)):
        image = bpy.data.images.new(f"godwit_{key}", size, size, alpha=False)
        image.colorspace_settings.name = "sRGB" if key == "color" else "Non-Color"
        images[key] = image
        restore = []
        for slot in ship.material_slots:
            tree = slot.material.node_tree
            target = tree.nodes.new("ShaderNodeTexImage")
            target.image = image
            tree.nodes.active = target
            emit = None
            if socket:
                emit = tree.nodes.new("ShaderNodeEmission")
                tree.links.new(tree.nodes[socket].outputs[0], emit.inputs[0])
                tree.links.new(emit.outputs[0], tree.nodes["Material Output"].inputs[0])
            restore.append((tree, target, emit))
        bpy.ops.object.bake(type="EMIT" if socket else "NORMAL")
        for tree, target, emit in restore:
            tree.nodes.remove(target)
            if emit:
                tree.nodes.remove(emit)
                tree.links.new(tree.nodes["Principled BSDF"].outputs[0], tree.nodes["Material Output"].inputs[0])
        image.pack()
    return images


def atlas_material(images):
    mat = bpy.data.materials.new("godwit_atlas")
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    textures = {}
    for key, image in images.items():
        textures[key] = nodes.new("ShaderNodeTexImage")
        textures[key].image = image
    split = nodes.new("ShaderNodeSeparateColor")
    normal = nodes.new("ShaderNodeNormalMap")
    links.new(textures["color"].outputs[0], bsdf.inputs["Base Color"])
    links.new(textures["orm"].outputs[0], split.inputs[0])
    links.new(split.outputs["Green"], bsdf.inputs["Roughness"])
    links.new(split.outputs["Blue"], bsdf.inputs["Metallic"])
    links.new(textures["normal"].outputs[0], normal.inputs["Color"])
    links.new(normal.outputs[0], bsdf.inputs["Normal"])
    # The glTF exporter reads ambient occlusion from this specially named group.
    group = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
    group.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    occlusion = nodes.new("ShaderNodeGroup")
    occlusion.node_tree = group
    links.new(split.outputs["Red"], occlusion.inputs["Occlusion"])
    return mat


def keep_faces(obj, spinning):
    """Drop the faces that belong to the dish, or everything but the dish."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    spins = bm.faces.layers.bool[SPINS]
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[spins] != spinning], context="FACES")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.attributes.remove(obj.data.attributes[SPINS])


def make_game_model(size):
    hull = joined_copy("hull", parts)
    images = bake_atlas(hull, size)

    hull.data.materials.clear()
    hull.data.materials.append(atlas_material(images))
    hull.data.polygons.foreach_set("material_index", [0] * len(hull.data.polygons))
    hull.data.uv_layers.remove(hull.data.uv_layers[PANEL_UV])

    dish = joined_copy("dish", [hull])
    keep_faces(hull, spinning=False)
    keep_faces(dish, spinning=True)
    dish.data.transform(Matrix.Translation(-DISH_PIVOT))
    dish.location = DISH_PIVOT

    glow = joined_copy("engine_glow", [o for o in lights if o.data.materials[0].name == "engine_glow"])
    lamps = joined_copy("lamps", [o for o in lights if o.data.materials[0].name != "engine_glow"])
    for obj in (hull, dish, glow, lamps):
        for layer in [l.name for l in obj.data.uv_layers if l.name == PANEL_UV]:
            obj.data.uv_layers.remove(obj.data.uv_layers[layer])
        obj.data.validate()
    return [hull, dish, glow, lamps]


def into_collection(name, objects):
    collection = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(collection)
    for obj in objects:
        for owner in list(obj.users_collection):
            owner.objects.unlink(obj)
        collection.objects.link(obj)
    return collection


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    parser = argparse.ArgumentParser()
    parser.add_argument("out", type=Path)
    parser.add_argument("--size", type=int, default=2048, help="bake resolution")
    args = parser.parse_args(argv)
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    make_materials()
    for build in (build_cabin, build_spine, build_tanks, build_deckhouse, build_dish, build_radiators,
                  build_engines, build_landing_gear, build_thrusters):
        build()
    flames = [o for o in bpy.context.scene.objects if o.type == "EMPTY"]
    game = make_game_model(args.size)

    source = into_collection("Ship parts (edit these)", parts + lights)
    into_collection("Game model (baked)", game + flames)
    bpy.context.view_layer.layer_collection.children[source.name].hide_viewport = True
    source.hide_render = True
    bpy.ops.wm.save_as_mainfile(filepath=str(out / "godwit.blend"), compress=True)

    select_only(game + flames)
    bpy.ops.export_scene.gltf(filepath=str(out / "godwit.glb"), export_format="GLB", use_selection=True,
                              export_yup=True, export_image_format="WEBP", export_image_quality=88,
                              export_tangents=False)
    triangles = sum(len(p.vertices) - 2 for o in game for p in o.data.polygons)
    print(f"Godwit: {len(parts) + len(lights)} parts, {triangles} triangles, "
          f"glb {(out / 'godwit.glb').stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
