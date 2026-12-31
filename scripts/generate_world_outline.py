"""Generate the equirectangular basemap from Natural Earth's 110m land data.

Usage: python scripts/generate_world_outline.py path/to/ne_110m_land.geojson
Development-only dependency: numpy. The app loads generated paths offline.
Source: https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_110m_land.geojson
Public domain. Antarctica is omitted because it contains no standard cities.
"""
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
# Both coastlines and city anchors use these same projection constants.
WIDTH, HEIGHT = 2400, 1000
SCALE, LEFT, TOP, NORTH = 6.5, 30, 20, 84


def project(ring):
    points = np.asarray(ring)
    return np.column_stack((
        LEFT + (points[:, 0] + 180) * SCALE,
        TOP + (NORTH - points[:, 1]) * SCALE,
    ))


def simplify(points, tolerance=1.1):
    """Ramer–Douglas–Peucker simplification in projected pixel coordinates."""
    if len(points) < 3:
        return points
    a, b = points[0], points[-1]
    delta = b - a
    length = np.dot(delta, delta)
    t = np.clip((points - a) @ delta / length, 0, 1) if length else np.zeros(len(points))
    distances = np.linalg.norm(points - (a + t[:, None] * delta), axis=1)
    i = int(np.argmax(distances))
    if distances[i] <= tolerance:
        return points[[0, -1]]
    return np.concatenate([simplify(points[:i+1], tolerance)[:-1], simplify(points[i:], tolerance)])


def path_ring(ring):
    pts = simplify(project(ring))
    if len(pts) < 4:
        return ""
    pts = np.rint(pts[:-1]).astype(int)
    if len(set(map(tuple, pts))) < 3:
        return ""
    return "M" + "L".join(f"{x} {y}" for x, y in pts) + "Z"


def main():
    data = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    paths = []
    for feature in data["features"]:
        geometry = feature["geometry"]
        polygons = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]
        for polygon in polygons:
            if max(point[1] for point in polygon[0]) < -60:
                continue
            path = "".join(path_ring(ring) for ring in polygon)
            if path:
                paths.append(path)
    out = ROOT / "src/worldOutline.ts"
    out.write_text(
        "// Generated from public-domain Natural Earth 110m land.\n"
        "// Consistent equirectangular projection; no local geographic warping.\n"
        f"export const MAP_WIDTH={WIDTH},MAP_HEIGHT={HEIGHT},MAP_SCALE={SCALE},MAP_LEFT={LEFT},MAP_TOP={TOP},MAP_NORTH={NORTH};\n"
        'export const WORLD_OUTLINE_SOURCE = "https://www.naturalearthdata.com/";\n'
        "export const WORLD_OUTLINE_PATHS: readonly string[] = " + json.dumps(paths, indent=2) + ";\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
