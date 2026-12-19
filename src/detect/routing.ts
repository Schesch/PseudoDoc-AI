/** Erkennung ist unabhängig von der Ausgabewahl: gewählte lokale Modelle + alle Regeln.
 * Vergleich und bekannte Grenzen: docs/decisions/007-gliner-modellstrategie.md.
 */
import type { EntityType } from "../core/types";
import { resolveModel } from "./models";

export type ModelKey = "multilingual-bert" | "multilang-pii" | "gliner-2.5";
export type ModelChoice = "multilang-pii" | "gliner-2.5" | "both";
export type Locale = "de" | "it" | "en";
export const DEFAULT_MODEL = "gliner-2.5" as const;
export const MODEL_CHOICES: readonly ModelChoice[] = ["multilang-pii", "gliner-2.5", "both"];

export interface EntityClass {
  readonly key: string;
  readonly label: Record<Locale, string>;
  readonly entityTypes: readonly EntityType[];
  readonly validators: boolean;
}

/** Behandlungsgruppen, keine Download-Schalter. */
export const ENTITY_CLASSES: readonly EntityClass[] = [
  { key: "person", label: { de: "Personen", it: "Persone", en: "People" }, entityTypes: ["PERSON"], validators: false },
  { key: "project", label: { de: "Projektname", it: "Nome del progetto", en: "Project name" }, entityTypes: ["PROJECT"], validators: true },
  { key: "organization", label: { de: "Organisationen / Firmen", it: "Organizzazioni / aziende", en: "Organizations / companies" }, entityTypes: ["ORGANIZATION"], validators: false },
  { key: "address", label: { de: "Adressen / Orte", it: "Indirizzi / luoghi", en: "Addresses / places" }, entityTypes: ["ADDRESS"], validators: false },
  { key: "date", label: { de: "Datumsangaben", it: "Date", en: "Dates" }, entityTypes: ["DATE"], validators: true },
  { key: "email", label: { de: "E-Mail (inkl. PEC)", it: "E-mail (incl. PEC)", en: "Email (incl. PEC)" }, entityTypes: ["EMAIL"], validators: true },
  { key: "phone", label: { de: "Telefonnummern", it: "Numeri di telefono", en: "Phone numbers" }, entityTypes: ["PHONE"], validators: true },
  { key: "taxId", label: { de: "Steuer-/USt-Nummern", it: "Codice fiscale / P.IVA", en: "Tax / VAT numbers" }, entityTypes: ["TAX-ID", "VAT-ID"], validators: true },
  { key: "bankAccount", label: { de: "Bankverbindung / Karten", it: "Coordinate bancarie / carte", en: "Bank / card numbers" }, entityTypes: ["BANK-ACCOUNT"], validators: true },
  { key: "caseDoc", label: { de: "Akten-/Ausweis-/Dokumentnummern", it: "Fascicoli / documenti d'identità", en: "Case / identity / document numbers" }, entityTypes: ["CASE-ID", "DOCUMENT-ID"], validators: true },
  { key: "vehicle", label: { de: "Kfz-Kennzeichen", it: "Targhe", en: "Vehicle plates" }, entityTypes: ["VEHICLE-ID"], validators: true },
  { key: "property", label: { de: "Grundbuch / Kataster", it: "Libro fondiario / catasto", en: "Land register / cadastre" }, entityTypes: ["PROPERTY-ID"], validators: true },
  { key: "network", label: { de: "IP-Adressen / URLs", it: "Indirizzi IP / URL", en: "IP addresses / URLs" }, entityTypes: ["IP", "URL"], validators: true },
];

export function planDetection(model: ModelKey | "both" = DEFAULT_MODEL, alreadyLoaded: readonly ModelKey[] = []) {
  const models: ModelKey[] = model === "both" ? ["multilang-pii", "gliner-2.5"] : [model];
  const specs = models.map(resolveModel);
  return {
    models,
    useValidators: true,
    supportedTypes: new Set<EntityType>([
      ...specs.flatMap((spec) => Object.values(spec.labelToType)),
      ...ENTITY_CLASSES.filter((c) => c.validators).flatMap((c) => c.entityTypes),
    ]),
    downloadBytes: models.reduce((n, key) => n + (alreadyLoaded.includes(key) ? 0 : resolveModel(key).downloadBytes), 0),
    packageBytes: specs.reduce((n, spec) => n + spec.downloadBytes, 0),
  };
}
