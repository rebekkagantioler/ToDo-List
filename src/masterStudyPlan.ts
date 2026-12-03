// University of Innsbruck, Lehramt Sekundarstufe, Curriculum 2026W.
// https://www.uibk.ac.at/de/lehrerinnenbildung/studium/ba-ma-lehramt/
const mathematics = 'Mathematik';
const computing = 'Digitale Grundbildung und Informatik';
const education = 'Bildungswissenschaftliche Grundlagen';
const general = 'Fachübergreifende Anforderungen';

function requirement(
 id: string, subject: typeof mathematics | typeof computing | typeof education | typeof general,
 module: string, name: string, ects: number, note?: string,
) {
 return {id, subject, module, name, ects, note};
}

const didactics = 'Mathematikdidaktische Spezialisierung';
const applied = 'Angewandte Mathematik für Lehramt';
const practical = 'Masterpraktikum';
const computingDidactics = 'Fachdidaktik der Digitalen Grundbildung und Informatik';
const databases = 'Datenbank- und Anwendersysteme';
const research = 'Bildungsforschung und Masterpraktikum';
const professional = 'Vertiefende Professionalisierung im Kontext aktueller bildungswissenschaftlicher Fragestellungen';

export const masterRequirements = [
 requirement('ma-analysis-vo', mathematics, 'Höhere Analysis für Lehramt', 'VO Höhere Analysis für Lehramt', 3),
 requirement('ma-analysis-ue', mathematics, 'Höhere Analysis für Lehramt', 'UE Höhere Analysis für Lehramt', 3),
 requirement('ma-stochastik-vu', mathematics, 'Höhere Stochastik für Lehramt', 'VU Höhere Stochastik für Lehramt', 3),
 requirement('ma-stochastik-ue', mathematics, 'Höhere Stochastik für Lehramt', 'UE Höhere Stochastik für Lehramt', 3),
 requirement('ma-geometrie-vo', mathematics, 'Höhere Geometrie für Lehramt', 'VO Höhere Geometrie für Lehramt', 3),
 requirement('ma-geometrie-ue', mathematics, 'Höhere Geometrie für Lehramt', 'UE Höhere Geometrie für Lehramt', 3),
 requirement('ma-diagnose', mathematics, didactics, 'SE Diagnose und Förderung – Fokus Sprachbildung im Mathematikunterricht', 2.5),
 requirement('ma-didaktik-wahl', mathematics, didactics, 'Wahlveranstaltung Mathematikdidaktik', 2.5,
  'SE Ausgewählte Themen der Mathematikdidaktik oder SE Mathematikdidaktik interdisziplinär.'),
 requirement('ma-praktikum', mathematics, practical, 'PR Fachdidaktische Begleitlehrveranstaltung zum Masterpraktikum', 2),
 requirement('ma-angewandt-vo', mathematics, applied, 'VO Angewandte Mathematik für Lehramt', 4),
 requirement('ma-angewandt-ue', mathematics, applied, 'UE Angewandte Mathematik für Lehramt', 3),
 requirement('di-fachsprache', computing, computingDidactics, 'UE Fachsprache, Unterrichtssprache und DaZ', 1.5),
 requirement('di-fachdidaktik', computing, computingDidactics, 'SE Fachdidaktik Deutsch', 3.5),
 requirement('di-datenbanken', computing, databases, 'VU Datenbanksysteme', 5),
 requirement('di-schulentwicklung', computing, databases, 'VU Datengestützte Unterrichts- und Schulentwicklung', 2.5),
 requirement('di-anwendersysteme', computing, databases, 'UE Anwendersysteme in der Schule', 2.5),
 requirement('di-praktikum', computing, practical, 'PR Fachdidaktische Begleitlehrveranstaltung zum Masterpraktikum', 2),
 requirement('di-wahlmodule', computing, 'Wahlmodule', 'Wahlmodule Digitale Grundbildung und Informatik', 15,
  'Informatik: Wahlmodul 1 und eines der Wahlmodule 2 oder 3. Medienbildung und Gestaltungskompetenz: Wahlmodul 4.'),
 requirement('bw-bildungsforschung', education, research, 'VU Bildungsforschung', 4),
 requirement('bw-masterpraktikum', education, research, 'PR Unterrichtsentwicklung und Masterpraktikum', 4),
 requirement('bw-vertiefung', education, research, 'VO Vertiefung zu Themen der Bildungswissenschaftlichen Grundlagen', 2),
 requirement('bw-bildungslabor', education, professional, 'SE Bildungslaboratorium: Reflexion und Entwicklung im pädagogischen Kontext', 3),
 requirement('bw-wahl', education, professional, 'Wahl-VU zur vertiefenden Professionalisierung', 3),
 requirement('interdisziplinaer', general, 'Interdisziplinäre Kompetenzen', 'Interdisziplinäre Kompetenzen', 10),
 requirement('mastervorbereitung', general, 'Masterarbeit', 'Vorbereitung der Masterarbeit', 5),
 requirement('masterarbeit', general, 'Masterarbeit', 'Masterarbeit', 22.5),
 requirement('defensio', general, 'Masterarbeit', 'Defensio', 2.5),
];

// Anerkennungsverordnung 200/2025, Bachelor (alt) → Master 2026W.
export const masterRecognitionRules: Readonly<Record<string, readonly string[]>> = {
 'bw-bildungsforschung': [
  'VO Bildungsforschung und Entwicklung von Schule und Unterricht',
  'PS Bildungsforschung und Entwicklung von Schule und Unterricht',
 ],
 'ma-analysis-vo': ['VU Analysis und Stochastik im Schulunterricht'],
 'ma-analysis-ue': ['PS Analysis 2 für Lehramtsstudierende'],
 'ma-stochastik-vu': ['VU Analysis und Stochastik im Schulunterricht'],
 'ma-stochastik-ue': ['PS Stochastik'],
 'ma-geometrie-vo': ['VU Algebra und Geometrie im Schulunterricht'],
 'ma-geometrie-ue': ['PS Geometrie'],
 'di-datenbanken': ['VU Datenbanksysteme'],
};
