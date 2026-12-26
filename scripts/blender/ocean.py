"""Bake the ocean world's unlit, equirectangular textures with Blender 5.2.

blender --background --factory-startup --threads 2 --python scripts/blender/ocean.py
Append "-- --preview" for a half-resolution set in .local/ocean.
"""

import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import noise


ROOT = Path(__file__).resolve().parents[2]
PREVIEW = "--preview" in sys.argv
DEST = ROOT / (".local/ocean" if PREVIEW else "public/worlds")
DEST.mkdir(exist_ok=True, parents=True)
W = 1024 if PREVIEW else 2048
H = W // 2

# Blender image buffers begin in the south. The map uses pixel centers so a
# wrapping texture sampler interpolates continuously across the antimeridian.
U, V = np.meshgrid((np.arange(W, dtype="f") + 0.5) / W, (np.arange(H, dtype="f") + 0.5) / H)
LON = (U - 0.5) * (2 * np.pi)
LAT = (V - 0.5) * np.pi
noise.seed_set(6887)


def sphere(lon, lat):
    return np.stack((np.cos(lon) * np.cos(lat), np.sin(lon) * np.cos(lat), np.sin(lat)), axis=-1)


WORLD = sphere(LON, LAT)


def field(scale, seed, points=WORLD, octaves=7, falloff=0.56, ridge=False):
    """Sample Blender's native multifractals in sphere space, including the poles."""
    offset = np.array([14.62 + seed * 3.2, 8.82 + seed * 6.1, 21.77 + seed * 0.8], dtype="f")
    coords = np.ascontiguousarray(points * scale + offset, dtype="f").reshape(-1, 3)
    if ridge:
        def sample(point):
            return noise.ridged_multi_fractal(point, 0.86, 2.11, octaves, 1.0, 2.15, noise_basis="PERLIN_NEW")
    else:
        def sample(point):
            return noise.turbulence(point, octaves, False, noise_basis="PERLIN_NEW",
                                    amplitude_scale=falloff, frequency_scale=2.09)

    return np.fromiter(map(sample, coords), count=W * H, dtype="f").reshape(H, W)


def sat(x):
    return np.clip(x, 0.0, 1.0)


def smooth(low, high, value):
    t = sat((value - low) / (high - low))
    return t * t * (3.0 - 2.0 * t)


def pigment(a, b, weight):
    a = np.asarray(a, dtype="f")
    b = np.asarray(b, dtype="f")
    return a + (b - a) * sat(weight)[..., None]


def bake(name, data, quality):
    """Use Blender's Standard output transform, preserving numeric data values."""
    scene = bpy.context.scene
    scene.view_settings.view_transform = "Standard"
    scene.render.dither_intensity = 0.0
    output = scene.render.image_settings
    output.file_format = "WEBP"
    output.color_mode = "RGB"
    output.quality = quality
    if data.ndim == 2:
        data = data[..., None]
    rgba = np.ones((H, W, 4), dtype="f")
    s = sat(data)
    rgba[:, :, :3] = np.where(s <= 0.04045, s / 12.92, ((s + 0.055) / 1.055) ** 2.4)
    image = bpy.data.images.new(name, width=W, height=H, float_buffer=True)
    image.pixels.foreach_set(rgba.ravel())
    dest = DEST / (name + ".webp")
    image.save_render(str(dest), scene=scene)
    bpy.data.images.remove(image)
    print(f"{name}: {dest.stat().st_size // 1024} KiB", flush=True)


def ocean():
    # Plate boundaries separate broad continents from fragmented island arcs.
    plate = field(1.47, 2, octaves=9, falloff=0.52)
    basalt = field(4.65, 4, octaves=8, falloff=0.62)
    folds = field(9.2, 17, ridge=True)
    erosion = field(34.0, 18, octaves=5, falloff=0.69)
    coast = plate + basalt * 0.26 + erosion * 0.042 + (folds - 1.2) * 0.054 - 0.16
    land = smooth(-0.006, 0.004, coast)
    print(f"Land {100 * land.mean():.1f}%", flush=True)
    # A submerged continental shelf, with shallow lagoons and narrow pale reefs.
    shelf = sat((coast + 0.18) / 0.18)
    depth = smooth(-0.8, -0.07, coast + 0.06 * erosion)
    ocean_color = pigment([3, 18, 54], [8, 63, 135], depth)
    ocean_color = pigment(ocean_color, [12, 138, 189], shelf**2)
    ocean_color = pigment(ocean_color, [102, 243, 211], shelf**5 * (0.73 + erosion * 0.38))
    # Ocean height stays flat. Continental relief follows ranges of folded rock,
    # including a few peaks high enough to retain snow far from the poles.
    altitude = sat(coast * 1.74)
    belt = smooth(-0.11, 0.5, basalt + 0.27 * plate)
    ranges = sat((folds - 0.73) * 0.84 + 0.07 * erosion)
    relief = sat((0.16 + 0.72 * belt) * ranges**1.8 + 0.32 * altitude + 0.025 * erosion)
    height = 0.08 + land * (0.105 + relief * 0.815)
    moisture = field(2.61, 8, octaves=6)
    latitude = np.abs(LAT) / (np.pi / 2)
    dryness = smooth(-0.2, 0.48, moisture + 0.2 * erosion + np.sin(latitude * 8.0) * 0.18)
    soil = pigment([14, 63, 57], [97, 135, 80], sat(0.35 + moisture + 0.5 * erosion))
    soil = pigment(soil, [191, 157, 107], dryness)
    soil = pigment(soil, [153, 135, 119], smooth(0.25, 0.67, relief))
    soil = pigment(soil, [207, 204, 172], smooth(0.04, 0.0, coast) * 0.66)
    soil *= (0.84 + 0.24 * erosion + 0.25 * ranges)[..., None]
    frozen = smooth(0.68, 0.85, relief + latitude**2 * 0.44 + 0.21 * erosion)
    soil = pigment(soil, [227, 237, 241], frozen)
    color = pigment(ocean_color, soil, land)
    polar = smooth(0.821, 0.89, latitude + plate * 0.09 + erosion * 0.056 + basalt * 0.042)
    ice = pigment([125, 185, 218], [235, 248, 255], 0.67 + erosion * 0.54 + plate * 0.44)
    color = pigment(color, ice, polar)
    height += polar * (1.0 - land) * (0.14 + 0.11 * ranges)
    bake("ocean", color / 255, 83)
    bake("ocean-height", height, 85)


def weather():
    # Jet streams shear the field into thin cirrus. Local vortices advect the
    # moisture map in opposite directions in the two hemispheres.
    shear = field(3.9, 21, octaves=6)
    front = field(5.1, 22, octaves=7, falloff=0.6)
    lon = LON + 0.20 * np.sin(6.6 * LAT + shear * 0.53) + 0.079 * front
    lat = LAT + (0.046 * shear + 0.048 * front) * np.cos(LAT)
    p = sphere(lon, lat)
    eyewall = np.zeros_like(LAT)
    eye = np.zeros_like(LAT)
    for u, v, radius, spin, phase in [
        (0.139, 0.34, 0.24, 4.0, 2.7),
        (0.351, 0.575, 0.39, 6.7, 0.2),
        (0.593, 0.39, 0.27, 4.6, 1.4),
        (0.865, 0.715, 0.32, 5.2, 0.8),
    ]:
        center_lon, center_lat = (u - 0.5) * np.pi * 2, (v - 0.5) * np.pi
        lon_diff = (LON - center_lon + np.pi) % (2 * np.pi) - np.pi
        x = lon_diff * np.cos(center_lat)
        y = LAT - center_lat
        d = np.hypot(x, y) / radius
        zone = d < 1.2
        w = smooth(1.15, 0.5, d[zone])
        twist = np.sign(center_lat) * (spin * np.exp(-3.3 * d[zone]) + 0.21 * shear[zone])
        a = np.arctan2(y[zone], x[zone]) + twist
        stretch = d[zone] * radius
        warped = sphere(center_lon + stretch * np.cos(a) / np.cos(center_lat),
                        center_lat + stretch * np.sin(a))
        p[zone] = pigment(p[zone], warped, w)
        eyewall[zone] += w * (0.13 + np.exp(-((d[zone] - 0.113) / 0.077)**2) * 0.38
                               + np.cos(a * 2.0 + phase) * (spin * 0.027))
        eye[zone] += smooth(0.075, 0.032, d[zone])
    vapor = field(4.5, 23, p, octaves=6, falloff=0.61)
    clouds = field(12.0, 24, p, octaves=6, falloff=0.68)
    flakes = field(55.0, 25, p, octaves=4, falloff=0.68)
    humidity = 0.71 * vapor + 0.37 * clouds + 0.12 * flakes + eyewall - 0.035
    cover = smooth(-0.08, 0.53, humidity)
    thin = smooth(-0.25, 0.46, 0.44 * shear + 0.26 * front + clouds * 0.37)
    opacity = sat(cover * (0.86 + flakes * 0.26) + thin**2 * 0.38) * (1.0 - eye)
    print(f"Mean cloud cover {100 * opacity.mean():.1f}%", flush=True)
    bake("clouds", opacity, 79)


ocean()
weather()
