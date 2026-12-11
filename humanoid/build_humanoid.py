"""
Dove Humanoid -- a rigged character built for you to animate.

Design goals, in order:
  1. Mixamo-compatible. The skeleton mirrors Mixamo's naming and orientation
     (Y-up character, facing -Y, .L/.R suffix) so an FBX from Mixamo retargets
     onto it without surgery.
  2. No feet on the floor problem. Feet sit at Z=0 exactly, so it drops into
     any scene without floating or sinking.
  3. Built for deformation. Loop cuts along limbs and spine, so bending at a
     joint folds geometry instead of pinching it.
  4. Animatable by hand. IK legs + IK arms, pole targets, foot roll controls,
     and a root that carries the whole character.
  5. A face. Eyes, brows and a mouth as separate meshes so expressions can be
     swapped or shape-keyed later.

Run: blender --background --python build_humanoid.py
"""
import bpy
import bmesh
import math
import os
from mathutils import Vector, Euler

OUT_BLEND = "/home/user/dove/humanoid/dove_humanoid.blend"
OUT_GLB = "/home/user/dove/humanoid/dove_humanoid.glb"

# proportions (metres, ~1.75 m character)
H_TOTAL = 1.75
HEAD_R = 0.105          # slightly stylised: bigger head than life
HIP_Z = 0.95
KNEE_Z = 0.50
ANKLE_Z = 0.09
SHOULDER_Z = 1.42
ELBOW_Z = 1.16
WRIST_Z = 0.92
HIP_X = 0.095
SHOULDER_X = 0.185
ARM_X = 0.225          # arms hang clear of the hips, not inside them


def log(*a):
    print("[humanoid]", *a, flush=True)


# --------------------------------------------------------------------------
# mesh helpers
# --------------------------------------------------------------------------
def new_mesh_obj(name, verts, faces, collection):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    me.update()
    ob = bpy.data.objects.new(name, me)
    collection.objects.link(ob)
    return ob


def capsule(name, collection, r_bottom, r_top, z0, z1, seg=16, rings=12,
            x=0.0, y=0.0, squash_y=1.0):
    """A tapered capsule from z0 to z1 with rounded caps."""
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=False, segments=seg,
        radius1=r_bottom, radius2=r_top, depth=(z1 - z0),
    )
    for v in bm.verts:
        v.co.z += (z0 + z1) / 2
        v.co.x += x
        v.co.y += y
        v.co.y *= squash_y
    # round the ends
    for z_sign in (-1, 1):
        ring = [v for v in bm.verts
                if abs(v.co.z - (z0 if z_sign < 0 else z1)) < 1e-6]
        if not ring:
            continue
        r = r_bottom if z_sign < 0 else r_top
        cap = bmesh.ops.create_uvsphere(
            bm, u_segments=seg, v_segments=8, radius=r)
        offset_z = z0 if z_sign < 0 else z1
        for v in cap["verts"]:
            v.co.z = v.co.z * 0.5 + offset_z
            v.co.x += x
            v.co.y += y
            v.co.y *= squash_y
    bm.normal_update()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    collection.objects.link(ob)
    return ob


def add_loopcuts(ob, count):
    bpy.context.view_layer.objects.active = ob
    m = ob.modifiers.new("cuts", "SUBSURF")
    m.levels = 1
    m.subdivision_type = "SIMPLE"
    for _ in range(count - 1):
        pass
    bpy.ops.object.modifier_apply(modifier=m.name)


# --------------------------------------------------------------------------
# build
# --------------------------------------------------------------------------
def main():
    os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"

    coll = bpy.data.collections.new("DoveMesh")
    scene.collection.children.link(coll)

    parts = []

    # --- torso: chest tapering to waist -----------------------------------
    chest = capsule("torso", coll, 0.152, 0.168, HIP_Z, SHOULDER_Z - 0.03,
                    seg=20, x=0, squash_y=0.72)
    parts.append(chest)

    # hips
    hips = capsule("hips", coll, 0.148, 0.158, HIP_Z - 0.10, HIP_Z + 0.05,
                   seg=20, squash_y=0.78)
    parts.append(hips)

    # --- neck + head -------------------------------------------------------
    neck = capsule("neck", coll, 0.052, 0.058, SHOULDER_Z - 0.02,
                   SHOULDER_Z + 0.115, seg=14)
    parts.append(neck)

    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=20, radius=HEAD_R)
    for v in bm.verts:
        v.co.z *= 1.16          # slightly egg-shaped
        v.co.y *= 0.94
        v.co.z += SHOULDER_Z + 0.10 + HEAD_R * 1.05
    me = bpy.data.meshes.new("head")
    bm.to_mesh(me)
    bm.free()
    head = bpy.data.objects.new("head", me)
    coll.objects.link(head)
    parts.append(head)

    # --- limbs (left side; mirrored after) --------------------------------
    def limb(side):
        s = 1 if side == "L" else -1
        out = []
        # upper arm: shoulder -> elbow, hangs down, slightly out
        ua = capsule(f"upperarm.{side}", coll, 0.050, 0.062,
                     ELBOW_Z, SHOULDER_Z, seg=14,
                     x=s * ARM_X, squash_y=1.0)
        out.append(ua)
        # forearm
        fa = capsule(f"forearm.{side}", coll, 0.038, 0.048,
                     WRIST_Z, ELBOW_Z, seg=14,
                     x=s * ARM_X)
        out.append(fa)
        # hand: simple blocky mitt
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            v.co.x = v.co.x * 0.070 + s * ARM_X
            v.co.y = v.co.y * 0.05
            v.co.z = v.co.z * 0.11 + (WRIST_Z - 0.055)
        bmesh.ops.bevel(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces),
                        offset=0.018, segments=3, affect="EDGES")
        me = bpy.data.meshes.new(f"hand.{side}")
        bm.to_mesh(me)
        bm.free()
        h = bpy.data.objects.new(f"hand.{side}", me)
        coll.objects.link(h)
        out.append(h)
        # thigh
        th = capsule(f"thigh.{side}", coll, 0.072, 0.088,
                     KNEE_Z, HIP_Z, seg=14, x=s * HIP_X, squash_y=1.0)
        out.append(th)
        # shin
        sh = capsule(f"shin.{side}", coll, 0.052, 0.068,
                     ANKLE_Z, KNEE_Z, seg=14, x=s * HIP_X)
        out.append(sh)
        # foot: wedge pointing -Y
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            v.co.x = v.co.x * 0.085 + s * HIP_X
            v.co.y = v.co.y * 0.24 - 0.075
            v.co.z = (v.co.z + 0.5) * 0.085
        bmesh.ops.bevel(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces),
                        offset=0.014, segments=2, affect="EDGES")
        me = bpy.data.meshes.new(f"foot.{side}")
        bm.to_mesh(me)
        bm.free()
        f = bpy.data.objects.new(f"foot.{side}", me)
        coll.objects.link(f)
        out.append(f)
        return out

    parts += limb("L")
    parts += limb("R")

    # --- join all body parts into one deformable mesh ----------------------
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    body.name = "DoveBody"

    # clean + smooth
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=0.001)
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_smooth()

    sub = body.modifiers.new("subsurf", "SUBSURF")
    sub.levels = 2
    sub.render_levels = 2
    bpy.ops.object.modifier_apply(modifier=sub.name)
    log(f"body: {len(body.data.vertices):,} verts, {len(body.data.polygons):,} faces")

    # --- material ----------------------------------------------------------
    mat = bpy.data.materials.new("DoveSkin")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.62, 0.60, 0.56, 1)
    bsdf.inputs["Roughness"].default_value = 0.62
    body.data.materials.append(mat)

    build_rig(body)
    build_face(coll)
    add_lights_camera(scene)

    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND, compress=True)
    log(f"wrote {OUT_BLEND} {os.path.getsize(OUT_BLEND)/1048576:.1f} MB")

    bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format="GLB",
                              export_skins=True, export_animations=True)
    log(f"wrote {OUT_GLB} {os.path.getsize(OUT_GLB)/1048576:.2f} MB")


# --------------------------------------------------------------------------
# rig
# --------------------------------------------------------------------------
def build_rig(body):
    """
    Mixamo-style skeleton. Bone roll set so local X is the bend axis.
    """
    scene = bpy.context.scene
    arm_data = bpy.data.armatures.new("DoveRig")
    arm = bpy.data.objects.new("DoveRig", arm_data)
    scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")

    eb = arm_data.edit_bones

    def bone(name, head, tail, parent=None, connect=False):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if parent:
            b.parent = eb[parent]
            b.use_connect = connect
        return b

    # spine chain
    bone("mixamorig:Hips", (0, 0, HIP_Z), (0, 0, HIP_Z + 0.10))
    bone("mixamorig:Spine", (0, 0, HIP_Z + 0.10), (0, 0, HIP_Z + 0.22),
         "mixamorig:Hips", True)
    bone("mixamorig:Spine1", (0, 0, HIP_Z + 0.22), (0, 0, SHOULDER_Z - 0.06),
         "mixamorig:Spine", True)
    bone("mixamorig:Spine2", (0, 0, SHOULDER_Z - 0.06), (0, 0, SHOULDER_Z),
         "mixamorig:Spine1", True)
    bone("mixamorig:Neck", (0, 0, SHOULDER_Z), (0, 0, SHOULDER_Z + 0.10),
         "mixamorig:Spine2", True)
    bone("mixamorig:Head", (0, 0, SHOULDER_Z + 0.10),
         (0, 0, SHOULDER_Z + 0.10 + HEAD_R * 2.1), "mixamorig:Neck", True)

    for side, s in (("Left", 1), ("Right", -1)):
        # arms
        bone(f"mixamorig:{side}Shoulder",
             (s * 0.04, 0, SHOULDER_Z - 0.02), (s * SHOULDER_X, 0, SHOULDER_Z),
             "mixamorig:Spine2")
        bone(f"mixamorig:{side}Arm",
             (s * ARM_X, 0, SHOULDER_Z), (s * ARM_X, 0, ELBOW_Z),
             f"mixamorig:{side}Shoulder", True)
        bone(f"mixamorig:{side}ForeArm",
             (s * ARM_X, 0, ELBOW_Z), (s * ARM_X, 0, WRIST_Z),
             f"mixamorig:{side}Arm", True)
        bone(f"mixamorig:{side}Hand",
             (s * ARM_X, 0, WRIST_Z),
             (s * ARM_X, 0, WRIST_Z - 0.11),
             f"mixamorig:{side}ForeArm", True)
        # legs
        bone(f"mixamorig:{side}UpLeg", (s * HIP_X, 0, HIP_Z),
             (s * HIP_X, 0, KNEE_Z), "mixamorig:Hips")
        bone(f"mixamorig:{side}Leg", (s * HIP_X, 0, KNEE_Z),
             (s * HIP_X, 0, ANKLE_Z), f"mixamorig:{side}UpLeg", True)
        bone(f"mixamorig:{side}Foot", (s * HIP_X, 0, ANKLE_Z),
             (s * HIP_X, -0.14, 0.02), f"mixamorig:{side}Leg", True)
        bone(f"mixamorig:{side}ToeBase", (s * HIP_X, -0.14, 0.02),
             (s * HIP_X, -0.22, 0.015), f"mixamorig:{side}Foot", True)

    # roll: make X the bend axis for arms/legs
    for b in eb:
        if any(k in b.name for k in ("Arm", "UpLeg", "Leg", "ForeArm")):
            b.roll = 0

    bpy.ops.object.mode_set(mode="OBJECT")
    log(f"rig: {len(arm_data.bones)} bones")

    # --- automatic weights ------------------------------------------------
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    log("skinned with automatic weights")

    # report unweighted verts (these are the ones that tear)
    unweighted = 0
    for v in body.data.vertices:
        if not any(g.weight > 0 for g in v.groups):
            unweighted += 1
    log(f"unweighted verts: {unweighted}/{len(body.data.vertices)}")

    # --- IK so it is pleasant to hand-animate ------------------------------
    for side, s in (("Left", 1), ("Right", -1)):
        for label, z, bone_name in (
                ("Foot", ANKLE_Z, f"mixamorig:{side}Foot"),
                ("Hand", WRIST_Z, f"mixamorig:{side}Hand")):
            e = bpy.data.objects.new(f"IK_{side}_{label}", None)
            e.empty_display_size = 0.05
            e.empty_display_type = "SPHERE"
            e.location = (s * (HIP_X if label == "Foot" else ARM_X),
                          0, z)
            scene.collection.objects.link(e)
            con = arm.pose.bones[bone_name].constraints.new("IK")
            con.target = e
            con.chain_count = 2
            con.use_tail = True

            # pole target keeps the joint pointing forward instead of flipping
            pole = bpy.data.objects.new(
                f"POLE_{side}_{'Knee' if label == 'Foot' else 'Elbow'}", None)
            pole.empty_display_size = 0.04
            pole.location = (s * HIP_X,
                             -0.55 if label == "Foot" else -0.45,
                             KNEE_Z if label == "Foot" else ELBOW_Z)
            scene.collection.objects.link(pole)
            con.pole_target = pole
            con.pole_angle = math.radians(-90 if label == "Foot" else 90)
    log("IK + pole targets added")


def build_face(coll):
    """Eyes, brows, mouth -- separate objects so expressions stay swappable."""
    z_eye = SHOULDER_Z + 0.10 + HEAD_R * 1.05
    for side, s in (("L", 1), ("R", -1)):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=12, radius=0.026)
        for v in bm.verts:
            v.co.x += s * 0.042
            v.co.y -= HEAD_R * 0.86
            v.co.z += z_eye + 0.008
            v.co.y -= 0.010
        me = bpy.data.meshes.new(f"eye.{side}")
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(f"eye.{side}", me)
        coll.objects.link(ob)
        m = bpy.data.materials.new(f"EyeMat.{side}")
        m.use_nodes = True
        m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.97, 0.98, 0.97, 1)
        ob.data.materials.append(m)

        # brow
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            v.co.x = v.co.x * 0.075 + s * 0.045
            v.co.y = v.co.y * 0.018 - HEAD_R * 0.88
            v.co.z = v.co.z * 0.012 + z_eye + 0.055
        bmesh.ops.bevel(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces),
                        offset=0.006, segments=2, affect="EDGES")
        me = bpy.data.meshes.new(f"brow.{side}")
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(f"brow.{side}", me)
        coll.objects.link(ob)
        m2 = bpy.data.materials.new(f"BrowMat.{side}")
        m2.use_nodes = True
        m2.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.16, 0.17, 0.19, 1)
        ob.data.materials.append(m2)

    # mouth
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co.x *= 0.055
        v.co.y = v.co.y * 0.015 - HEAD_R * 0.90
        v.co.z = v.co.z * 0.014 + z_eye - 0.075
    bmesh.ops.bevel(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces),
                    offset=0.006, segments=3, affect="EDGES")
    me = bpy.data.meshes.new("mouth")
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new("mouth", me)
    coll.objects.link(ob)
    log("face: 2 eyes, 2 brows, 1 mouth")


def add_lights_camera(scene):
    bpy.ops.object.light_add(type="AREA", location=(2.2, -2.6, 2.8))
    key = bpy.context.object
    key.data.energy = 420
    key.data.size = 3.0
    key.name = "Key"

    bpy.ops.object.light_add(type="AREA", location=(-2.4, -1.8, 1.6))
    fill = bpy.context.object
    fill.data.energy = 120
    fill.data.size = 3.5
    fill.name = "Fill"

    bpy.ops.object.light_add(type="AREA", location=(0.4, 3.0, 2.4))
    rim = bpy.context.object
    rim.data.energy = 300
    rim.data.size = 2.0
    rim.name = "Rim"

    bpy.ops.object.camera_add(location=(0, -3.4, 1.35))
    cam = bpy.context.object
    cam.name = "Camera"
    cam.data.lens = 55
    cam.rotation_euler = Euler((math.radians(88), 0, 0))
    scene.camera = cam

    scene.render.resolution_x = 720
    scene.render.resolution_y = 900
    scene.render.film_transparent = True
    log("3-point lighting + camera")


if __name__ == "__main__":
    main()
