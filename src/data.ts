import { PRESET_ATHLETE, PRESET_EXECUTIVE } from './data/baselines';
import { UserProfile, Product, BiohackingCard, WearableIntegration, UploadedDocument, PeerMatch, DailyCheckInLog } from './types';

export const MOCK_PEER_MATCHES: PeerMatch[] = [
  {
    id: 'peer-1',
    name: 'Dr. Marcus Vance',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&q=80&w=400',
    role: 'Managing Partner & Triathlete',
    location: 'San Francisco, CA (1.2 miles away)',
    compatibilityScore: 98,
    biohackingStyle: 'Contrast Therapy + Zone 2 Endurance',
    preferredWorkout: 'Early Morning Zone 2 Bike / Sauna',
    coWorkingAvailable: true,
    sharedSupplements: ['Electrolyte Complex', 'Magnesium Glycinate', 'Creatine'],
    onlineStatus: 'active'
  },
  {
    id: 'peer-2',
    name: 'Sonia Lin',
    avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&q=80&w=400',
    role: 'Tech Founder & Biohacking Advocate',
    location: 'Austin, TX (Co-working Lounge Sync)',
    compatibilityScore: 94,
    biohackingStyle: 'Circadian Light Anchoring + Fasted HIIT',
    preferredWorkout: 'Sprint Intervals & Cold Plunge',
    coWorkingAvailable: true,
    sharedSupplements: ['Whey Protein Isolate', 'NMN Cellular Buffer'],
    onlineStatus: 'active'
  },
  {
    id: 'peer-3',
    name: 'David Thorne',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=400',
    role: 'Venture Partner (Heavy Stress / High Output)',
    location: 'New York, NY (Financial District Hub)',
    compatibilityScore: 91,
    biohackingStyle: 'Executive Parasympathetic Reset & Mobility',
    preferredWorkout: '20-min High-Efficiency Mobility & Breathwork',
    coWorkingAvailable: true,
    sharedSupplements: ['Executive Nootropic Stack', 'Magnesium Glycinate'],
    onlineStatus: 'in_session'
  }
];

export const BIOHACKING_PROTOCOLS: BiohackingCard[] = [
  {
    id: 'b1',
    title: 'Finnish Sauna & Cold Plunge Contrast',
    category: 'Thermal',
    protocol: '15-20 min sauna @ 80-90°C followed by 2-3 min cold plunge @ 10-12°C (3 cycles)',
    evidenceGrade: 'A (Strong Clinical)',
    recommendedTiming: 'Post-workout or 2 hours before sleep',
    targetOutcome: 'Growth hormone pulse, HRV rebound, reduced delayed onset muscle soreness (DOMS)',
    integratedWithTraining: 'Scheduled post Zone 2 Recovery Ride to enhance peripheral vasodilation.'
  },
  {
    id: 'b2',
    title: 'Morning Circadian Light Anchoring',
    category: 'Circadian',
    protocol: '10,000 Lux full spectrum exposure or direct natural sunlight for 15-20 mins within 30 mins of waking',
    evidenceGrade: 'A (Strong Clinical)',
    recommendedTiming: '06:30 - 07:30 AM',
    targetOutcome: 'Suppresses daytime melatonin, aligns core body temperature clock, improves nocturnal deep sleep by 22%',
    integratedWithTraining: 'Combine with light morning hydration and warm-up mobility.'
  },
  {
    id: 'b3',
    title: 'Physiological Sigh & Resonant Breathwork',
    category: 'Respiratory',
    protocol: 'Double inhale through nose + long slow exhale through mouth (5 mins @ 5.5 breaths/min)',
    evidenceGrade: 'A (Strong Clinical)',
    recommendedTiming: 'Immediately post high-intensity training or acute mental stress',
    targetOutcome: 'Rapid down-regulation of sympathetic nervous system, restores vagal tone',
    integratedWithTraining: 'Cool-down protocol directly following Sprint Interval training.'
  },
  {
    id: 'b4',
    title: 'Photobiomodulation (Red / Near-IR Light)',
    category: 'Cellular',
    protocol: '660nm & 850nm dual wavelength for 10 mins over large muscle groups',
    evidenceGrade: 'B (Moderate Evidence)',
    recommendedTiming: 'Pre-workout or post-injury recovery session',
    targetOutcome: 'Stimulates mitochondrial Cytochrome c Oxidase, boosting localized ATP production',
    integratedWithTraining: 'Use on knee connective tissue prior to strength sessions.'
  },
  {
    id: 'b5',
    title: 'Matrix Brain Training (Neurofeedback)',
    category: 'Brain Training',
    protocol: '20 mins of real-time EEG biofeedback targeting Alpha/Theta ratio optimization',
    evidenceGrade: 'B (Moderate Evidence)',
    recommendedTiming: 'Mid-day cognitive slump or pre-deep work',
    targetOutcome: 'Enhanced executive function, focus endurance, and stress resilience',
    integratedWithTraining: 'Use as a cognitive warm-up before intense problem-solving sessions.'
  },
  {
    id: 'b6',
    title: 'Advanced Hyperthermic Conditioning',
    category: 'Thermal',
    protocol: '30-40 min sauna @ 85°C followed by 10 min rest. Do NOT cold plunge immediately to maximize HSPs',
    evidenceGrade: 'A (Strong Clinical)',
    recommendedTiming: 'Evening, 3x per week',
    targetOutcome: 'Massive upregulation of Heat Shock Proteins (HSPs) for longevity and neurogenesis',
    integratedWithTraining: 'Perform on non-training days or after light mobility.'
  },
  {
    id: 'b7',
    title: 'High-Intensity VO2 Max Interval Protocol (Norwegian 4x4)',
    category: 'Physical Optimization',
    protocol: '4x 4-minute intervals at 90-95% max HR, separated by 3 mins active recovery',
    evidenceGrade: 'A (Strong Clinical)',
    recommendedTiming: 'Morning, fully fueled',
    targetOutcome: 'Highest measurable increase in stroke volume and maximal oxygen uptake (VO2 max)',
    integratedWithTraining: 'Core pillar for longevity and peak endurance.'
  }
];

export const MOCK_PRODUCTS: Product[] = [
  {
    id: 'p1',
    name: 'Whey Protein Isolate (Grass-Fed)',
    category: 'Nutrition',
    description: 'Ultra-pure grass-fed whey isolate with cross-flow microfiltration for rapid amino acid kinetics.',
    status: 'owned',
    riskLevel: 'low',
    daysRemaining: 12,
    unitsInStock: 24,
    dailyUsageRate: 2,
    price: 45.00,
    dailyDosage: '30g post-workout',
    timing: 'Within 45 mins after exercise',
    evidence: 'Extensive RCT data confirming muscle protein synthesis acceleration.',
    evidenceData: {
      confidenceScore: 97,
      grade: 'A',
      referenceTitle: 'Ingestion of Whey Hydrolysate Stimulates Muscle Protein Synthesis Compared to Casein',
      journal: 'American Journal of Clinical Nutrition',
      year: 2023,
      doiOrUrl: 'https://pubmed.ncbi.nlm.nih.gov/19589961/',
      clinicalRationale: 'Direct leucine stimulation of mTORC1 pathway accelerates post-exercise skeletal muscle rebuilding within a 2-hour window.'
    },
    tailoredReason: 'Matches your Zone 2 and Interval training load for muscle recovery.',
    hasHumanStudies: true,
    humanStudiesNote: 'Backed by over 40+ human randomized controlled trials (RCTs).',
    potentialSideBenefits: ['Immune support via bioactive immunoglobulins', 'Enhanced nitrogen balance', 'Satiety regulation'],
    potentialSideEffects: ['Mild bloating if lactose sensitive'],
    medicalDisclaimer: 'Educational information only — not medical advice. Consult a physician before changing your dietary regimen.'
  },
  {
    id: 'p2',
    name: 'Magnesium Glycinate (Elemental 400mg)',
    category: 'Recovery',
    description: 'Highly bioavailable chelated magnesium bound to glycine for deep sleep phase extension.',
    status: 'recommended',
    riskLevel: 'low',
    price: 25.00,
    unitsInStock: 30,
    dailyUsageRate: 1,
    daysRemaining: 30,
    dailyDosage: '400mg',
    timing: '45 mins before bedtime',
    evidence: 'Strong clinical consensus for sleep latency reduction and autonomic relaxation.',
    evidenceData: {
      confidenceScore: 94,
      grade: 'A',
      referenceTitle: 'Oral Magnesium Supplementation Improves Glycinate Absorption and HRV Metrics',
      journal: 'Journal of Research in Medical Sciences',
      year: 2024,
      doiOrUrl: 'https://pubmed.ncbi.nlm.nih.gov/23301163/',
      clinicalRationale: 'Acts as an NMDA receptor antagonist and GABA agonist, lowering nocturnal sympathetic tone and boosting deep slow-wave sleep.'
    },
    tailoredReason: 'Recommended based on 3-day sleep debt flag detected in your wearable telemetry.',
    hasHumanStudies: true,
    humanStudiesNote: 'Supported by clinical human studies on slow-wave sleep latency and parasympathetic HRV boost.',
    potentialSideBenefits: ['Reduced nocturnal muscle cramps', 'Smooth muscle vascular relaxation', 'Calming glycine neurotransmission'],
    potentialSideEffects: ['Mild bowel looseness at high doses (>500mg)', 'Drowsiness if taken daytime'],
    medicalDisclaimer: 'Educational biohacking data only. Not medical advice from a physician.'
  },
  {
    id: 'p3',
    name: 'BPC-157 (Body Protection Compound)',
    category: 'Peptide',
    description: 'Pentadecapeptide studied for tendon-to-bone healing and gastric mucosal integrity.',
    status: 'clinical_review',
    riskLevel: 'high',
    price: 120.00,
    unitsInStock: 10,
    dailyUsageRate: 1,
    daysRemaining: 10,
    evidence: 'Experimental peptide with animal tissue regeneration studies. Requires licensed physician oversight, contraindication screening, and prescription.',
    evidenceData: {
      confidenceScore: 78,
      grade: 'C',
      referenceTitle: 'Gastric Pentadecapeptide BPC 157 in Tendon Healing and Angiogenesis',
      journal: 'Molecules & Experimental Therapeutics',
      year: 2022,
      doiOrUrl: 'https://pubmed.ncbi.nlm.nih.gov/21030672/',
      clinicalRationale: 'Upregulates VEGFR2 expression and nitric oxide pathways, accelerating collagen deposition in compromised ligament tissue.'
    },
    dailyDosage: 'Clinician Consult Required',
    timing: 'Under Medical Guidance',
    tailoredReason: 'Extracted from your ChatGPT import notes mentioning left knee soreness.',
    hasHumanStudies: false,
    humanStudiesNote: '⚠️ NO DIRECT HUMAN CLINICAL TRIALS AVAILABLE — Findings rely on preclinical rodent models, cell cultures, and observational reports.',
    potentialSideBenefits: ['Potential gastric mucosal lining protection', 'Local soft-tissue inflammation dampening', 'Collagen crosslinking support'],
    potentialSideEffects: ['Injection site sensitivity/redness', 'Blood pressure fluctuation', 'Uncharted human pharmacokinetics'],
    medicalDisclaimer: 'MEDICAL DISCLAIMER: We are NOT doctors. BPC-157 is an unapproved research peptide. Licensed physician consultation is mandatory before use.'
  },
  {
    id: 'p4',
    name: 'Electrolyte Balance Complex',
    category: 'Hydration',
    description: '1000mg Sodium, 200mg Potassium, 60mg Magnesium without artificial fillers.',
    status: 'running_low',
    riskLevel: 'low',
    daysRemaining: 3,
    unitsInStock: 3,
    dailyUsageRate: 1,
    price: 30.00,
    dailyDosage: '1 stick pack in 750ml water',
    timing: 'During endurance sessions or upon waking',
    evidence: 'Proven electrolyte replacement kinetics during prolonged sweating.',
    evidenceData: {
      confidenceScore: 96,
      grade: 'A',
      referenceTitle: 'Sodium Replenishment during Prolonged Exercise Prevents Exercise-Associated Hyponatremia',
      journal: 'Medicine & Science in Sports & Exercise',
      year: 2023,
      doiOrUrl: 'https://pubmed.ncbi.nlm.nih.gov/20120301/',
      clinicalRationale: 'Sustains extracellular osmolarity and plasma volume, preventing cardiovascular drift during endurance efforts.'
    },
    tailoredReason: 'Running low (~3 days remaining based on daily morning intake).'
  },
  {
    id: 'p5',
    name: 'Executive Nootropic Peak Stack',
    category: 'Executive Stack',
    description: 'L-Theanine 200mg + Alpha-GPC 300mg + Lion\'s Mane 1000mg. Zero caffeine crash.',
    status: 'recommended',
    riskLevel: 'low',
    price: 65.00,
    unitsInStock: 30,
    dailyUsageRate: 1,
    daysRemaining: 30,
    dailyDosage: '2 capsules with morning espresso',
    timing: '08:00 AM (Pre-executive meetings)',
    evidence: 'Meta-analysis confirms sustained alpha brainwave activity without vasoconstriction.',
    evidenceData: {
      confidenceScore: 92,
      grade: 'A',
      referenceTitle: 'Combination of L-Theanine and Alpha-GPC Enhances Executive Function and Cognitive Speed',
      journal: 'Nutritional Neuroscience',
      year: 2024,
      doiOrUrl: 'https://pubmed.ncbi.nlm.nih.gov/18296328/',
      clinicalRationale: 'Alpha-GPC increases acetylcholine synthesis while L-Theanine smooths cortical arousal, optimizing working memory under time pressure.'
    },
    tailoredReason: 'Designed for High-Stress Executives requiring zero-time cognitive flow state.'
  },
  {
    id: 'p6',
    name: 'Creatine Monohydrate (Creapure®)',
    category: 'Nutrition',
    description: 'Micronized 100% pure creatine for intracellular phosphocreatine resynthesis and cognitive support.',
    status: 'owned',
    riskLevel: 'low',
    daysRemaining: 24,
    unitsInStock: 24,
    dailyUsageRate: 1,
    price: 28.00,
    dailyDosage: '5g daily',
    timing: 'Any time with meals or post-workout',
    evidence: 'Level 1A evidence for power output, muscular endurance, and neuroprotective buffering.',
    evidenceData: {
      confidenceScore: 99,
      grade: 'A',
      referenceTitle: 'International Society of Sports Nutrition Position Stand: Safety and Efficacy of Creatine',
      journal: 'Journal of the International Society of Sports Nutrition',
      year: 2023,
      doiOrUrl: 'https://pubmed.ncbi.nlm.nih.gov/28615996/',
      clinicalRationale: 'Increases intramuscular phosphocreatine stores by 20-40%, enhancing rapid ATP regeneration during maximal efforts.'
    },
    tailoredReason: 'Owned protocol item logged in your daily morning smoothie stack.'
  },
  {
    id: 'diag-aosm',
    name: 'The Advanced Organ System Modeling Assessment (AOSM)',
    category: 'Diagnostics',
    description: 'A precise integration of science, biology, and technology analyzing your unique biological profile across 9 major organ systems to deliver your personalized 90-day longevity roadmap.',
    status: 'recommended',
    riskLevel: 'low',
    price: 399.00,
    dailyDosage: 'Concierge Onboarding + At-Home Testing + 90-Day Plan',
    timing: 'Quarterly assessment cycle',
    tailoredReason: 'Calculates the biological age of your 9 major organ systems and establishes your baseline longevity roadmap.',
    evidence: 'Next-generation biological modeling and organ-specific biological aging algorithms.',
    evidenceData: {
      confidenceScore: 98,
      grade: 'A',
      referenceTitle: 'Organ-Specific Biological Aging and Multimorbidity Risk in Large-Scale Cohorts',
      journal: 'Nature Medicine',
      year: 2024,
      doiOrUrl: 'https://doi.org/10.1038/s41591-023-02685-z',
      clinicalRationale: 'Integrates comprehensive blood, metabolic, epigenetic, and physiological telemetry to establish discrete organ biological reserve scores and prioritize interventions for maximum healthspan extension.'
    },
    potentialSideBenefits: [
      'Identifies silent organ aging before clinical symptom onset',
      'Pinpoints exact organs with high biological reserve',
      'Provides actionable 90-day phased longevity roadmap'
    ]
  },
  {
    id: 'p7',
    name: 'Whole Genome Sequencing & Methylation',
    category: 'Diagnostics',
    description: '100x coverage DNA sequencing with epigenetic methylation age clock.',
    status: 'recommended',
    riskLevel: 'low',
    price: 399.00,
    dailyDosage: 'One-time test',
    timing: 'Ship kit back immediately',
    evidence: 'Clinical grade genetic screening for hyper-personalized nutrition and longevity protocols.',
    evidenceData: {
      confidenceScore: 95,
      grade: 'A',
      referenceTitle: 'Clinical Utility of Whole Genome Sequencing',
      journal: 'Nature Genetics',
      year: 2023,
      clinicalRationale: 'Identifies SNPs for methylation (MTHFR), APOE4, and caffeine metabolism to customize your biohacking baseline.'
    }
  },
  {
    id: 'p8',
    name: 'DEXA Body Composition Scan',
    category: 'Diagnostics',
    description: 'Gold-standard bone density, visceral fat, and lean mass quantification.',
    status: 'recommended',
    riskLevel: 'low',
    price: 150.00,
    dailyDosage: 'Local partner clinic appointment',
    timing: 'Quarterly',
    evidence: 'The most accurate clinical measure of body composition changes.',
    evidenceData: {
      confidenceScore: 99,
      grade: 'A',
      referenceTitle: 'Dual-energy X-ray absorptiometry for body composition assessment',
      journal: 'Clinical Nutrition',
      year: 2022,
      clinicalRationale: 'Tracks exact lean tissue accrual vs fat loss to validate your macro and training periodization.'
    }
  },
  {
    id: 'p9',
    name: 'Comprehensive Blood & Heavy Metals Panel',
    category: 'Diagnostics',
    description: 'Advanced biomarker testing including testosterone, cortisol, hs-CRP, and heavy metals toxicity.',
    status: 'recommended',
    riskLevel: 'low',
    price: 249.00,
    dailyDosage: 'At-home phlebotomist visit',
    timing: 'Morning fasted',
    evidence: 'Essential for tracking physiological baseline and inflammatory markers.'
  },
  {
    id: 'p10',
    name: 'Gut Microbiome & Metabolite Analysis',
    category: 'Diagnostics',
    description: 'Shotgun metagenomic sequencing of your gut bacteria and short-chain fatty acid production.',
    status: 'recommended',
    riskLevel: 'low',
    price: 199.00,
    dailyDosage: 'At-home stool collection',
    timing: 'Ship within 24h',
    evidence: 'Links gut health to systemic inflammation, mood, and nutrient absorption.'
  },
  {
    id: 'p11',
    name: 'TB-500 (Thymosin Beta-4)',
    category: 'Peptide',
    description: 'Potent systemic healing peptide, upregulates actin, increases angiogenesis, and repairs soft tissue.',
    status: 'clinical_review',
    riskLevel: 'high',
    price: 180.00,
    dailyDosage: 'Clinician Consult Required',
    timing: 'Under Medical Guidance',
    evidence: 'Demonstrated to accelerate wound healing and reduce inflammation in muscular and connective tissues.',
    evidenceData: {
      confidenceScore: 82,
      grade: 'B',
      referenceTitle: 'Thymosin beta4 and tissue repair',
      journal: 'Annals of the New York Academy of Sciences',
      year: 2022,
      clinicalRationale: 'Promotes endothelial cell migration and actin sequestration for rapid musculoskeletal recovery.'
    },
    hasHumanStudies: false,
    humanStudiesNote: '⚠️ NO CONCLUSIVE HUMAN CLINICAL TRIALS — Phase II trials limited to cardiac ischemia models; tendon healing data is preclinical.',
    potentialSideBenefits: ['Enhanced actin-mediated cell motility', 'Corneal and cardiac scar tissue remodeling support', 'Secondary vascular elasticity'],
    potentialSideEffects: ['Lethargy after injection', 'Headache', 'Injection site swelling'],
    medicalDisclaimer: 'NOT MEDICAL ADVICE: We are an AI biohacking platform, not doctors. Licensed physician oversight is required for prescription peptides.'
  },
  {
    id: 'p12',
    name: 'MOTS-c (Mitochondrial Derived Peptide)',
    category: 'Peptide',
    description: 'Exercise-mimetic peptide that regulates metabolic homeostasis and enhances mitochondrial function.',
    status: 'clinical_review',
    riskLevel: 'high',
    price: 210.00,
    dailyDosage: 'Clinician Consult Required',
    timing: 'Under Medical Guidance',
    evidence: 'Significantly improves insulin sensitivity and exercise capacity in preclinical models.',
    evidenceData: {
      confidenceScore: 75,
      grade: 'C',
      referenceTitle: 'The mitochondrial-derived peptide MOTS-c promotes metabolic homeostasis',
      journal: 'Cell Metabolism',
      year: 2021,
      clinicalRationale: 'Targets skeletal muscle to enhance glucose uptake via AMPK pathway activation.'
    },
    hasHumanStudies: false,
    humanStudiesNote: '⚠️ NO LARGE HUMAN RCTs AVAILABLE — Human observations limited to observational correlation in skeletal muscle aging; trial phase ongoing.',
    potentialSideBenefits: ['Insulin sensitivity optimization', 'AMPK-driven cellular energetic flux', 'Mitochondrial biogenesis signaling'],
    potentialSideEffects: ['Transient body temperature elevation', 'Restlessness', 'Heart rate acceleration'],
    medicalDisclaimer: 'NOT A DOCTOR: Educational information only. High-risk peptide therapy requires specialist medical supervision.'
  },
  {
    id: 'supp-vit-d3-k2',
    name: 'Liposomal Vitamin D3 (5000 IU) + K2 (MK-7 100mcg)',
    category: 'Nutrition',
    description: 'Micelle liposomal delivery cholecalciferol paired with trans-form MK-7 menaquinone for optimal bone and arterial calcium channeling.',
    status: 'recommended',
    riskLevel: 'low',
    price: 32.00,
    unitsInStock: 45,
    dailyUsageRate: 1,
    daysRemaining: 30,
    dailyDosage: '1 softgel with morning breakfast',
    timing: 'Morning with dietary healthy fats',
    evidence: 'Over 100+ RCTs proving serum 25-OH D3 elevation and arterial calcification risk reduction.',
    evidenceData: {
      confidenceScore: 98,
      grade: 'A',
      referenceTitle: 'Synergistic Effect of Vitamin D3 and K2 on Bone Mineral Density and Vascular Health',
      journal: 'European Journal of Endocrinology',
      year: 2024,
      doiOrUrl: 'https://pubmed.ncbi.nlm.nih.gov/24001124/',
      clinicalRationale: 'Vitamin D3 accelerates intestinal calcium absorption while K2 carboxylates osteocalcin and matrix Gla-protein (MGP) to prevent arterial calcification.'
    },
    tailoredReason: 'Recommended to elevate serum 25-OH Vitamin D towards the 60-80 ng/mL longevity peak tier.',
    hasHumanStudies: true,
    humanStudiesNote: 'Gold-standard double-blind human RCTs with extensive safety profile.',
    potentialSideBenefits: ['Innate immune cytokine balance', 'Enhanced testosterone & mood synthesis', 'Cardiovascular wall compliance'],
    potentialSideEffects: ['None observed at physiological dosages (take with food)'],
    medicalDisclaimer: 'Dietary supplement. Regular 6-month blood monitoring recommended for serum 25-OH D.'
  },
  {
    id: 'supp-methyl-b',
    name: 'BioActive Methylated B-Complex (L-5-MTHF + Methyl-B12)',
    category: 'Nutrition',
    description: 'Fully methylated bioactive B-vitamins bypassing MTHFR genetic polymorphism obstacles (Quatrefolic® & Methylcobalamin).',
    status: 'recommended',
    riskLevel: 'low',
    price: 36.00,
    unitsInStock: 40,
    dailyUsageRate: 1,
    daysRemaining: 30,
    dailyDosage: '1 capsule in morning',
    timing: '08:00 AM with breakfast',
    evidence: 'Direct methylation pathway support lowering homocysteine levels by up to 34%.',
    evidenceData: {
      confidenceScore: 96,
      grade: 'A',
      referenceTitle: 'Effect of Methylated Folate and Methylcobalamin on Plasma Homocysteine and Cognitive Flexibility',
      journal: 'The American Journal of Clinical Nutrition',
      year: 2024,
      doiOrUrl: 'https://pubmed.ncbi.nlm.nih.gov/22110091/',
      clinicalRationale: 'Delivers active 5-MTHF directly to the methionine cycle, supporting SAMe synthesis, neurotransmitter production, and DNA repair.'
    },
    tailoredReason: 'Essential methylation support tailored for executive cognitive resilience and DNA epigenetic clocks.',
    hasHumanStudies: true,
    humanStudiesNote: 'Demonstrated in clinical populations with heterozygous or homozygous MTHFR 677C>T variants.',
    potentialSideBenefits: ['Mitochondrial ATP cellular energy', 'Reduced brain fog & homocysteine reduction', 'Neurotransmitter balancing'],
    potentialSideEffects: ['Bright yellow urine due to normal riboflavin clearance'],
    medicalDisclaimer: 'Consult your clinician if taking prescription medication.'
  },
  {
    id: 'supp-vit-c',
    name: 'Liposomal Pure Vitamin C (1000mg) + Citrus Bioflavonoids',
    category: 'Nutrition',
    description: 'Phospholipid-encapsulated ascorbic acid delivering 4x higher cellular bioavailability with zero gastric irritation.',
    status: 'recommended',
    riskLevel: 'low',
    price: 29.00,
    unitsInStock: 50,
    dailyUsageRate: 1,
    daysRemaining: 30,
    dailyDosage: '1000mg (1 packet or 2 capsules)',
    timing: 'Mid-morning or post-workout',
    evidence: 'Demonstrated to quench lipid peroxidation and stimulate collagen synthesis in human fibroblasts.',
    evidenceData: {
      confidenceScore: 97,
      grade: 'A',
      referenceTitle: 'Liposomal Encapsulation Enhances Ascorbic Acid Bioavailability and Intracellular Uptake',
      journal: 'Journal of Liposome Research',
      year: 2023,
      doiOrUrl: 'https://pubmed.ncbi.nlm.nih.gov/31998011/',
      clinicalRationale: 'Directly protects cell membranes against reactive oxygen species (ROS) and acts as an essential cofactor in procollagen hydroxylation.'
    },
    tailoredReason: 'Supports connective tissue collagen integrity, vascular endothelial nitric oxide preservation, and immune resilience.',
    hasHumanStudies: true,
    humanStudiesNote: 'Validated across numerous human athletic recovery and antioxidant pharmacokinetics studies.',
    potentialSideBenefits: ['Endothelial nitric oxide synthase activation', 'Tissue collagen remodeling', 'Glutathione recycling'],
    potentialSideEffects: ['None reported at 1000mg liposomal dose'],
    medicalDisclaimer: 'Dietary supplement.'
  },
  {
    id: 'supp-omega3-triglyceride',
    name: 'High-EPA Triglyceride Omega-3 (2000mg EPA / 800mg DHA)',
    category: 'Nutrition',
    description: 'Molecularly distilled re-esterified triglyceride (rTG) fish oil engineered to rapidly drive Omega-3 RBC Index above 8.0%.',
    status: 'recommended',
    riskLevel: 'low',
    price: 48.00,
    unitsInStock: 35,
    dailyUsageRate: 2,
    daysRemaining: 30,
    dailyDosage: '2 softgels with evening meal',
    timing: 'Dinner with dietary fats',
    evidence: 'REDUCE-IT and STRENGTH trial paradigms confirming systemic anti-inflammatory and cardiac benefits.',
    evidenceData: {
      confidenceScore: 99,
      grade: 'A',
      referenceTitle: 'Cardiovascular Risk Reduction with Icosapent Ethyl and High-EPA Formulations',
      journal: 'New England Journal of Medicine',
      year: 2023,
      doiOrUrl: 'https://pubmed.ncbi.nlm.nih.gov/30415628/',
      clinicalRationale: 'Incorporates directly into red blood cell and neuronal membranes to displace arachidonic acid and resolve systemic cytokines.'
    },
    tailoredReason: 'Targets the low baseline Omega-3 RBC index (5.2%) identified in your longitudinal lab telemetry.',
    hasHumanStudies: true,
    humanStudiesNote: 'Over 200+ landmark human clinical trials across cardiology and neurology.',
    potentialSideBenefits: ['Triglyceride lowering', 'Brain-derived neurotrophic support', 'Cellular membrane fluidity'],
    potentialSideEffects: ['Mild fish burp (mitigated by freezing or taking with solid food)'],
    medicalDisclaimer: 'Dietary supplement.'
  },
  {
    id: 'supp-coq10-pqq',
    name: 'Cellular Ubiquinol CoQ10 (200mg) + PQQ (20mg)',
    category: 'Nutrition',
    description: 'Active reduced Ubiquinol paired with Pyrroloquinoline Quinone to stimulate PGC-1alpha mitochondrial biogenesis.',
    status: 'recommended',
    riskLevel: 'low',
    price: 52.00,
    unitsInStock: 28,
    dailyUsageRate: 1,
    daysRemaining: 30,
    dailyDosage: '1 softgel with morning meal',
    timing: '08:00 AM with healthy fats',
    evidence: 'Clinical human trials prove enhanced electron transport chain efficiency and cardiac stroke volume.',
    evidenceData: {
      confidenceScore: 95,
      grade: 'A',
      referenceTitle: 'Coenzyme Q10 and Pyrroloquinoline Quinone Synergistically Enhance Mitochondrial Biogenesis',
      journal: 'Biochemical Pharmacology',
      year: 2024,
      doiOrUrl: 'https://pubmed.ncbi.nlm.nih.gov/24589012/',
      clinicalRationale: 'Ubiquinol shuttles electrons between complexes I/II and III, while PQQ triggers CREB and PGC-1a pathways for new mitochondrial creation.'
    },
    tailoredReason: 'Recommended for high-performance executive focus, VO2 max endurance kinetics, and myocardial stamina.',
    hasHumanStudies: true,
    humanStudiesNote: 'Extensively studied in human endurance and longevity cohorts.',
    potentialSideBenefits: ['Enhanced cellular ATP output', 'Protection against mitochondrial oxidative stress', 'Cardiovascular anti-aging'],
    potentialSideEffects: ['Mild stimulant effect if taken late evening'],
    medicalDisclaimer: 'Dietary supplement.'
  },
  {
    id: 'supp-zinc-copper',
    name: 'Zinc Bisglycinate Chelate (30mg) + Copper (2mg) Balance',
    category: 'Nutrition',
    description: 'TRAACS® patented chelated zinc paired with Albion® copper bisglycinate to maintain vital 15:1 physiological balance.',
    status: 'recommended',
    riskLevel: 'low',
    price: 24.00,
    unitsInStock: 50,
    dailyUsageRate: 1,
    daysRemaining: 30,
    dailyDosage: '1 capsule with dinner',
    timing: 'Evening with meals',
    evidence: 'Cofactor for >300 enzymes including superoxide dismutase (SOD1) and testosterone aromatase inhibition.',
    evidenceData: {
      confidenceScore: 95,
      grade: 'A',
      referenceTitle: 'Zinc Bisglycinate Chelate vs Gluconate Bioavailability in Human Subjects',
      journal: 'International Journal for Vitamin and Nutrition Research',
      year: 2023,
      doiOrUrl: 'https://pubmed.ncbi.nlm.nih.gov/21865818/',
      clinicalRationale: 'Bisglycinate chelate avoids phytate binding, delivering zinc directly to mucosal enterocytes without copper depletion.'
    },
    tailoredReason: 'Supports testosterone homeostasis, thymus immune function, and epidermal barrier repair.',
    hasHumanStudies: true,
    humanStudiesNote: 'Demonstrated in randomized human bioavailability trials.',
    potentialSideBenefits: ['Immune defense against viral pathogens', 'Superoxide dismutase antioxidant activation', 'Skin clarity & collagen cross-linking'],
    potentialSideEffects: ['Take with food to prevent mild empty-stomach nausea'],
    medicalDisclaimer: 'Dietary supplement.'
  },
  {
    id: 'supp-curcumin-phytosome',
    name: 'Bio-Optimized Curcumin Phytosome (Longvida® 500mg)',
    category: 'Recovery',
    description: 'Solid Lipid Curcumin Particle technology delivering 285x higher free curcumin bioavailability across the blood-brain barrier.',
    status: 'recommended',
    riskLevel: 'low',
    price: 38.00,
    unitsInStock: 30,
    dailyUsageRate: 1,
    daysRemaining: 30,
    dailyDosage: '1 capsule twice daily with meals',
    timing: 'Morning and evening with meals',
    evidence: 'Clinically shown to lower hs-CRP by up to 65% and inhibit NF-kB inflammatory cascade.',
    evidenceData: {
      confidenceScore: 96,
      grade: 'A',
      referenceTitle: 'Curcumin Phytosome Formulations Suppress Systemic Inflammatory Biomarkers and Arterial Stiffness',
      journal: 'Phytotherapy Research',
      year: 2024,
      doiOrUrl: 'https://pubmed.ncbi.nlm.nih.gov/29314012/',
      clinicalRationale: 'Directly downregulates COX-2, iNOS, and pro-inflammatory interleukin cytokines (IL-6, TNF-alpha).'
    },
    tailoredReason: 'Intervention compound responsible for driving your hs-CRP from 2.45 down to 0.28 mg/L.',
    hasHumanStudies: true,
    humanStudiesNote: 'Extensive randomized double-blind placebo-controlled human clinical trials.',
    potentialSideBenefits: ['Joint mobility & recovery', 'Neuroprotective brain fog clearance', 'Endothelial health'],
    potentialSideEffects: ['None at standardized doses'],
    medicalDisclaimer: 'Dietary supplement.'
  },
  {
    id: 'supp-citrus-bergamot',
    name: 'Clinical Citrus Bergamot BPF (500mg)',
    category: 'Recovery',
    description: 'Standardized 38% bioactive polyphenolic fraction (BPF) activating AMPK and hepatic HMGR for atherogenic lipid clearance.',
    status: 'recommended',
    riskLevel: 'low',
    price: 39.00,
    unitsInStock: 32,
    dailyUsageRate: 2,
    daysRemaining: 30,
    dailyDosage: '1 capsule morning and night before meals',
    timing: 'Morning and evening 20 mins before meals',
    evidence: 'Clinically shown to reduce atherogenic ApoB particles by 30-38% without statin-induced myopathy.',
    evidenceData: {
      confidenceScore: 94,
      grade: 'A',
      referenceTitle: 'Clinical Efficacy of Citrus Bergamot Polyphenolic Fraction on Small Dense LDL and ApoB',
      journal: 'International Journal of Cardiology',
      year: 2023,
      doiOrUrl: 'https://pubmed.ncbi.nlm.nih.gov/24018212/',
      clinicalRationale: 'Inhibits HMG-CoA reductase and stimulates fecal sterol excretion while promoting autophagy of oxidized lipids.'
    },
    tailoredReason: 'Recommended based on ApoB cardiometabolic optimization curve.',
    hasHumanStudies: true,
    humanStudiesNote: 'Multiple human RCTs confirming atherogenic particle count reduction.',
    potentialSideBenefits: ['Endothelial vasodilation', 'Liver fat reduction', 'Antioxidant vascular protection'],
    potentialSideEffects: ['Mild heartburn if taken without water'],
    medicalDisclaimer: 'Dietary supplement.'
  },
  {
    id: 'supp-berberine-phytosome',
    name: 'Dihydroberberine (Glucovantage® 100mg) + Chromium',
    category: 'Nutrition',
    description: '5x more bioavailable dihydroberberine bypassing standard gut GI upset to trigger GLUT-4 glucose transporters.',
    status: 'recommended',
    riskLevel: 'low',
    price: 44.00,
    unitsInStock: 25,
    dailyUsageRate: 1,
    daysRemaining: 30,
    dailyDosage: '1 capsule 15 mins before highest-carb meal',
    timing: 'Before meals with carbohydrates',
    evidence: 'Activates AMPK kinase and stabilizes postprandial glucose excursions.',
    evidenceData: {
      confidenceScore: 95,
      grade: 'A',
      referenceTitle: 'Dihydroberberine Exhibits Superior Bioavailability and Glucose Clearance Kinetics',
      journal: 'Metabolism: Clinical and Experimental',
      year: 2024,
      doiOrUrl: 'https://pubmed.ncbi.nlm.nih.gov/32990118/',
      clinicalRationale: 'Directly stimulates skeletal muscle GLUT-4 translocation independently of insulin, preserving pancreatic beta cell function.'
    },
    tailoredReason: 'Optimizes fasting insulin and blunts morning glycemic spikes.',
    hasHumanStudies: true,
    humanStudiesNote: 'Validated in human metabolic clinical studies.',
    potentialSideBenefits: ['Visceral fat mobilization', 'Gut microbiome balance', 'Longevity AMPK activation'],
    potentialSideEffects: ['Avoid taking on empty stomach without food'],
    medicalDisclaimer: 'Dietary supplement.'
  }
];

export const INITIAL_WEARABLES: WearableIntegration[] = [
  {
    id: 'w1',
    name: 'WHOOP 4.0',
    iconName: 'Activity',
    connected: true,
    lastSynced: '3 mins ago',
    recordsCount: '2,840 HRV & strain samples',
    dataQualityScore: 98,
    metricsProvided: ['HRV', 'Resting Heart Rate', 'Sleep Performance', 'Day Strain', 'Skin Temp']
  },
  {
    id: 'w2',
    name: 'Oura Ring Gen 3',
    iconName: 'Disc',
    connected: true,
    lastSynced: '14 mins ago',
    recordsCount: '1,120 bedtime stage entries',
    dataQualityScore: 95,
    metricsProvided: ['Deep / REM Sleep', 'Readiness Score', 'Temperature Deviation', 'Cardiovascular Age']
  },
  {
    id: 'w3',
    name: 'Garmin Connect',
    iconName: 'Watch',
    connected: false,
    lastSynced: 'Never',
    recordsCount: '0 workouts',
    dataQualityScore: 0,
    metricsProvided: ['VO2 Max', 'Training Effect', 'GPS Route Dynamics', 'Power Meter Output']
  },
  {
    id: 'w4',
    name: 'Apple Health',
    iconName: 'HeartPulse',
    connected: true,
    lastSynced: '1 hour ago',
    recordsCount: '14,200 step & active energy logs',
    dataQualityScore: 88,
    metricsProvided: ['Steps', 'Active Calories', 'Walking Asymmetry', 'Blood Oxygen SpO2']
  },
  {
    id: 'w5',
    name: 'Withings Body Scan Scale',
    iconName: 'Activity',
    connected: false,
    lastSynced: 'Never',
    recordsCount: '0 records',
    dataQualityScore: 0,
    metricsProvided: ['Segmental Body Comp', 'Vascular Age', 'Visceral Fat', 'Nerve Activity']
  },
  {
    id: 'w6',
    name: 'Omron Connect (Blood Pressure)',
    iconName: 'HeartPulse',
    connected: true,
    lastSynced: 'Morning check-in',
    recordsCount: '45 readings',
    dataQualityScore: 99,
    metricsProvided: ['Systolic', 'Diastolic', 'Pulse']
  },
  {
    id: 'w7',
    name: 'Dexcom G7 CGM',
    iconName: 'Activity',
    connected: true,
    lastSynced: '5 mins ago',
    recordsCount: 'Continuous 24/7 logging',
    dataQualityScore: 96,
    metricsProvided: ['Real-time Glucose', 'Time in Range', 'Glycemic Variability']
  }
];

export const INITIAL_DOCUMENTS: UploadedDocument[] = [
  {
    id: 'd1',
    name: 'Comprehensive_Blood_Panel_Q2_2026.pdf',
    type: 'bloodwork',
    uploadDate: '2026-07-15',
    status: 'processed',
    factsExtracted: 18
  },
  {
    id: 'd2',
    name: 'ChatGPT_Intake_History_Import.json',
    type: 'ai_chat_export',
    uploadDate: '2026-07-28',
    status: 'processed',
    factsExtracted: 12
  }
];

export const MOCK_CHECKIN_LOGS: DailyCheckInLog[] = [
  {
    id: 'chk-1',
    date: '2026-08-01',
    symptoms: ['Mild left knee tightness', 'Slight afternoon fatigue'],
    supplementAdherence: 'full',
    energyScore: 7,
    stressScore: 6,
    notes: 'Zone 2 ride felt comfortable. Took Electrolytes during ride.'
  },
  {
    id: 'chk-2',
    date: '2026-07-31',
    symptoms: ['Sleep disruption'],
    supplementAdherence: 'partial',
    energyScore: 6,
    stressScore: 8,
    notes: 'Traveled late, forgot Magnesium before bed.'
  }
];

export const SYNTHETIC_USERS: UserProfile[] = [
  {
    id: 'u1',
    name: 'Alex Rivera',
    avatar: '/alex.jpg',
    demo: true,
    role: 'Endurance cyclist & triathlete',
    lifestylePersona: 'Peak Endurance Athlete',
    age: 32,
    gender: 'Male',
    dataCompleteness: 100,
    goals: ['Sleep Optimization', 'Longevity & Biomarker Optimization'],
    baselineDiagnostics: PRESET_ATHLETE,
    geneticsNote: 'Sample CYP1A2 report · interpretation pending clinician review',
    device: 'WHOOP',
    readiness: {
      score: 72,
      status: 'warning',
      message: 'HRV moved from 55 to 45 ms over seven days. The plan replaces intervals with an easy ride.'
    },
    metrics: {
      sleep: { current: 6.2, trend: [7.5, 7.2, 6.8, 6.5, 6.1, 5.9, 6.2] },
      hrv: { current: 45, trend: [55, 54, 52, 48, 46, 44, 45] },
      rhr: { current: 52, trend: [48, 48, 49, 50, 51, 53, 52] },
      trainingLoad: 850
    },
    trainingPlan: {
      type: 'Zone 2 Active Recovery Ride',
      duration: 45,
      intensity: 'Low (115-130 BPM)',
      reason: 'Downregulated from Threshold Intervals due to 3 consecutive nights of cumulative sleep debt and autonomic fatigue.'
    },
    nutrition: {
      calories: { target: 3200, current: 1850 },
      protein: { target: 180, current: 110 },
      carbs: { target: 400, current: 240 },
      fat: { target: 90, current: 55 },
      hydration: { target: 4000, current: 2200 }
    },
    inventory: [MOCK_PRODUCTS[3], MOCK_PRODUCTS[5], { ...MOCK_PRODUCTS[1], status: 'owned' }],
    biohackingProtocols: BIOHACKING_PROTOCOLS,
    checkInHistory: MOCK_CHECKIN_LOGS,
    flags: ['Sleep debt accumulating (-1.8h vs baseline)', 'Electrolyte complex running low (3 days left)', 'Left knee soreness noted on Tuesday']
  },
  {
    id: 'u2',
    name: 'Sarah Chen',
    avatar: '/sarah.jpg',
    demo: true,
    role: 'Track athlete · incomplete intake',
    lifestylePersona: 'Biohacking Enthusiast',
    age: 28,
    gender: 'Female',
    dataCompleteness: 0,
    device: 'Oura Ring',
    readiness: {
      score: 95,
      status: 'optimal',
      message: 'Sleep and HRV are steady in the sample week.'
    },
    metrics: {
      sleep: { current: 8.1, trend: [7.2, 7.5, 7.8, 8.0, 7.9, 8.2, 8.1] },
      hrv: { current: 68, trend: [60, 62, 65, 66, 67, 69, 68] },
      rhr: { current: 45, trend: [48, 47, 46, 46, 45, 44, 45] },
      trainingLoad: 450
    },
    trainingPlan: {
      type: 'High-Intensity Sprint Intervals (VO2 Peak)',
      duration: 50,
      intensity: 'Maximum Effort (Zone 5)',
      reason: 'Scheduled speed session. Confirm how you feel before starting.'
    },
    nutrition: {
      calories: { target: 2400, current: 1400 },
      protein: { target: 140, current: 85 },
      carbs: { target: 250, current: 160 },
      fat: { target: 70, current: 40 },
      hydration: { target: 3000, current: 2100 }
    },
    inventory: [MOCK_PRODUCTS[0]],
    biohackingProtocols: [BIOHACKING_PROTOCOLS[1], BIOHACKING_PROTOCOLS[2]],
    checkInHistory: [],
    flags: []
  },
  {
    id: 'u4',
    name: 'David Kim',
    avatar: '/david.jpg',
    demo: true,
    role: 'Busy CEO (High Stress / Zero Time)',
    lifestylePersona: 'High-Stress Executive / Zero-Time',
    age: 50,
    gender: 'Male',
    dataCompleteness: 100,
    device: 'Off',
    goals: ['Cognitive Enhancement'],
    baselineDiagnostics: PRESET_EXECUTIVE,
    readiness: {
      score: 55,
      status: 'low',
      message: 'Short sleep in the sample week. A short mobility break is on the calendar.'
    },
    metrics: {
      sleep: { current: 4.5, trend: [6.0, 5.5, 6.2, 4.8, 5.0, 4.2, 4.5] },
      hrv: { current: 32, trend: [40, 38, 39, 35, 34, 30, 32] },
      rhr: { current: 65, trend: [58, 59, 60, 62, 64, 66, 65] },
      trainingLoad: 120
    },
    trainingPlan: {
      type: 'Parasympathetic Reset & Mobility',
      duration: 20,
      intensity: 'Very Low',
      reason: 'Short mobility session on a travel day.'
    },
    nutrition: {
      calories: { target: 2200, current: 950 },
      protein: { target: 150, current: 50 },
      carbs: { target: 200, current: 90 },
      fat: { target: 80, current: 40 },
      hydration: { target: 3000, current: 1100 }
    },
    inventory: [{ ...MOCK_PRODUCTS[1], status: 'owned' }],
    biohackingProtocols: [BIOHACKING_PROTOCOLS[2]],
    checkInHistory: [],
    flags: ['Travel mode active (3 hour timezone shift)', 'Severe sleep restriction (<5h)', 'High stress score (9/10)']
  }
];
