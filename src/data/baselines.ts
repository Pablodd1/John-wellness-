import type { BaselineDiagnostics } from '../types';

export const PRESET_EXECUTIVE: BaselineDiagnostics = {
  dexa: {
    bodyFatPercent: 14.2,
    leanMassKg: 72.5,
    visceralFatGrams: 340,
    boneDensityZScore: 1.4
  },
  bloodwork: {
    apoB: 78,
    hsCRP: 0.45,
    fastingGlucose: 88,
    hba1c: 5.1,
    fastingInsulin: 4.2,
    vitaminD: 62,
    testosteroneFree: 21.5,
    cortisolAM: 14.8,
    altAst: '21 / 23 U/L',
    tsh: 1.85
  },
  diagnostics: {
    ekgFindings: 'Normal Sinus Rhythm, 52 bpm, Normal Axis, No Arrhythmias',
    vo2Max: 51.5,
    rmrKcal: 1840
  },
  anthropometrics: {
    weightKg: 81.5,
    heightCm: 182,
    rhrBpm: 52,
    hrvMs: 68,
    sleepEfficiencyPercent: 88
  },
  medicalHistory: {
    chronicConditions: ['Mild Seasonal Allergies', 'Prior Left Meniscus Arthroscopy (2021)'],
    medicationsPeptides: ['None reported'],
    familyHistory: ['Maternal Type 2 Diabetes (Age 68)', 'Paternal Hypertension'],
    allergies: ['Penicillin', 'Lactose (Mild Sensitivity)']
  },
  sportsProfile: {
    primaryDiscipline: 'Executive Fitness & Zone 2 Cycling',
    weeklyHours: 7.5,
    zone2WeeklyHours: 4.0,
    activeInjuries: ['Left Knee Patellar Tendinopathy (Mild)']
  },
  psychologicalProfile: {
    perceivedStressScore: 7,
    burnoutIndex: 'Moderate',
    cognitiveFatigueScore: 6,
    sleepOnsetRumination: true
  }
};

export const PRESET_ATHLETE: BaselineDiagnostics = {
  dexa: {
    bodyFatPercent: 9.8,
    leanMassKg: 65.0,
    visceralFatGrams: 180,
    boneDensityZScore: 2.1
  },
  bloodwork: {
    apoB: 65,
    hsCRP: 0.25,
    fastingGlucose: 82,
    hba1c: 4.9,
    fastingInsulin: 3.1,
    vitaminD: 75,
    testosteroneFree: 28.4,
    cortisolAM: 16.2,
    altAst: '25 / 27 U/L',
    tsh: 1.45
  },
  diagnostics: {
    ekgFindings: 'Sinus Bradycardia (Athlete Heart), 44 bpm, Normal EKG',
    vo2Max: 64.2,
    rmrKcal: 2100
  },
  anthropometrics: {
    weightKg: 76.0,
    heightCm: 180,
    rhrBpm: 52,
    hrvMs: 55,
    sleepEfficiencyPercent: 92
  },
  medicalHistory: {
    chronicConditions: ['None'],
    medicationsPeptides: ['None reported'],
    familyHistory: ['No Early Cardiovascular Disease'],
    allergies: ['None']
  },
  sportsProfile: {
    primaryDiscipline: 'Triathlon & Endurance Racing',
    weeklyHours: 14.0,
    zone2WeeklyHours: 9.0,
    activeInjuries: ['Left knee soreness']
  },
  psychologicalProfile: {
    perceivedStressScore: 3,
    burnoutIndex: 'Low',
    cognitiveFatigueScore: 3,
    sleepOnsetRumination: false
  }
};
