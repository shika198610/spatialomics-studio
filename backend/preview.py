"""Deterministic static previews in the workspace's Viridis color scale."""
import json
import os
import struct
from tempfile import NamedTemporaryFile
import zlib

import numpy as np

from backend.registry import BASE, DESCRIPTORS

WIDTH, HEIGHT, SUPERSAMPLE = 640, 360, 2
BACKGROUND = (246, 248, 249)
ANCHORS = json.loads((BASE/"src/viridis.json").read_text(encoding="utf8"))
COLORS = np.asarray([[int(color[offset:offset+2],16) for offset in (0,2,4)] for color in ANCHORS])


def preview_metadata(payload, descriptor):
    modality = descriptor["id"]
    feature = payload["default"][modality]
    scale = descriptor.get("display_scale", DESCRIPTORS["modality_types"].get(descriptor["type"], {}).get("display_scale", "linear"))
    values = np.asarray(payload["features"][modality][feature], dtype=np.float64)
    if scale == "log":
        values = np.log1p(values)
    return {"modality": modality, "feature": feature, "scale": scale,
            "min": round(float(values.min()), 5), "max": round(float(values.max()), 5)},values


def scene(payload, values):
    points = np.asarray([row[1:] for row in payload["spots"]], dtype=np.float64)
    lo, hi = points.min(axis=0), points.max(axis=0)
    width, height = WIDTH*SUPERSAMPLE, HEIGHT*SUPERSAMPLE
    scale = min(.86*width/max(hi[0]-lo[0],1), .84*height/max(hi[1]-lo[1],1))
    xs, ys = np.round((points-(hi+lo)/2)*scale+(width/2,height/2)).astype(int).T
    color_stop = np.floor((values-values.min())/(np.ptp(values) or 1)*255 + .5)*(len(COLORS)-1)/255
    stops = np.minimum(color_stop.astype(int), len(COLORS)-2)
    fraction = (color_stop-stops)[:,None]
    rgb = np.floor(COLORS[stops]*(1-fraction)+COLORS[stops+1]*fraction+.5).astype(np.uint8)
    pixels = np.empty((height,width,3), dtype=np.uint8)
    pixels[:] = BACKGROUND
    radius = max(2, min(12, round(payload["spacing"]*scale*.49)))
    for dy in range(-radius,radius+1):
        for dx in range(-radius,radius+1):
            if dx*dx+dy*dy > radius*radius:
                continue
            x,y = xs+dx,ys+dy
            visible=(x>=0)&(x<width)&(y>=0)&(y<height)
            pixels[y[visible],x[visible]]=rgb[visible]
    return pixels.reshape(HEIGHT,SUPERSAMPLE,WIDTH,SUPERSAMPLE,3).mean(axis=(1,3)).round().astype(np.uint8)


def chunk(kind, data):
    return struct.pack(">I",len(data)) + kind + data + struct.pack(">I",zlib.crc32(kind+data))


def generate_preview(payload, descriptor, path):
    meta, values = preview_metadata(payload, descriptor)
    pixels = scene(payload, values)
    rows = b"".join(b"\0"+row.tobytes() for row in pixels)
    png = (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR",struct.pack(">IIBBBBB",WIDTH,HEIGHT,8,2,0,0,0))
           + chunk(b"IDAT",zlib.compress(rows,9)) + chunk(b"IEND",b""))
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent,delete=False) as temp:
        temp.write(png)
    try:
        os.replace(temp.name,path)
    finally:
        from pathlib import Path
        Path(temp.name).unlink(missing_ok=True)
    return meta
