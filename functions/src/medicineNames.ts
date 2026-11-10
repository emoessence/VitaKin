// functions/src/medicineNames.ts
// Keys: lowercase INN, older British names, or local brands.
// Values: the name openFDA uses.
export const US_NAME: Record<string, string> = {
  // INN / British names that differ from US names
  paracetamol: "acetaminophen",
  salbutamol: "albuterol",
  adrenaline: "epinephrine",
  noradrenaline: "norepinephrine",
  glibenclamide: "glyburide",
  rifampicin: "rifampin",
  frusemide: "furosemide",
  lignocaine: "lidocaine",
  pethidine: "meperidine",
  "glyceryl trinitrate": "nitroglycerin",
  gtn: "nitroglycerin",
  benzhexol: "trihexyphenidyl",
  cefalexin: "cephalexin",
  aciclovir: "acyclovir",
  amoxycillin: "amoxicillin",
  phenobarbitone: "phenobarbital",
  ciclosporin: "cyclosporine",
  thyroxine: "levothyroxine",
  "sodium valproate": "valproic acid",
  "co-amoxiclav": "amoxicillin and clavulanate potassium",
  cotrimoxazole: "sulfamethoxazole and trimethoprim",

  // Common brands in Malaysia
  panadol: "acetaminophen",
  ventolin: "albuterol",
  glucophage: "metformin",
  norvasc: "amlodipine",
  lipitor: "atorvastatin",
  zocor: "simvastatin",
  concor: "bisoprolol",
  losec: "omeprazole",
  nexium: "esomeprazole",
  plavix: "clopidogrel",
  lasix: "furosemide",
  zyrtec: "cetirizine",
  clarityn: "loratadine",
  brufen: "ibuprofen",
  voltaren: "diclofenac",
  augmentin: "amoxicillin and clavulanate potassium",
  betaloc: "metoprolol",
  tenormin: "atenolol",
  amaryl: "glimepiride",
  januvia: "sitagliptin",
};

/** Names to try on openFDA, best match first. Drops strengths like "500mg". */
export function lookupNames(raw: string): string[] {
  // Drop a trailing strength such as "500mg" or "10 ml", but keep digits that belong to the name ("vitamin b12").
  const clean = raw
    .toLowerCase()
    .replace(/\s*\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|g|ml|iu|%|units?)\b.*$/, "")
    .trim();
  const mapped = US_NAME[clean];
  return mapped ? [mapped, clean] : [clean];
}