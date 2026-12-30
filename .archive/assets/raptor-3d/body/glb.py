"""Writes a small skinned glTF binary with quantized numbers (KHR_mesh_quantization), readable without a decoder."""
import json
import struct
import numpy as np

BYTE, UBYTE, SHORT, USHORT, UINT, FLOAT = 5120, 5121, 5122, 5123, 5125, 5126
KIND = {1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4", 16: "MAT4"}
TYPE = {BYTE: "i1", UBYTE: "u1", SHORT: "<i2", USHORT: "<u2", UINT: "<u4", FLOAT: "<f4"}
ARRAY, INDEX = 34962, 34963


class Glb:
    def __init__(self, note):
        self.doc = dict(asset=dict(version="2.0", generator=note), extensionsUsed=["KHR_mesh_quantization"], extensionsRequired=["KHR_mesh_quantization"],
                        scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[], accessors=[], bufferViews=[], skins=[], animations=[])
        self.data, self.pool = bytearray(), bytearray()

    def view(self, raw, target=None, stride=None):
        self.data += b"\0" * (-len(self.data) % 4)
        v = dict(buffer=0, byteOffset=len(self.data), byteLength=len(raw))
        if target:
            v["target"] = target
        if stride:
            v["byteStride"] = stride
        self.data += raw
        self.doc["bufferViews"].append(v)
        return len(self.doc["bufferViews"]) - 1

    def shared(self, raw):
        """Bytes at the end of one view that all short tables share, which spares each of them a view of its own."""
        self.pool += b"\0" * (-len(self.pool) % 4)
        at = len(self.pool)
        self.pool += raw
        return at

    def accessor(self, a, kind, target=None, normalized=False, bounds=False, pooled=False):
        """Rows of numbers; vertex rows are padded to four bytes as the format asks."""
        a = np.asarray(a).astype(TYPE[kind])
        a = a.reshape(len(a), -1)
        wide, item = a.shape[1], a.itemsize
        stride = None
        raw = a
        if target == ARRAY and wide * item % 4:
            more = (-wide * item % 4) // item
            raw = np.concatenate([a, np.zeros((len(a), more), a.dtype)], 1)
            stride = raw.shape[1] * item
        place = dict(bufferView="pool", byteOffset=self.shared(raw.tobytes())) if pooled else dict(bufferView=self.view(raw.tobytes(), target, stride))
        out = dict(**place, componentType=kind, count=len(a), type=KIND[wide])
        if normalized:
            out["normalized"] = True
        if bounds:
            out["min"], out["max"] = a.min(0).tolist(), a.max(0).tolist()
        self.doc["accessors"].append(out)
        return len(self.doc["accessors"]) - 1

    def sparse(self, a, kind, least):
        """Rows that are mostly zero: only those that move by `least` or more are stored."""
        a = np.asarray(a)
        on = np.nonzero((np.abs(a) >= least).any(1))[0]
        if not len(on):
            on = np.array([0])
        a = np.where((np.abs(a) >= least).any(1)[:, None], a, 0)
        rows = np.ascontiguousarray(a[on].astype(TYPE[kind]))
        index = on.astype(TYPE[USHORT if len(a) < 65536 else UINT])
        self.doc["accessors"].append(dict(componentType=kind, normalized=True, count=len(a), type=KIND[a.shape[1]], min=a.min(0).tolist(), max=a.max(0).tolist(), sparse=dict(
            count=len(on), indices=dict(bufferView=self.view(index.tobytes()), componentType=USHORT if len(a) < 65536 else UINT), values=dict(bufferView=self.view(rows.tobytes())))))
        return len(self.doc["accessors"]) - 1

    def add(self, where, **item):
        self.doc[where].append(item)
        return len(self.doc[where]) - 1

    def image(self, name, raw, mime):
        self.doc.setdefault("images", []).append(dict(name=name, mimeType=mime, bufferView=self.view(raw)))
        self.doc.setdefault("samplers", [dict(magFilter=9729, minFilter=9987)])
        texture = dict(sampler=0, source=len(self.doc["images"]) - 1)
        if mime == "image/webp":
            texture = dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=len(self.doc["images"]) - 1)))
            for k in ("extensionsUsed", "extensionsRequired"):
                if "EXT_texture_webp" not in self.doc[k]:
                    self.doc[k].append("EXT_texture_webp")
        self.doc.setdefault("textures", []).append(texture)
        return len(self.doc["textures"]) - 1

    def save(self, path):
        if self.pool:
            pool = self.view(bytes(self.pool))
            for a in self.doc["accessors"]:
                if a.get("bufferView") == "pool":
                    a["bufferView"] = pool
        doc = {k: v for k, v in self.doc.items() if v != []}
        self.data += b"\0" * (-len(self.data) % 4)
        doc["buffers"] = [dict(byteLength=len(self.data))]
        text = json.dumps(doc, separators=(",", ":")).encode()
        text += b" " * (-len(text) % 4)
        size = 12 + 8 + len(text) + 8 + len(self.data)
        with open(path, "wb") as f:
            f.write(struct.pack("<4sII", b"glTF", 2, size) + struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(self.data), b"BIN\0") + self.data)
        return size


def signed(a, bits=16):
    top = 2 ** (bits - 1) - 1
    return np.clip(np.round(np.asarray(a) * top), -top, top)


def weights_to_bytes(w):
    """Four weights per row that sum to exactly 255."""
    b = np.floor(w * 255)
    b[np.arange(len(b)), w.argmax(1)] += 255 - b.sum(1)
    return b
