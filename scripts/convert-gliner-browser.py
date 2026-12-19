"""Gepinnte ONNX-Quellen in lokale WASM-Artefakte umwandeln; kein Runtime-Download.

Vorbereitung: node scripts/prepare-gliner-browser.mjs
Ausführen: .model-work/.venv/bin/python scripts/convert-gliner-browser.py
Abhängigkeiten: onnx==1.19.1, onnxruntime==1.24.2 (nur Entwicklung).
"""
import hashlib
import json
from pathlib import Path
import shutil
import sys

import onnx
from onnx import TensorProto, helper, numpy_helper
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
source = json.loads((ROOT / "scripts/gliner-browser-source.json").read_text())
directory = ROOT / ".model-work/gliner-browser-source"
for file in source["files"]:
    path = directory / file["path"]
    with path.open("rb") as stream:
        if path.stat().st_size != file["bytes"] or hashlib.file_digest(stream, "sha256").hexdigest() != file["sha256"]:
            raise RuntimeError(f"Ungeprüfte GLiNER-Quelldatei: {path}")
directory /= "fp32_25"
output = ROOT / ".model-work/gliner-browser"
output.mkdir(exist_ok=True)
# Standard-ONNX: nur Gewichtsablage in FP16, Cast zurück zu FP32 vor der Rechnung.
# Kein Float16-Operator-/WebGPU-Zwang im Safari-WASM-Pfad.
encoder = onnx.load(str(directory / "encoder_fp32.onnx"))
casts = []
for weight in encoder.graph.initializer:
    if weight.data_type != TensorProto.FLOAT or len(weight.raw_data) < 4096:
        continue
    name = weight.name
    compact = numpy_helper.to_array(weight).astype(np.float16)
    if not np.isfinite(compact).all():
        raise RuntimeError(f"FP16-Gewicht nicht endlich: {name}")
    weight.CopyFrom(numpy_helper.from_array(compact, name + "__fp16_storage"))
    casts.append(helper.make_node("Cast", [weight.name], [name], to=TensorProto.FLOAT))
original_nodes = list(encoder.graph.node)
del encoder.graph.node[:]
encoder.graph.node.extend(casts + original_nodes)
onnx.checker.check_model(encoder)
onnx.save_model(encoder, str(output / "encoder.onnx"))
# Der optionale Vergleich ist NICHT das Produktpaket: q8 verfehlte die vorab
# definierte Qualitätsgrenze. FP16-Gewichtsablage erhält hier die FP32-Spans.
if "--quantize" in sys.argv:
    from onnxruntime.quantization import QuantType, quantize_dynamic
    quantize_dynamic(str(directory / "encoder_fp32.onnx"), str(output / "encoder-q8.onnx"),
                     weight_type=QuantType.QUInt8, op_types_to_quantize=["MatMul", "Gather"])
head = onnx.load(str(directory / "boundary_head_L256_fp32.onnx"))
onnx.save_model(head, str(output / "boundary-head.onnx"), save_as_external_data=False)
shutil.copyfile(directory / "tokenizer.json", output / "tokenizer.json")
files = []
for name in ["encoder.onnx", "boundary-head.onnx", "tokenizer.json"]:
    path = output / name
    with path.open("rb") as stream:
        files.append({"path": name, "bytes": path.stat().st_size,
                      "sha256": hashlib.file_digest(stream, "sha256").hexdigest()})
spec = {"key": "gliner-2.5", "id": "pseudodoc/gliner2.5-multi-onnx", "revision": source["revision"],
        "files": files}
(output / "assets.json").write_text(json.dumps(spec, indent=2) + "\n")
print(json.dumps(spec, indent=2))
