# ISTAT – Elenco comuni italiani

Quelle: Istituto Nazionale di Statistica (ISTAT), „Elenco comuni italiani“, abgerufen am 25.11.2026 über https://www.istat.it/storage/codici-unita-amministrative/Elenco-comuni-italiani.csv (SHA-256 der Quelldatei: 57eaf945182fc64fa05f80f1a5fb2a84cff55ebde2af6e3947a731776e7809e0).

Lizenz: Creative Commons Namensnennung 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/deed.de – laut ISTAT „Note legali“, https://www.istat.it/note-legali/.

Bearbeitung: Aus der Liste wurden nur die Gemeindenamen übernommen (Spalten „Denominazione in italiano“ und „Denominazione altra lingua“, an „/“ getrennt, dedupliziert, nach Länge sortiert). Ergebnis: `app/pro/src/municipalities.json` (SHA-256 06e19b6c4213d71a9e5dfd2fcd90809d71e321557e5edf6e83483437f2db7325). Verwendet zur lokalen Erkennung von „Comune di / Gemeinde + Gemeindename“.
