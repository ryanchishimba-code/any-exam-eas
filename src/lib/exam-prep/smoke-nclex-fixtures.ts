import type { BankItem } from "@/lib/question-bank";

/**
 * Serve-ready NCLEX items for the signed-in smoke database only.
 * The static catalog has one item that passes the serve gate, which is not
 * enough for a 25-question mixed session. These are not written to production.
 */
export function smokeNclexFixtureItems(count = 25): BankItem[] {
  return Array.from({ length: count }, (_, index) => smokeNclexFixture(index + 1));
}

function smokeNclexFixture(n: number): BankItem {
  const age = 42 + n;
  const hr = 96 + (n % 12);
  const pain = 6 + (n % 3);
  const diastolic = 74 + (n % 6);
  const vignette = `A ${age}-year-old man is on the medical-surgical unit 8 hours after an open appendectomy for perforated appendicitis, smoke case ${n}. He reports incisional pain rated ${pain}/10, nausea, and reluctance to take a deep breath. BP 132/${diastolic} mm Hg, HR ${hr}, RR 20, SpO2 95% on room air, temperature 37.4 C. The dressing is dry and intact. Bowel sounds are hypoactive. Urine output is 45 mL/hr.`;
  const correct =
    "Give the prescribed IV morphine and reassess pain, sedation, and respiratory rate in 30 minutes";
  const walkFirst =
    "Ambulate the client in the hall before any analgesia so he does not become deconditioned";
  const heatOnly = "Apply a heating pad to the incision and hold the opioid until the evening assessment";
  const documentOnly = "Record the pain score only and offer a magazine as the sole comfort measure";
  const explanation = `The client has acute postoperative incisional pain with stable blood pressure and a heart rate of ${hr}. Pain causes splinting, which reduces ventilation after abdominal surgery. Pathophysiology: nociception from the incision increases sympathetic drive and limits tidal volume, so gas exchange suffers until pain is treated. Prioritize the ordered opioid, then evaluate sedation and respiratory rate. Why other options are incorrect. Incorrect — ambulation before analgesia increases pain and atelectasis. Incorrect — a heating pad does not treat this pain and delays the ordered opioid. Incorrect — documentation without analgesia leaves the pain untreated.`;
  return {
    id: `smoke-nclex-${n}`,
    subjectId: "pharmacology-nursing",
    itemType: "mcq",
    source: "seed",
    vignette,
    question: `Which action should the nurse take first for smoke case ${n}?`,
    options: [correct, walkFirst, heatOnly, documentOnly],
    correctAnswer: correct,
    explanation,
    tags: ["smoke-fixture"],
    distractorRationale: {
      [walkFirst]: "Walking before analgesia increases splinting and atelectasis.",
      [heatOnly]: "Heat does not replace the ordered opioid for this pain score.",
      [documentOnly]: "A record without treatment leaves acute pain unresolved.",
    },
  };
}
