import type {EntityType} from '../core/types';
import type {Locale} from '../i18n/editor';
/** Gleiche Kategorien für Liste, Filter und Dokumentmarkierung. */
export type EntityCategory='person'|'organization'|'project'|'address'|'contact'|'finance'|'identifier'|'date'|'other';
const map:Partial<Record<EntityType,EntityCategory>>={
 DATE:'date',PERSON:'person',SIGNATURE:'person',ORGANIZATION:'organization',PROJECT:'project',ADDRESS:'address',
 EMAIL:'contact',PHONE:'contact',URL:'contact',IP:'contact',
 'BANK-ACCOUNT':'finance',AMOUNT:'finance','VAT-ID':'identifier','TAX-ID':'identifier',
 'CASE-ID':'identifier','DOCUMENT-ID':'identifier','VEHICLE-ID':'identifier','PROPERTY-ID':'identifier',
};
export const entityCategory=(type:string):EntityCategory=>map[type as EntityType]??'other';
export const categoryLabels:Record<EntityCategory,Record<Locale,string>>={
 person:{de:'Personen',it:'Persone',en:'People'},organization:{de:'Firmen',it:'Aziende',en:'Organisations'},
 address:{de:'Adressen',it:'Indirizzi',en:'Addresses'},contact:{de:'Kontakt',it:'Contatti',en:'Contact'},
 finance:{de:'Finanzen',it:'Finanze',en:'Finance'},identifier:{de:'Kennungen',it:'Identificativi',en:'Identifiers'},
 project:{de:'Projektname',it:'Nome del progetto',en:'Project name'},
 date:{de:'Datum',it:'Date',en:'Dates'},other:{de:'Weitere',it:'Altri dati',en:'Other details'},
};
