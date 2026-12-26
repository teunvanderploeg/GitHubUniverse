"""Bake the gas giant and its ring profile in Blender 5.2.

Run from the repo root:
    blender -b --factory-startup --threads 2 --python-exit-code 1 --python scripts/blender/gas.py

The color maps contain neither sunlight nor shadows. Blender's Perlin noise
drives a flow field that distorts latitude belts and anticyclonic storms.
"""
from pathlib import Path

import bpy
import numpy as np
from mathutils import noise


OUT = Path(__file__).resolve().parents[2] / "public" / "worlds"
OUT.mkdir(exist_ok=True, parents=True)
W, H = 2048, 1024
noise.seed_set(28814)
rng = np.random.default_rng(4118)


def bake(name, rgb, alpha=None, quality=94):
    """Blender's float pixels are linear scene values, ordered bottom up."""
    scene = bpy.context.scene
    scene.view_settings.view_transform = "Standard"
    scene.render.dither_intensity = 0.0
    fmt = scene.render.image_settings
    fmt.file_format = "WEBP"
    fmt.color_mode = "RGBA" if alpha is not None else "RGB"
    fmt.quality = quality
    h, w, _ = rgb.shape
    image = bpy.data.images.new(name, w, h, alpha=True, float_buffer=True)
    pixels = np.ones((h, w, 4), dtype=np.float32)
    color = np.clip(rgb, 0, 1)
    pixels[:, :, :3] = np.where(color < .04045, color / 12.92, ((color+.055)/1.055)**2.4)
    if alpha is not None:
        pixels[:, :, 3] = alpha
        pixels[:, :, :3] *= alpha[:, :, None]
    image.pixels.foreach_set(pixels.ravel())
    image.save_render(filepath=str(OUT / (name+".webp")), scene=scene)
    bpy.data.images.remove(image)


def ramp(values, stops):
    anchors, hexes = zip(*stops)
    palette = np.array([list(bytes.fromhex(c)) for c in hexes], np.float32)/255
    return np.stack([np.interp(values, anchors, channel) for channel in palette.T], -1).astype('f')


def smooth(t):
    x = np.clip(t, 0, 1)
    return x*x*(3-2*x)


def field():
    """Blend the edges of a three-channel Blender noise tile in both directions."""
    side, apron = 192, 24
    n = side + apron
    a = np.array([noise.noise_vector((x/8, y/8, 12.83), noise_basis="PERLIN_NEW")
                  for y in range(n) for x in range(n)], 'f').reshape(n, n, 3)
    w = smooth(np.arange(apron, dtype='f')/apron)[:, None, None]
    for _ in range(2):
        a[:apron] = a[:apron]*w + a[side:]*(1-w)
        a = a[:side].transpose(1, 0, 2)
    return a


FIELD = field()


def sample(x, y, channel):
    """Periodic bilinear lookup, with coordinates in Blender noise cells."""
    x = (x*8) % 192
    y = (y*8) % 192
    ix, iy = x.astype('i'), y.astype('i')
    tx, ty = x-ix.astype('f'), y-iy.astype('f')
    # A tiny negative float32 value can round to exactly one period.
    ix %= 192
    iy %= 192
    jx, jy = (ix+1)%192, (iy+1)%192
    b = FIELD[:, :, channel]
    return (b[iy, ix]*(1-tx)+b[iy, jx]*tx)*(1-ty)+(b[jy, ix]*(1-tx)+b[jy, jx]*tx)*ty


def storm(x, y, cx, cy, radius, aspect, twist, roll):
    """An ellipse with a coherent eye and sharply sheared outer cloud bands."""
    dx = (x-cx*W+W/2) % W - W/2
    dy = y-cy*H
    dx, dy = dx/radius, (dy + roll*dx)*aspect/radius
    r2 = dx*dx+dy*dy
    angle = twist*np.exp(-1.13*r2)
    c, s = np.cos(angle), np.sin(angle)
    rx, ry = c*dx-s*dy, s*dx+c*dy
    x = x+(rx-dx)*radius
    y = y+(ry-dy)*radius/aspect-roll*(rx-dx)*radius
    return x, y, np.sqrt(r2)


def giant():
    y, x = np.mgrid[:H, :W].astype('f')+.5
    latitude = (y/H-.5)*np.pi
    shear = np.cos(latitude)
    u, v = x.copy(), y.copy()
    # A cascade of progressively wider eddies bends filaments into weather fronts.
    for i, n in enumerate((16, 8, 4, 2, 1)):
        f = 24*n/W
        px, py = u*f, v*f + 3.17*i
        du = sample(px, py, i%3)
        dv = sample(px, py, (i+1)%3)
        u += .31*du/f
        v += .21*dv/f*shear
    for _ in range(143):
        lon, lat = rng.random(), rng.uniform(.075, .925)
        size, shape = rng.uniform(11, 45), rng.uniform(1.05, 1.9)
        turn, tilt = rng.choice((-1, 1))*rng.uniform(2.4, 6.3), rng.uniform(-.17, .17)
        u, v, _ = storm(u, v, lon, lat, size, shape, turn, tilt)
    accent = np.zeros_like(y)
    eye = np.zeros_like(y)
    # Storm centers are (longitude, latitude) in normalized UV coordinates.
    for warmth, *spec in [
        (1.0, .282, .417, 127, 1.81, 10.4, -.05),
        (.15, .422, .612, 73, 1.51, -5.2, .14),
        (.15, .067, .647, 88, 2.12, -6.5, .15),
        (1.0, .786, .374, 116, 1.77, -11.2, .04),
        (.15, .895, .57, 78, 1.56, 6.0, -.10),
        (.15, .57, .51, 91, 1.95, 6.9, -.06),
    ]:
        u, v, d = storm(u, v, *spec)
        accent += np.exp(-3.8*d*d) * warmth
        eye += np.exp(-((d-.53)*10)**2)*.14 - np.exp(-23*d*d)*.23
    # Longitude is cyclic. Latitude acquires differential rotation and narrow jets.
    for _ in range(5):
        du = sample(u*48/W, v*.041, 0)
        dv = sample(u*48/W, v*.041, 1)
        u += 2.3*du
        v += 2.1*dv*shear
    u += 39*np.sin(v*.054) + 10*np.sin(v*.12)
    u += sample(u*24/W, v*.033, 1)*31
    v += sample(u*24/W, v*.04, 0)*6*shear
    jets = (
        .112*np.sin(v*.021-1.42) + .089*np.sin(v*.065+.37)
        + .061*np.sin(v*.091+2.53) + .025*np.cos(v*.17)
        + .019*np.sin(v*.31) + .013*np.sin(v*.62)
    )
    wisps = sample(u*24/W, v*.136, 1)
    wisps += .52*sample(u*48/W, v*.37, 2)
    wisps += .25*sample(u*96/W, v*.8, 0)
    broad = sample(u*24/W, v*.025, 2)
    detail = sample(x*312/W, y*.31, 0)
    val = .47 + jets + broad*.30 + wisps*.124 + detail*.023 + eye
    polar = smooth((np.abs(latitude)-.95)/.6)
    val = val*(1-polar)+(.32+.075*np.sin(y*.116))*polar
    base = ramp(val, [
        (.03,'110b2b'),(.18,'251352'),(.33,'402785'),(.48,'8858c4'),
        (.61,'bd94ef'),(.79,'eddef7'),(.96,'fff7ec')])
    amber = ramp(val, [
        (.03,'450846'),(.31,'a73565'),(.51,'eb887d'),(.70,'ffc9a3'),(.91,'fff0d6')])
    mix = smooth(.65+sample(u*24/W, v*.015, 0)*1.3)*smooth((val-.55)*4)*.61
    mix = np.maximum(mix, smooth(accent*1.6)*.94)
    mix *= 1-polar
    bake("gas", base+(amber-base)*mix[:, :, None])


def rings():
    width = 2048
    u = (np.arange(width, dtype='f')+.5)/width
    grain = sum(np.interp(u, np.linspace(0,1,n), rng.normal(size=n))*gain
                for n,gain in [(14,.33),(65,.21),(250,.16),(800,.17),(2048,.14)])
    a = np.interp(u,
        [0,.025,.08,.23,.245,.35,.42,.53,.59,.63,.637,.702,.709,.76,.87,.94,.98,1],
        [0,.04,.12,.17,.48,.60,.83,.76,.94,.88,.008,.003,.48,.57,.45,.36,.19,0])
    for start, stop in [(.119,.135),(.223,.237),(.43,.438),(.501,.506),(.613,.619),
                       (.636,.705),(.882,.897),(.94,.947)]:
        a[(u>start)&(u<stop)] = 0
    alpha = np.clip(a*(1+.35*grain),0,1)
    rgb = ramp(.42+.15*grain+.31*a+.12*np.sin(u*19),
               [(.04,'786c9d'),(.32,'a995d8'),(.51,'dbc1f2'),(.71,'ffdbc4'),(.94,'fff3db')])
    bake("rings", np.tile(rgb,(8,1,1)), np.tile(alpha,(8,1)), quality=99)


rings()
giant()
