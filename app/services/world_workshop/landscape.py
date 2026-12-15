"""Seeded, fully three-dimensional scenery. Leave the centre clear for actors and model paths."""
from __future__ import annotations

import math
import random

import numpy as np

from services.world_workshop.convert import Product
from services.world_workshop.gltf import Model, linear

PALETTES = {
    # Grass, path, far ridge, near ridge, foliage, blossom, roof.
    "meadow": ("#87b864", "#e7bb78", "#6a92ab", "#55857d", "#407f55", "#87bd52", "#bd6244"),
    "orchard": ("#80b994", "#ecc392", "#897da7", "#5a8492", "#db728b", "#ffb3be", "#8e5c7d"),
    "alpine": ("#d5e6f4", "#91b5cc", "#6683af", "#627daf", "#275675", "#45848b", "#bf4945"),
}


class Terrain:
    """Group flat-shaded triangles by area so collision checks can see the space between trees."""
    def __init__(self, setting: str, seed: int):
        self.setting = setting
        self.random = random.Random(seed)
        self.colors = PALETTES[setting]
        self.points = []
        self.paint = []
        self.parts = []

    def finish_part(self, label: str):
        if self.points and (not self.parts or self.parts[-1][1] < len(self.points)):
            self.parts.append((label, len(self.points)))

    def face(self, a, b, c, color: str):
        self.points.extend((a, b, c))
        self.paint.append(color)

    def quad(self, a, b, c, d, color: str):
        self.face(a, b, c, color)
        self.face(a, c, d, color)

    def form(self, at, size, color: str, profile, sides=7, phase=0.0):
        """Stack rings (relative height, radius) around Y, following a counter-clockwise profile."""
        x, y, z = at
        w, h, depth = size
        angles = [phase + math.tau * i / sides for i in range(sides)]
        previous = []
        for lift, radius in profile:
            ring = [(x + w * radius * math.cos(a), y + h * lift, z + depth * radius * math.sin(a)) for a in angles]
            if previous:
                for i in range(sides):
                    if previous[i] != previous[i - 1]:
                        self.face(previous[i - 1], ring[i - 1], previous[i], color)
                    if radius:
                        self.face(previous[i], ring[i - 1], ring[i], color)
            previous = ring

    def mound(self, at, size, color, sides=7):
        self.form(at, size, color, [(-1, 0), (-.55, .81), (0, 1), (.6, .82), (1, 0)], sides, self.random.random())

    def box(self, at, size, color):
        w, h, d = size
        self.form(at, (w / math.sqrt(2), h, d / math.sqrt(2)), color,
                  [(0, 0), (0, 1), (1, 1), (1, 0)], 4, math.pi / 4)

    def build(self) -> Product:
        positions = np.asarray(self.points, dtype=np.float32)
        a, b, c = np.moveaxis(positions.reshape(-1, 3, 3), 1, 0)
        normals = np.cross(b - a, c - a)
        normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-8)
        colors = np.array([list(bytes.fromhex(c[1:])) for c in self.paint], dtype=np.float32) / 255
        model = Model(self.setting)
        material = model.material("Landscape")
        start = 0
        for label, stop in self.parts:
            faces = slice(start // 3, stop // 3)
            model.mesh(label, positions[start:stop], np.repeat(normals[faces], 3, axis=0), np.arange(stop - start),
                       np.repeat(linear(colors[faces]), 3, axis=0), material)
            start = stop
        return Product(model.glb(), np.ptp(positions, axis=0).tolist(), len(a), style=self.setting)


def _tree(stage: Terrain, x: float, z: float, h: float):
    dark, light = stage.colors[4:6]
    stage.box((x, -.1, z), (.065 * h, h * .65, .065 * h), "#694133")
    if stage.setting == "alpine":
        for i in range(3):
            r = h * (.34 - .055 * i)
            y = h * (.21 + i * .19)
            stage.form((x, y, z), (r, .48 * h, r), dark if not i else light, [(0, 0), (0, 1), (1, 0)])
            stage.form((x, y + h * .23, z), (r * .54, h * .27, r * .54), "#ebf5ff", [(0, 1), (1, 0)])
        return
    for j in (-1, 1, 0):
        radius = h * (.27 if j else .29)
        stage.mound((x + j * h * .17, h * (.60 if j else .8), z - j * .21),
                    (radius, radius, radius), dark if j < 0 else light)


def _skyline(stage: Terrain):
    rand = stage.random.uniform
    for ridge in range(2):
        for i in range(-5, 6):
            h = rand(6.7, 12.6) if not ridge else rand(2.6, 6.2)
            x, z = i * 8 + rand(-2, 2), -33 + 12 * ridge + rand(-2, 2)
            stage.form((x, -1, z), (rand(7, 11), h, 5), stage.colors[2 + ridge], [(0, 1), (.62, .5), (1, 0)])
            if not ridge:
                stage.form((x, h * .74 - 1, z), (3.9, h * .28, 1.94), "#eee9df", [(0, 1), (1, 0)])
    for i in range(-4, 5):
        stage.mound((i * 6, 0, -13.1), (7.5, rand(1.0, 2.45), 5), stage.colors[0], 10)
    for x, y in ((-15, 8.5), (-6, 6.9), (5, 9.1), (14, 7.2)):
        for j in range(4):
            stage.mound((x + j * 1.07, y + .46 * math.sin(j), -18), (1.55, rand(.42, .84), .77), "#fff5de")


def _trail(stage: Terrain):
    stage.quad((-50, -.04, 18), (50, -.04, 18), (50, -.04, -44), (-50, -.04, -44), stage.colors[0])
    previous = None
    for i in range(23):
        z = 8.0 - i
        x = -.4 + 1.7 * math.sin(.36 * z)
        edge = .48 + (22 - i) * .035
        a, b = (x - edge, .008, z), (x + edge, .008, z)
        if previous:
            stage.quad(*previous, b, a, stage.colors[1])
        previous = (a, b)


def _village(stage: Terrain):
    for x, z in ((-7.4, -8.6), (-5.35, -8), (5.4, -8), (8.5, -9.0)):
        stage.box((x, 0, z), (1.82, 1.63, 1.3), "#ffe3b5")
        stage.form((x, 1.6, z), (1.68, 1.24, 1.28), stage.colors[-1], [(0, 1), (1, 0)], 4, math.pi / 4)
        stage.box((x + .42, 1.7, z), (.27, .87, .28), "#904639")
        stage.box((x, .1, z + .66), (.38, .82, .05), "#674837")
        for dx in (-.55, .55):
            stage.box((x + dx, .67, z + .66), (.30, .44, .03), "#54839a")
    for side in (-1, 1):
        for i in range(6):
            stage.box((side * (2.65 + i), 0, -5.3), (.12, .68, .14), "#905e40")
        for y in (.22, .45):
            stage.box((side * 5.2, y, -5.3), (5.6, .10, .08), "#c18c55")


def _flora(stage: Terrain):
    rand = stage.random.uniform
    for side in (-1, 1):
        label = "Left grove" if side < 0 else "Right grove"
        # Separate bounds leave the space between the trees free for a camera or a moving prop.
        for i in range(8):
            _tree(stage, side * rand(4.4, 11), rand(-7.3, -1.75), rand(2.2, 5.2))
            stage.finish_part(f"{label} {i + 1}")
        _tree(stage, side * 4.65, .55, rand(3.3, 4.8))
        stage.finish_part(label)
    if stage.setting == "alpine":
        return
    for _ in range(158):
        x, z = rand(-6.5, 6.5), rand(-5.3, 3.8)
        if abs(x + .4 - 1.7 * math.sin(.36 * z)) < 1.17:
            continue
        r = rand(.026, .073)
        hue = stage.random.choice(("#ffe079", "#fffbe8", "#ffad72", "#eff9b6"))
        stage.form((x, 0, z), (r * .45, r * 2.4, r * .45), "#427833", [(0, 1), (1, .53)], 3)
        stage.form((x, 2.3 * r, z), (r, r, r), hue, [(-.6, 0), (0, 1), (1, 0)], 5)


def landscape(setting: str, seed: int) -> Product:
    stage = Terrain(setting, seed)
    _trail(stage)
    stage.finish_part("Path")
    _skyline(stage)
    stage.finish_part("Hills")
    _village(stage)
    stage.finish_part("Village")
    _flora(stage)
    stage.finish_part("Flowers")
    return stage.build()
