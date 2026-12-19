# GLiNER-Modell und Browseranpassung

Originalmodell: Fastino, `fastino/gliner2.5-multi-v1`, Revision `aaecfe45db1d828c963717054ccb868e8ad1f1d5`.
ONNX-Konvertierung: Dario Finardi, veröffentlicht durch Jugaad s.r.l.,
`jugaadsrl/gliner2.5-multi-v1-onnx`, Revision `3de2c11f55853b7919f985a59bfc8df27b5ec991`.
Beide Modellkarten deklarieren Apache-2.0; die unveränderten Karten und der Lizenztext liegen hier bei.

Das lokale PseudoDoc-Browserpaket ist eine Anpassung dieses ONNX-Exports.
Der Quellkonverter `scripts/convert-gliner-browser.py` (SHA-256 `f87b5793de8b4c27d24fa2282236461d74eb151a2fcdf78575d041f013baacde`)
speichert große FP32-Initialisierer des Encoders in FP16 und fügt Casts auf FP32 für die Berechnung ein.
Der Boundary-Head wird mit eingebetteten Gewichten gespeichert; `tokenizer.json` wird unverändert übernommen.
Die lokale Kennung `pseudodoc/gliner2.5-multi-onnx` bezeichnet kein eigenständig bestätigtes öffentliches Repository.

Die Lizenz der zugrunde liegenden Modellgewichte wird durch diese Anpassung nicht ersetzt.
Die Modellkarten sind unveränderte Herkunftsdokumente, keine nachgewiesenen Qualitätsaussagen über diese WebApp.
Ihre externen Bild- und Dokumentationslinks gehören nicht in den laufenden Editor.
Diese Datei dokumentiert Änderungen und Attribution; sie ist kein vom Upstream stammendes NOTICE.
