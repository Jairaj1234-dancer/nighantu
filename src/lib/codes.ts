/**
 * Official codes in structured data: one schema.org PropertyValue per code, the same shape
 * Monograph.astro uses for Wikidata, GBIF and NCBI identifiers.
 */
export const CODE_PROPERTY: Record<string, string> = {
  'NAMASTE': 'NAMASTE',
  'WHO-IST': 'WHO IST Ayurveda 2022',
  'ICD-11-TM2': 'ICD-11',
  'API': 'Ayurvedic Pharmacopoeia of India',
  'AFI': 'Ayurvedic Formulary of India',
};

export const codeIdentifier = (system: string, code: string) => ({
  '@type': 'PropertyValue',
  propertyID: CODE_PROPERTY[system] ?? system,
  value: code,
});
