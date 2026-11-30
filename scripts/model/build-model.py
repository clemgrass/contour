# /// script
# requires-python = ">=3.12"
# dependencies = [
#   "onnx==1.23.2",
#   "onnxruntime==1.32.0",
#   "numpy==2.5.5",
# ]
# ///
"""Genera los trozos del modelo de Contour (ADR 0014, 0016, 0021).

Baja los ONNX de origen fijados por commit, transforma BiRefNet_lite como
describe docs/investigacion/2026-11-28-modelo.md ("Transformaciones del
modelo"), comprueba con onnxruntime que la máscara no cambia, y escribe
public/modelo/ y src/model/manifest.json.

Uso, desde la raíz del repo:
  uv run scripts/model/build-model.py           todo
  python3 scripts/model/build-model.py --fetch  solo baja las fuentes, sin
                                                dependencias

Detalle: docs/specs/2026-11-30-artefactos-modelo.md.
"""

import gzip
import hashlib
import json
import re
import shutil
import sys
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".cache" / "modelo-fuentes"
PUBLIC = ROOT / "public" / "modelo"
MANIFEST = ROOT / "src" / "model" / "manifest.json"
LICENSES = Path(__file__).resolve().parent / "licenses"

CHUNK_BYTES = 24 * 2**20
WEIGHTS_LOCATION = "pesos.bin"
# Los initializers float32 de este tamaño o más van a los pesos externos.
EXTERNAL_MIN_BYTES = 1024
DEFORM_BLOCKS = 20

# Fuentes fijadas por commit, con el SHA-256 del informe del modelo.
SOURCES = {
    "birefnet1024": (
        "onnx-community/BiRefNet_lite-ONNX",
        "de15b22ba131738a16dff04aab8bdf8dc32e3ac1",
        "onnx/model.onnx",
        "5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333",
    ),
    "birefnet512": (
        "studioludens/birefnet-lite-512",
        "962e67969ec6acec9c19fab76acee4f5e22e990c",
        "onnx/model.onnx",
        "1cb0fb360dadd15af77c639085d77a9df67db0c64315560c3de005f676345ac2",
    ),
    "modnet": (
        "Xenova/modnet",
        "fa2fa546052fba4c08921230a26cc69a333fca12",
        "onnx/model.onnx",
        "07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9",
    ),
}

# SHA-256 armados que fijó el informe. Si no coinciden, se avisa sin fallar:
# el informe no guardó su script y el orden de los nodos cambia los bytes.
REPORT_SHA256 = {
    "graph512": "16b48004daf1f18f31a7e14cb8d88851b513c1966ac1c48739417d07552b9ae5",
    "graph1024": "6880fc19faf0c2b46ee8a065c59ee02e9c60438347d566ba2519ac5cca230200",
    "weights": "c94f9646cff89a3a63d19905e3f3970e84a3520800177b979a4e2273bb126b7c",
}

# Umbrales de la comprobación a 512 (spec, "Script de transformación").
MAX_DIFF_FP32 = 1e-4
MIN_IOU_FP16 = 0.999
# Una imagen de prueba cuenta si su máscara cubre entre el 1 % y el 99 %.
MIN_FOREGROUND = 0.01


def fail(message: str) -> None:
    print(f"ERROR: {message}", file=sys.stderr)
    sys.exit(1)


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while block := stream.read(8 * 2**20):
            digest.update(block)
    return digest.hexdigest()


def fetch() -> dict[str, Path]:
    """Baja cada fuente si falta y verifica su SHA-256."""
    CACHE.mkdir(parents=True, exist_ok=True)
    paths = {}
    for key, (repo, commit, name, expected) in SOURCES.items():
        path = CACHE / f"{key}.onnx"
        if not path.exists() or sha256_file(path) != expected:
            url = f"https://huggingface.co/{repo}/resolve/{commit}/{name}"
            print(f"Bajando {url}")
            partial = path.with_suffix(".part")
            with urllib.request.urlopen(url) as response, partial.open("wb") as out:
                while block := response.read(8 * 2**20):
                    out.write(block)
            partial.replace(path)
        actual = sha256_file(path)
        if actual != expected:
            fail(f"{key}: el SHA-256 es {actual}, se esperaba {expected}.")
        print(f"{key}: SHA-256 de origen correcto.")
        paths[key] = path
    return paths


# --- Transformación de BiRefNet_lite -----------------------------------------


def remove_weight_identities(graph) -> int:
    """Paso 1: los Identity cuya entrada es un initializer se reemplazan por
    el initializer mismo."""
    initializers = {tensor.name for tensor in graph.initializer}
    alias = {}
    keep = []
    for node in graph.node:
        if node.op_type == "Identity" and node.input[0] in initializers:
            alias[node.output[0]] = node.input[0]
        else:
            keep.append(node)
    for node in keep:
        for i, name in enumerate(node.input):
            if name in alias:
                node.input[i] = alias[name]
    for output in graph.output:
        if output.name in alias:
            fail(f"La salida {output.name} sale de un Identity de pesos.")
    del graph.node[:]
    graph.node.extend(keep)
    return len(alias)


def replace_deform_convs(graph):
    """Paso 2: cada convolución deformable descompuesta (GatherND, Mul, Sum…)
    pasa a un nodo DeformConv. Devuelve los sesgos nuevos, en orden."""
    from onnx import helper, numpy_helper

    by_name = {node.name: node for node in graph.node}
    initializers = {tensor.name: tensor for tensor in graph.initializer}
    pattern = re.compile(r"^(.*/dec_att/(?:aspp1|aspp_deforms\.\d+))/atrous_conv/offset_conv/Conv$")
    blocks = [m.group(1) for node in graph.node if (m := pattern.match(node.name))]
    if len(blocks) != DEFORM_BLOCKS:
        fail(f"Se esperaban {DEFORM_BLOCKS} convoluciones deformables y hay {len(blocks)}.")

    def get(name: str):
        node = by_name.get(name)
        if node is None:
            fail(f"Falta el nodo {name}.")
        return node

    biases = []
    replacements = {}
    for block in blocks:
        offset_conv = get(f"{block}/atrous_conv/offset_conv/Conv")
        modulator = get(f"{block}/atrous_conv/Mul")
        regular = get(f"{block}/atrous_conv/Conv")
        add = get(f"{block}/atrous_conv/Add_3")
        batch_norm = get(f"{block}/bn/BatchNormalization")
        if batch_norm.input[0] != add.output[0]:
            fail(f"{block}: BatchNormalization no toma la salida de Add_3.")

        weight_name = regular.input[1]
        if not weight_name.endswith("atrous_conv.regular_conv.weight"):
            fail(f"{block}: el peso de la convolución es {weight_name}.")
        weight = initializers[weight_name]
        _, _, kernel_h, kernel_w = weight.dims
        if kernel_h != kernel_w:
            fail(f"{block}: kernel no cuadrado {kernel_h}x{kernel_w}.")

        # El sesgo es la constante que suma Add_3, como vector.
        constant = next(
            (node for node in graph.node if node.op_type == "Constant" and node.output[0] == add.input[1]),
            None,
        )
        if constant is None:
            fail(f"{block}: Add_3 no suma una constante.")
        attribute = next((a for a in constant.attribute if a.name == "value"), None)
        if attribute is None:
            fail(f"{block}: la constante de Add_3 no tiene `value`.")
        value = numpy_helper.to_array(attribute.t).reshape(-1)
        if value.shape[0] != weight.dims[0]:
            fail(f"{block}: el sesgo tiene {value.shape[0]} canales y el peso {weight.dims[0]}.")
        bias_name = weight_name.removesuffix(".weight") + ".bias"
        if bias_name in initializers:
            fail(f"{block}: ya existe un initializer {bias_name}.")
        biases.append(numpy_helper.from_array(value.astype("float32"), bias_name))

        pad = kernel_h // 2
        replacements[add.name] = helper.make_node(
            "DeformConv",
            inputs=[offset_conv.input[0], weight_name, offset_conv.output[0], bias_name, modulator.output[0]],
            outputs=[add.output[0]],
            name=f"{block}/atrous_conv/DeformConv",
            kernel_shape=[kernel_h, kernel_w],
            pads=[pad, pad, pad, pad],
            strides=[1, 1],
            dilations=[1, 1],
            group=1,
            offset_group=1,
        )

    # Cada DeformConv toma el lugar de su Add_3: sus entradas ya están
    # calculadas antes, así que el orden del grafo sigue siendo válido.
    nodes = [replacements.get(node.name, node) for node in graph.node]
    del graph.node[:]
    graph.node.extend(nodes)
    graph.initializer.extend(biases)
    return biases


def prune(graph) -> None:
    """Borra los nodos cuyas salidas nadie usa y los initializers huérfanos."""
    needed = {output.name for output in graph.output}
    keep = []
    for node in reversed(graph.node):
        if any(name in needed for name in node.output):
            keep.append(node)
            needed.update(name for name in node.input if name)
    keep.reverse()
    del graph.node[:]
    graph.node.extend(keep)
    initializers = [tensor for tensor in graph.initializer if tensor.name in needed]
    del graph.initializer[:]
    graph.initializer.extend(initializers)
    # Las formas anotadas de tensores que ya no existen solo ocupan espacio.
    infos = [info for info in graph.value_info if info.name in needed]
    del graph.value_info[:]
    graph.value_info.extend(infos)


def externalize(model) -> bytes:
    """Paso 3: los initializers float32 de 1 KiB o más pasan a WEIGHTS_LOCATION,
    contiguos y en orden. Devuelve esos pesos en fp32."""
    from onnx import TensorProto, numpy_helper
    from onnx.external_data_helper import set_external_data

    parts = []
    offset = 0
    for tensor in model.graph.initializer:
        if tensor.data_type != TensorProto.FLOAT:
            continue
        data = numpy_helper.to_array(tensor).astype("<f4").tobytes()
        if len(data) < EXTERNAL_MIN_BYTES:
            continue
        # set_external_data exige raw_data, aunque después se borre.
        tensor.raw_data = data
        tensor.ClearField("float_data")
        set_external_data(tensor, location=WEIGHTS_LOCATION, offset=offset, length=len(data))
        tensor.ClearField("raw_data")
        tensor.data_location = TensorProto.EXTERNAL
        parts.append(data)
        offset += len(data)
    return b"".join(parts)


def transform(path: Path) -> tuple[bytes, bytes]:
    """Devuelve el grafo serializado y los pesos fp32 externos."""
    import onnx
    from onnx import helper

    model = onnx.load(str(path))
    identities = remove_weight_identities(model.graph)
    replace_deform_convs(model.graph)
    prune(model.graph)
    for opset in model.opset_import:
        if opset.domain in ("", "ai.onnx"):
            opset.version = 19
    model.ir_version = helper.find_min_ir_version_for(list(model.opset_import))
    onnx.checker.check_model(model)

    ops = [node.op_type for node in model.graph.node]
    initializers = {tensor.name for tensor in model.graph.initializer}
    left = sum(1 for node in model.graph.node if node.op_type == "Identity" and node.input[0] in initializers)
    if left or ops.count("DeformConv") != DEFORM_BLOCKS or "GatherND" in ops:
        fail(f"{path.name}: quedan {left} Identity de pesos, {ops.count('DeformConv')} DeformConv y GatherND={'GatherND' in ops}.")
    print(f"{path.stem}: {identities} Identity de pesos quitados, {DEFORM_BLOCKS} DeformConv, {len(ops)} nodos.")

    weights = externalize(model)
    for tensor in model.graph.initializer:
        for entry in tensor.external_data:
            if entry.key == "location" and entry.value != WEIGHTS_LOCATION:
                fail(f"{tensor.name} apunta a {entry.value}.")
    return model.SerializeToString(), weights


# --- Comprobación con onnxruntime --------------------------------------------


def synthetic_inputs(size: int):
    """Dos imágenes deterministas normalizadas como espera BiRefNet."""
    import numpy as np

    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32).reshape(3, 1, 1)
    std = np.array([0.229, 0.224, 0.225], dtype=np.float32).reshape(3, 1, 1)
    axis = np.linspace(0, 1, size, dtype=np.float32)
    gradient = np.stack([np.tile(axis, (size, 1)), np.tile(axis[:, None], (1, size)), np.full((size, size), 0.5, np.float32)])
    y, x = np.mgrid[0:size, 0:size]
    disk = ((x - size / 2) ** 2 + (y - size / 2) ** 2 < (size * 0.3) ** 2).astype(np.float32)
    disk = np.stack([0.1 + 0.8 * disk] * 3)
    return [((image - mean) / std)[None].astype(np.float32) for image in (gradient, disk)]


def run(model_path: Path, inputs) -> list:
    import numpy as np
    import onnxruntime as ort

    options = ort.SessionOptions()
    options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    session = ort.InferenceSession(str(model_path), options, providers=["CPUExecutionProvider"])
    name = session.get_inputs()[0].name
    # La salida son logits: se pasa a [0, 1] con sigmoid.
    outputs = [1 / (1 + np.exp(-session.run(None, {name: image})[-1])) for image in inputs]
    del session
    return outputs


def iou(a, b) -> float:
    a, b = a >= 0.5, b >= 0.5
    union = (a | b).sum()
    return 1.0 if union == 0 else float((a & b).sum() / union)


def informative(mask) -> bool:
    """Una máscara casi vacía o casi llena no prueba nada: la IoU da 1,0
    igual."""
    return MIN_FOREGROUND <= float((mask >= 0.5).mean()) <= 1 - MIN_FOREGROUND


def require_finite(label: str, outputs) -> None:
    import numpy as np

    if not all(np.isfinite(output).all() for output in outputs):
        fail(f"{label}: la salida tiene NaN o infinitos.")


def fp32_from_fp16(weights16: bytes) -> bytes:
    import numpy as np

    return np.frombuffer(weights16, dtype="<f2").astype("<f4").tobytes()


def check_equivalence(original: Path, graph: bytes, weights32: bytes, weights16: bytes) -> None:
    import numpy as np

    inputs = synthetic_inputs(512)
    expected = run(original, inputs)
    with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
        folder = Path(tmp)
        (folder / "grafo.onnx").write_bytes(graph)
        (folder / WEIGHTS_LOCATION).write_bytes(weights32)
        exact = run(folder / "grafo.onnx", inputs)
        (folder / WEIGHTS_LOCATION).write_bytes(fp32_from_fp16(weights16))
        half = run(folder / "grafo.onnx", inputs)
    require_finite("512 original", expected)
    require_finite("512 transformado", exact)
    require_finite("512 transformado en fp16", half)
    max_diff = max(float(np.abs(a - b).max()) for a, b in zip(expected, exact))
    max_diff16 = max(float(np.abs(a - b).max()) for a, b in zip(expected, half))
    ious = [iou(a, b) for a, b in zip(expected, half)]
    foreground = [float((mask >= 0.5).mean()) for mask in expected]
    print(f"Comprobación a 512: diferencia máxima fp32 = {max_diff:.2e} (máximo {MAX_DIFF_FP32:.0e})")
    print(f"  IoU fp16 = {', '.join(f'{v:.5f}' for v in ious)} (mínimo {MIN_IOU_FP16})")
    print(f"  diferencia máxima fp16 = {max_diff16:.2e} (informativa)")
    print(f"  primer plano del original = {', '.join(f'{v:.1%}' for v in foreground)}")
    if not any(informative(mask) for mask in expected):
        fail("Ninguna imagen de prueba tiene un sujeto: la IoU no mediría nada.")
    if max_diff > MAX_DIFF_FP32 or min(ious) < MIN_IOU_FP16:
        fail("La máscara del modelo transformado no coincide con la del original.")


def check_runs_1024(graph: bytes, weights16: bytes) -> None:
    """El original de 1024 no cabe en este equipo (> 5 GB), así que no se
    compara. Al menos se ejecuta: carga, da números finitos y encuentra el
    disco."""
    with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
        folder = Path(tmp)
        (folder / "grafo.onnx").write_bytes(graph)
        (folder / WEIGHTS_LOCATION).write_bytes(fp32_from_fp16(weights16))
        [mask] = run(folder / "grafo.onnx", synthetic_inputs(1024)[1:])
    require_finite("1024 transformado", [mask])
    print(f"Ejecución a 1024 (fp16): primer plano del disco = {float((mask >= 0.5).mean()):.1%}")
    if not informative(mask):
        fail("El grafo de 1024 no encuentra el disco de la imagen de prueba.")


def check_external_layout(graph: bytes, weights_bytes: int) -> None:
    """Relee el grafo serializado: todos los pesos externos son float32, van
    a WEIGHTS_LOCATION y cubren exactamente los pesos, sin huecos."""
    import onnx
    from onnx import TensorProto

    model = onnx.load_from_string(graph)
    end = 0
    for tensor in model.graph.initializer:
        if tensor.data_location != TensorProto.EXTERNAL:
            continue
        info = {entry.key: entry.value for entry in tensor.external_data}
        if tensor.data_type != TensorProto.FLOAT or info.get("location") != WEIGHTS_LOCATION:
            fail(f"{tensor.name}: peso externo que no es float32 en {WEIGHTS_LOCATION}.")
        if int(info.get("offset", 0)) != end:
            fail(f"{tensor.name}: hay un hueco o un solapamiento en {WEIGHTS_LOCATION}.")
        end += int(info["length"])
    if end != weights_bytes:
        fail(f"Los pesos externos suman {end} bytes y {WEIGHTS_LOCATION} tiene {weights_bytes}.")


# --- Trozos, licencias y manifiesto ------------------------------------------


def shuffle16(data: bytes) -> bytes:
    """Primero todos los bytes bajos y después todos los altos (ADR 0016)."""
    import numpy as np

    pairs = np.frombuffer(data, dtype=np.uint8).reshape(-1, 2)
    return np.concatenate([pairs[:, 0], pairs[:, 1]]).tobytes()


def pack(assembled: bytes, encoding: str, license_name: str) -> tuple[dict, dict]:
    """Comprime y parte un archivo armado. Devuelve su entrada del manifiesto
    y los trozos por nombre."""
    raw = shuffle16(assembled) if encoding == "gzip-shuffle16" else assembled
    packed = gzip.compress(raw, compresslevel=9, mtime=0)
    sha = sha256_bytes(assembled)
    chunks, files = [], {}
    for at in range(0, len(packed), CHUNK_BYTES):
        data = packed[at : at + CHUNK_BYTES]
        chunk_sha = sha256_bytes(data)
        name = f"{chunk_sha[:16]}.bin"
        chunks.append({"name": name, "sha256": chunk_sha, "bytes": len(data)})
        files[name] = data
    files["LICENSE.txt"] = (LICENSES / f"{license_name}.txt").read_bytes()
    entry = {"dir": sha[:8], "sha256": sha, "bytes": len(assembled), "encoding": encoding, "chunks": chunks}
    return entry, files


def write_public(entries: dict, contents: dict) -> None:
    """Escribe public/modelo/ y borra lo que ya no está en el manifiesto."""
    PUBLIC.mkdir(parents=True, exist_ok=True)
    wanted = {entry["dir"]: contents[key] for key, entry in entries.items()}
    for path in PUBLIC.iterdir():
        if path.is_dir() and path.name in wanted:
            for child in path.iterdir():
                if child.name not in wanted[path.name]:
                    child.unlink()
        elif path.is_dir():
            shutil.rmtree(path)
        else:
            path.unlink()
    for folder, files in wanted.items():
        (PUBLIC / folder).mkdir(exist_ok=True)
        for name, data in files.items():
            target = PUBLIC / folder / name
            if not target.exists() or target.read_bytes() != data:
                target.write_bytes(data)


def main() -> None:
    paths = fetch()
    if "--fetch" in sys.argv:
        return
    import numpy as np

    graph512, weights32 = transform(paths["birefnet512"])
    graph1024, weights1024 = transform(paths["birefnet1024"])
    if weights1024 != weights32:
        fail("Los pesos de 512 y de 1024 no son idénticos: no se pueden compartir.")
    del weights1024
    weights16 = np.frombuffer(weights32, dtype="<f4").astype("<f2").tobytes()
    # Los grafos apuntan a pesos fp32; el navegador los arma desde fp16.
    for graph in (graph512, graph1024):
        check_external_layout(graph, len(weights32))

    check_equivalence(paths["birefnet512"], graph512, weights32, weights16)
    del weights32
    check_runs_1024(graph1024, weights16)

    assembled = {
        "weights": (weights16, "gzip-shuffle16", "birefnet"),
        "graph512": (graph512, "gzip", "birefnet"),
        "graph1024": (graph1024, "gzip", "birefnet"),
        "modnet": (paths["modnet"].read_bytes(), "gzip", "modnet"),
    }
    entries, contents = {}, {}
    for key, (data, encoding, license_name) in assembled.items():
        entries[key], contents[key] = pack(data, encoding, license_name)
        entry = entries[key]
        packed = sum(chunk["bytes"] for chunk in entry["chunks"])
        note = ""
        if key in REPORT_SHA256:
            note = " (igual al informe)" if entry["sha256"] == REPORT_SHA256[key] else f" (el informe dice {REPORT_SHA256[key][:16]}…)"
        print(f"{key}: {entry['bytes']} bytes, SHA-256 {entry['sha256']}{note}; {len(entry['chunks'])} trozos, {packed} bytes comprimidos.")

    write_public(entries, contents)
    manifest = {
        "files": entries,
        "qualities": {
            "fast": ["modnet"],
            "normal": ["graph512", "weights"],
            "detail": ["graph1024", "weights"],
        },
    }
    MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"Listo: {PUBLIC.relative_to(ROOT)}/ y {MANIFEST.relative_to(ROOT)}.")


if __name__ == "__main__":
    main()
