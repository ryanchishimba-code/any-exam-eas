import { AANP_FNP_AGE_GROUP_WEIGHTS, AANP_FNP_BLUEPRINT_SOURCE, AANP_FNP_DOMAIN_LABELS, AANP_FNP_DOMAIN_WEIGHTS } from "@/lib/exam-prep/aanp-fnp/types";
import { NAPLEX_CONTENT_OUTLINE, NAPLEX_OUTLINE_SOURCE } from "@/lib/exam-prep/naplex/content-outline";
import { NPTE_PT_BODY_SYSTEMS, NPTE_PT_OUTLINE_SOURCE } from "@/lib/exam-prep/npte-pt/content-outline";
import { PANCE_KNOWLEDGE_AREAS, PANCE_OUTLINE_SOURCE } from "@/lib/exam-prep/pance/content-outline";
import { BOARD_VALUE_POINTS } from "@/lib/marketing/board-landing/board-hero-marketing";
import type { BoardSlug } from "@/lib/marketing/board-landing/board-theme";

const PEDS = ["newborn", "infant", "toddler", "child", "adolescent"] as const;

function pct(weight: number): string {
  return `${Math.round(weight * 100)}%`;
}

function GlanceBars({
  rows,
}: {
  rows: { label: string; width: number; value: string }[];
}) {
  const max = Math.max(...rows.map((row) => row.width), 1);
  return (
    <ul className="bl-glance__bars">
      {rows.map((row) => (
        <li key={row.label}>
          <span>{row.label}</span>
          <span className="bl-glance__track" aria-hidden>
            <span className="bl-glance__fill" style={{ width: `${Math.max(8, (row.width / max) * 100)}%` }} />
          </span>
          <span className="bl-glance__value">{row.value}</span>
        </li>
      ))}
    </ul>
  );
}

function NaplexGlance() {
  return (
    <section className="bl-glance" aria-labelledby="glance-heading">
      <p className="bl-glance__kicker">Exam at a glance</p>
      <h2 id="glance-heading">225 questions. Six hours.</h2>
      <GlanceBars
        rows={NAPLEX_CONTENT_OUTLINE.map((area) => ({
          label: area.label.replace(" for Pharmacy Practice", "").replace("Person-Centered Assessment & ", ""),
          width: area.weight,
          value: area.weightLabel,
        }))}
      />
      <ol className="bl-glance__steps">
        <li>Set up the amount the order asks for.</li>
        <li>Convert it with the stock strength.</li>
        <li>Fill to the final volume.</li>
      </ol>
      <p className="bl-glance__note">
        Those three steps are how we explain the public calculation sample. They are not a separate calculator.
      </p>
      <p className="bl-glance__source">{NAPLEX_OUTLINE_SOURCE}. Full-length practice uses 225 items over 6 hours.</p>
    </section>
  );
}

function UsmleGlance() {
  const rows = [
    { when: "Before clerkships", step: "Step 1", what: "Mechanisms, in short sessions." },
    { when: "On rotations", step: "Step 2 CK", what: "Clinical reasoning between patients." },
    { when: "In residency", step: "Step 3", what: "Clinical management questions around a shift." },
  ];
  return (
    <section className="bl-glance" aria-labelledby="glance-heading">
      <p className="bl-glance__kicker">One plan, three Steps</p>
      <h2 id="glance-heading">What each bank is for</h2>
      <ol className="bl-glance__timeline">
        {rows.map((row) => (
          <li key={row.step}>
            <span>{row.when}</span>
            <strong>{row.step}</strong>
            <p>{row.what}</p>
          </li>
        ))}
      </ol>
      <p className="bl-glance__source">Step banks in AnyExamEasy. Step 3 items are questions, not an interactive CCS simulator.</p>
    </section>
  );
}

function PanceGlance() {
  const cite = PANCE_OUTLINE_SOURCE.replace(/^Source:\s*/, "").split(". The exam")[0];
  return (
    <section className="bl-glance" aria-labelledby="glance-heading">
      <p className="bl-glance__kicker">Five blocks of 60</p>
      <h2 id="glance-heading">About five hours</h2>
      <GlanceBars
        rows={PANCE_KNOWLEDGE_AREAS.map((area) => ({
          label: area.label,
          width: area.weight,
          value: area.weightLabel,
        }))}
      />
      <p className="bl-glance__source">{cite}. Allocations may vary slightly.</p>
    </section>
  );
}

function FnpGlance() {
  const peds = PEDS.reduce((sum, id) => sum + AANP_FNP_AGE_GROUP_WEIGHTS[id], 0);
  const adult = AANP_FNP_AGE_GROUP_WEIGHTS["young-adult"] + AANP_FNP_AGE_GROUP_WEIGHTS["middle-adult"];
  const older = AANP_FNP_AGE_GROUP_WEIGHTS["older-adult"];
  const domains = (Object.keys(AANP_FNP_DOMAIN_WEIGHTS) as (keyof typeof AANP_FNP_DOMAIN_WEIGHTS)[]).map(
    (id) => ({
      label: AANP_FNP_DOMAIN_LABELS[id],
      count: Math.round(AANP_FNP_DOMAIN_WEIGHTS[id] * 135),
    })
  );
  return (
    <section className="bl-glance" aria-labelledby="glance-heading">
      <p className="bl-glance__kicker">Between shifts</p>
      <h2 id="glance-heading">A short set, across the lifespan</h2>
      <GlanceBars
        rows={[
          { label: "Pediatrics", width: peds, value: pct(peds) },
          { label: "Adult", width: adult, value: pct(adult) },
          { label: "Older adult", width: older, value: pct(older) },
        ]}
      />
      <p className="bl-glance__note">
        {domains.map((domain) => `${domain.label} ${domain.count}`).join(" · ")} of 135 scored items.
      </p>
      <p className="bl-glance__source">{AANP_FNP_BLUEPRINT_SOURCE}. This page is the AANP FNP exam, not ANCC.</p>
    </section>
  );
}

function NpteGlance() {
  const featured = ["musculoskeletal", "neuromuscular-nervous", "cardiovascular-pulmonary", "integumentary"];
  const rows = NPTE_PT_BODY_SYSTEMS.filter((area) => featured.includes(area.id)).map((area) => ({
    label: area.label.replace(" System", "").replace(" & Nervous Systems", ""),
    width: area.scoredItemRange.max,
    value: area.weightLabel,
  }));
  const rest = NPTE_PT_BODY_SYSTEMS.filter((area) => !featured.includes(area.id))
    .map((area) => `${area.label} ${area.weightLabel}`)
    .join("; ");
  return (
    <section className="bl-glance" aria-labelledby="glance-heading">
      <p className="bl-glance__kicker">180 scored items</p>
      <h2 id="glance-heading">More than musculoskeletal</h2>
      <GlanceBars rows={rows} />
      <p className="bl-glance__note">Other published ranges on the same 180 scored items: {rest}.</p>
      <p className="bl-glance__source">{NPTE_PT_OUTLINE_SOURCE}. Ranges are not a single percent.</p>
    </section>
  );
}

export function BoardValuePoints({ board }: { board: BoardSlug }) {
  const points = BOARD_VALUE_POINTS[board];
  return (
    <ul className="bl-value-points">
      {points.map((point) => (
        <li key={point}>{point}</li>
      ))}
    </ul>
  );
}

export function BoardAtAGlance({ board }: { board: BoardSlug }) {
  switch (board) {
    case "naplex":
      return <NaplexGlance />;
    case "usmle":
      return <UsmleGlance />;
    case "pance":
      return <PanceGlance />;
    case "aanp-fnp":
      return <FnpGlance />;
    case "npte-pt":
      return <NpteGlance />;
    default:
      return null;
  }
}
