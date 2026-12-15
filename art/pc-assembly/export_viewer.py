"""Build the desktop viewer asset from the original scene, without saving the .blend.

From repository root with Blender 4.5 LTS:
blender --background --factory-startup --disable-autoexec art/pc-assembly/pc-assembly-v4.blend --python-exit-code 1 --python art/pc-assembly/export_viewer.py
"""

import json
from pathlib import Path
import struct

import bpy
from mathutils import Matrix


ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "frontend/public/pc-viewer/assembly-v2.glb"

# cooling.ts builds these parts at the original pivots. Only the rear rotor
# and diffuser are shared by all of the procedurally assembled case fans.
PIVOTS_ONLY = {"RIG_CASE_FRONT_FANS", "RIG_CPU_COOLER", "RIG_CPU_COOLER_FAN"}
REAR_SURFACES = {"Dark swept fan blades", "Ice-blue fan diffuser"}


def lightweight_geometry(objects):
    """Keep component silhouettes and edge highlights. Skip sub-pixel machining."""
    for obj in objects:
        for mod in obj.modifiers:
            if mod.type == "BEVEL":
                mod.show_viewport = mod.width >= .006
                mod.segments = 1 if mod.width < .014 else 2
        if obj.type != "CURVE":
            continue
        curve = obj.data
        curve.resolution_u = min(curve.resolution_u, 6)
        curve.bevel_resolution = min(curve.bevel_resolution, 1)


def web_material(mat):
    inputs = mat.node_tree.nodes["Principled BSDF"].inputs
    # Cycles procedural brushed noise cannot be represented in core glTF.
    for link in list(inputs["Normal"].links):
        mat.node_tree.links.remove(link)
    mat.use_backface_culling = True
    if inputs["Transmission Weight"].default_value:
        # Separate alpha-blended panes avoid a full extra refraction pass.
        inputs["Transmission Weight"].default_value = 0
        inputs["Base Color"].default_value = (.16, .26, .34, 1)
        inputs["Alpha"].default_value = .12 if "side" in mat.name else .15
        inputs["Roughness"].default_value = .22
        mat.surface_render_method = "BLENDED"
    if inputs["Emission Strength"].default_value:
        inputs["Emission Strength"].default_value = .6 if "accent" in mat.name else 1


def bake_rig(name, pivot, objects, graph):
    """Merge evaluated curves and meshes at the rig pivot, retaining split normals."""
    if name in PIVOTS_ONLY:
        empty = bpy.data.objects.new(name, None)
        bpy.context.scene.collection.objects.link(empty)
        empty.location = pivot
        empty.select_set(True)
        return name

    vertices, faces, normals, material_indices = [], [], [], []
    materials = {}
    for source in sorted(objects, key=lambda o: o.name):
        obj = source.evaluated_get(graph)
        if len(obj.material_slots) != 1 or not obj.active_material:
            raise ValueError(f"Expected one material on {source.name}")
        index = materials.setdefault(obj.active_material, len(materials))
        transform = Matrix.Translation(-pivot) @ obj.matrix_world
        normal_matrix = transform.to_3x3().inverted().transposed()
        if normal_matrix.determinant() <= 0:
            raise ValueError(f"Unexpected mirrored mesh {source.name}")
        mesh = obj.to_mesh()
        try:
            start = len(vertices)
            vertices.extend(transform @ vertex.co for vertex in mesh.vertices)
            corners = [(normal_matrix @ n.vector).normalized() for n in mesh.corner_normals]
            for triangle in mesh.loop_triangles:
                face = tuple(start + v for v in triangle.vertices)
                a, b, c = (vertices[i] for i in face)
                # Some bevel corners collapse only after baking to rig coordinates.
                if (b - a).cross(c - a).length_squared < 1e-20:
                    continue
                faces.append(face)
                normals.extend(corners[i] for i in triangle.loops)
                material_indices.append(index)
        finally:
            obj.to_mesh_clear()

    combined = bpy.data.meshes.new(name + "_surfaces")
    combined.from_pydata(vertices, [], faces, shade_flat=False)
    for mat in materials:
        combined.materials.append(mat)
    combined.polygons.foreach_set("material_index", material_indices)
    combined.normals_split_custom_set(normals)
    combined.update()
    node = bpy.data.objects.new(name, combined)
    bpy.context.scene.collection.objects.link(node)
    node.location = pivot
    node.select_set(True)
    return name


def check_export(expected_names):
    data = OUTPUT.read_bytes()
    magic, version, total, json_size, chunk = struct.unpack_from("<4sIII4s", data)
    if (magic, version, total, chunk) != (b"glTF", 2, len(data), b"JSON"):
        raise ValueError("Invalid glTF binary header")
    gltf = json.loads(data[20:20 + json_size])
    if any(gltf.get(k) for k in ("animations", "cameras", "images", "extensionsRequired")):
        raise ValueError("Expected a static, self-contained glTF with core materials")
    roots = gltf["scenes"][gltf["scene"]]["nodes"]
    nodes = {gltf["nodes"][i]["name"]: gltf["nodes"][i] for i in roots}
    if set(nodes) != expected_names:
        raise ValueError("Missing viewer part or unexpected root")
    if {name for name, node in nodes.items() if "mesh" not in node} != PIVOTS_ONLY:
        raise ValueError("Unexpected empty pivot or redundant cooling geometry")
    rear = gltf["meshes"][nodes["RIG_CASE_REAR_FAN"]["mesh"]]["primitives"]
    if len(rear) != 2 or {gltf["materials"][p["material"]]["name"] for p in rear} != REAR_SURFACES:
        raise ValueError("Rear fan must contain the shared rotor and diffuser")
    primitives = [p for mesh in gltf["meshes"] for p in mesh["primitives"]]
    if any("NORMAL" not in p["attributes"] or "material" not in p for p in primitives):
        raise ValueError("Missing surface normals or material")
    triangles = sum(gltf["accessors"][p["indices"]]["count"] // 3 for p in primitives)
    print(f"{OUTPUT.name}: {len(roots)} rigs, {len(primitives)} batches, "
          f"{triangles:,} triangles, {len(data):,} bytes")


def main():
    if not bpy.app.background or Path(bpy.data.filepath).name != "pc-assembly-v4.blend":
        raise RuntimeError("Run in background with pc-assembly-v4.blend loaded")
    scene = bpy.context.scene
    scene.frame_set(1)
    rigs = sorted(bpy.data.objects["PC_ASSEMBLY_ROOT"].children, key=lambda rig: rig.name)
    if len(rigs) != 22 or not all(rig.name.startswith("RIG_") for rig in rigs):
        raise ValueError("Expected all 22 assemblies of v4")
    parts = {rig.name: list(rig.children) for rig in rigs}
    pivots = {rig.name: rig.matrix_world.translation.copy() for rig in rigs}
    for name in PIVOTS_ONLY:
        parts[name] = []
    parts["RIG_CASE_REAR_FAN"] = [obj for obj in parts["RIG_CASE_REAR_FAN"]
                                  if obj.active_material.name in REAR_SURFACES]
    for rig in rigs:
        rig.name = "Source_" + rig.name
    # Keep the case shroud visible when swapping the PSU or viewing it separately.
    cover = [obj for obj in parts["RIG_PSU"] if obj.name.startswith("PSU.cover")]
    if not cover:
        raise ValueError("Missing case shroud")
    parts["RIG_PSU_COVER"] = cover
    parts["RIG_PSU"] = [obj for obj in parts["RIG_PSU"] if obj not in cover]
    pivots["RIG_PSU_COVER"] = pivots["RIG_PSU"]
    objects = [obj for children in parts.values() for obj in children]
    lightweight_geometry(objects)
    for mat in {obj.active_material for obj in objects}:
        web_material(mat)
    bpy.ops.object.select_all(action="DESELECT")
    graph = bpy.context.evaluated_depsgraph_get()
    names = {bake_rig(name, pivots[name], children, graph) for name, children in parts.items()}
    bpy.context.view_layer.update()
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    result = bpy.ops.export_scene.gltf(
        filepath=str(OUTPUT), export_format="GLB", use_selection=True,
        export_yup=True, export_current_frame=True, export_animations=False,
        export_texcoords=False, export_normals=True, export_cameras=False,
        export_lights=False, export_extras=False, export_draco_mesh_compression_enable=False,
    )
    if "FINISHED" not in result:
        raise RuntimeError("glTF export failed")
    check_export(names)


if __name__ == "__main__":
    main()
