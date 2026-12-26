"""Bake the Rust world's basalt relief on a unit sphere in Blender 5.2.

Run from repository root after npm ci:
    blender -b --factory-startup --threads 2 --python-exit-code 1 --python scripts/blender/rock.py

Add -- --preview for a Cycles material study in .local/rock/preview.png.
"""

from pathlib import Path
import math
import subprocess
import sys

import bpy
import numpy as np
from mathutils import noise

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "public" / "worlds"
WORK = ROOT / ".local" / "rock"
W, H = 2048, 1024
SEED = 753496
BASIS = "PERLIN_NEW"


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def surface():
    # Pixel centres avoid coincident samples at the poles and at the UV seam.
    lon = (np.arange(W, dtype="f") + .5) * (math.tau / W)
    lat = math.pi / 2 - (np.arange(H, dtype="f") + .5) * (math.pi / H)
    lon, lat = np.meshgrid(lon, lat)
    return np.array([np.sin(lon) * np.cos(lat), np.cos(lon) * np.cos(lat), np.sin(lat)])


def sample(position, fn):
    # Blender's noise primitives expect individual coordinates. A typed iterator
    # avoids constructing millions of Python tuples before each evaluation.
    coords = zip(*(memoryview(axis.ravel()) for axis in position))
    return np.fromiter(map(fn, coords), dtype=np.float32, count=W * H).reshape(H, W)


def fbm(position, falloff=.75, octaves=7):
    return sample(position, lambda p: noise.fractal(p, falloff, 2.12, octaves, noise_basis=BASIS))


def faults(position):
    # Blender returns 2 * (F2 - F1) - 1. Plate boundaries coincide with F1 = F2.
    return .5 + .5 * sample(position, lambda p: noise.noise(p, noise_basis="VORONOI_F2F1"))


def impacts(xyz, weather, rng):
    """Great-circle ejecta rims, terraced basins, radial debris and central peaks."""
    relief, breccia, vents = np.zeros((3, H, W), dtype="f")
    for count, low, high in ((6, 31, 57), (92, 10, 28), (850, 3.2, 10), (5300, 1.0, 3.2)):
        for _ in range(count):
            x0 = rng.uniform(0, W)
            z = rng.uniform(-1, 1)
            y0 = np.arccos(z) * H / np.pi
            c = math.sqrt(1 - z * z)
            lon = x0 * math.tau / W
            r = rng.uniform(low, high)
            radius = r * math.pi / H
            bound = 2.5 * r + 1
            if bound > min(y0, H - y0):
                dx = W // 2
            else:
                dx = min(W // 2, math.ceil(bound * 1.4 / c))
            cols = np.arange(int(x0) - dx, int(x0) + dx) % W
            rows = np.arange(max(0, int(y0 - bound)), min(H, int(y0 + bound) + 1))[:, None]
            x, y, zz = xyz[:, rows, cols]
            sin, cos = math.sin(lon), math.cos(lon)
            d = np.sqrt((x - c * sin)**2 + (y - c * cos)**2 + (zz - z)**2) / radius
            wear = weather[rows, cols]
            d *= 1 + .067 * wear
            # A broad lip over a sharp broken ring, with size-dependent depth.
            rim = np.exp(-((d - 1.0) / .16)**2)
            basin = 1 - smooth(.56, .96, d)
            peak = np.exp(-(d / .17)**2)
            slope = rim - .95 * basin + .72 * peak
            strength = rng.uniform(.53, 1.0) * min(1., (r / 17)**.56)
            relief[rows, cols] += strength * slope
            breccia[rows, cols] += strength * (rim - .4 * basin + peak)
            if r >= 7:
                azimuth = np.arctan2(c * zz - z * (x * sin + y * cos), x * cos - y * sin)
                spokes = np.sin(20 * azimuth + wear) * np.cos(29 * azimuth)
                rays = smooth(.92, 1.1, d) * (1 - smooth(1.05, 2.4, d))
                breccia[rows, cols] += strength * rays * (.34 + .55 * spokes)
                if rng.random() < .105:
                    # Fractured vent arcs accumulate on one side of old calderas.
                    active = smooth(.07, .7, np.sin(3 * azimuth + .7 * wear))
                    vents[rows, cols] += peak * smooth(-.65, .21, wear) + .43 * active * rim**3
    return relief, breccia, vents


def bake():
    noise.seed_set(SEED)
    rng = np.random.default_rng(SEED)
    xyz = surface()
    print("Baking faulted mantle", flush=True)
    warp = np.stack([fbm(xyz * 3.7 + k, .84, 6) for k in (3.3, 18.5, 37.2)])
    crust = xyz + .083 * warp
    plate = fbm(crust * 1.93 + 4.5, .76, 8)
    ridge = sample(crust * 7.3, lambda p: noise.ridged_multi_fractal(
        p, .82, 2.09, 6, 1., 2., noise_basis=BASIS))
    grain = fbm(xyz * 86.7, .61, 3)
    detail = fbm(xyz * 24.9, .74, 4)
    basalt = fbm(crust * 5.4 - 15.3)
    print("Carving impact basins", flush=True)
    relief, dust, vents = impacts(xyz, grain + detail * .35, rng)

    # Magma is visible through a small subset of the crust. Outlying tributaries
    # narrow towards the edge of each hot region, leaving colder, unbroken slabs.
    print("Baking fissures", flush=True)
    a = faults(2.69 * (crust + .024 * warp) - 6.7)
    b = faults(8.42 * crust + 14.5)
    molten = smooth(-.11, .38, basalt - .24 * plate + .12 * detail)
    fissure = np.exp(-(a / (.005 + .016 * molten))**1.25)
    branch = np.exp(-(b / .028)**1.35) * smooth(.14, .01, a)
    glow = np.exp(-a / .055)
    lava = np.clip(
        molten * (1.14 * fissure + .62 * branch + .10 * glow)
        + .8 * vents, 0, 1)

    high = smooth(-.23, .27, plate + .24 * detail + .27 * (ridge - 1.24))
    strata = np.clip(.55 + .52 * (ridge - 1.25) + .36 * basalt + .14 * detail, 0, 1)
    elevation = .37 + .15 * plate + .12 * high + .145 * (ridge - 1.24)
    elevation += .026 * grain + .036 * detail + .21 * relief - .077 * lava
    height = np.clip(elevation, 0, 1)
    # Colour only. The runtime light and the independent lava mask do the shading.
    felsic = high * (.62 + .38 * strata)
    sediment = .65 * strata + .17 * detail + .11 * grain
    albedo = np.stack([
        20 + 40 * sediment + 175 * felsic + 67 * dust,
        18 + 32 * sediment + (44 + 80 * strata) * felsic + 54 * dust,
        22 + 30 * sediment + (5 + 51 * strata) * felsic + 39 * dust,
    ], axis=-1)
    return {"rock": albedo / 255, "rock-height": height, "lava": lava}


def export(name, data):
    # Sharp encodes the numerical maps without applying the display transform.
    target = OUTPUT / f"{name}.webp"
    pixels = np.rint(255 * np.clip(data, 0, 1)).astype("u1")
    channels = 3 if pixels.ndim == 3 else 1
    code = """
      const sharp = require('sharp')
      const [width,height,channels] = process.argv.slice(1,4).map(Number)
      sharp(require('fs').readFileSync(0),{raw:{width,height,channels}})
        .webp({quality:channels===1 ? 89 : 87,effort:5,smartSubsample:true}).toFile(process.argv[4])
        .catch(e=>{console.error(e);process.exit(1)})
    """
    subprocess.run(
        ["node", "-e", code, str(W), str(H), str(channels), str(target)],
        input=pixels.tobytes(), check=True, cwd=ROOT,
    )
    print(name, np.percentile(pixels, [0, 25, 50, 90, 99, 100]), target.stat().st_size, flush=True)


def preview():
    """Build and render a material study in a disposable background scene."""
    from mathutils import Vector

    if not bpy.app.background:
        raise RuntimeError("Run previews in a fresh background Blender process.")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    bpy.ops.mesh.primitive_uv_sphere_add(segments=256, ring_count=128)
    globe = bpy.context.object
    bpy.ops.object.shade_smooth()
    mat = bpy.data.materials.new(name="Iron basalt")
    globe.data.materials.append(mat)
    links = mat.node_tree.links
    nodes = mat.node_tree.nodes
    surface = nodes.get("Principled BSDF")
    surface.inputs["Roughness"].default_value = .82

    def texture(name):
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(str(OUTPUT / f"{name}.webp"))
        tex.image.colorspace_settings.name = "sRGB" if name == "rock" else "Non-Color"
        return tex.outputs["Color"]

    links.new(texture("rock"), surface.inputs["Base Color"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = .6
    bump.inputs["Distance"].default_value = .065
    links.new(texture("rock-height"), bump.inputs["Height"])
    links.new(bump.outputs["Normal"], surface.inputs["Normal"])
    heat = nodes.new("ShaderNodeMath")
    heat.operation = "MULTIPLY"
    heat.inputs[1].default_value = 4.1
    links.new(texture("lava"), heat.inputs[0])
    surface.inputs["Emission Color"].default_value = (1, .123, .003, 1)
    links.new(heat.outputs[0], surface.inputs["Emission Strength"])

    bpy.ops.object.light_add(type="SUN", location=(4, -2.0, 3))
    light = bpy.context.object
    light.data.energy = 4.2
    light.rotation_euler = (-light.location).to_track_quat("-Z", "Y").to_euler()
    scene.world = bpy.data.worlds.new("Atmosphere")
    scene.world.color = (.018, .021, .04)
    bpy.ops.object.camera_add(location=(0, -5, .45))
    camera = bpy.context.object
    camera.rotation_euler = Vector(-camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 2.15
    scene.camera = camera
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 4
    scene.cycles.max_bounces = 1
    scene.render.resolution_x = scene.render.resolution_y = 640
    scene.render.resolution_percentage = 100
    scene.render.filepath = str(WORK / "preview.png")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    OUTPUT.mkdir(exist_ok=True, parents=True)
    WORK.mkdir(exist_ok=True, parents=True)
    for name, data in bake().items():
        export(name, data)
    if "--preview" in sys.argv:
        preview()
