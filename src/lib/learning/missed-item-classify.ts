import { bankRowMatchesPracticeField } from "@/lib/edtech/exam-item-scope";
import {
  passesServeGate,
  type DueReviewCandidate,
} from "@/lib/learning/missed-item-schedule";

export type ClassifiedDueItem = {
  itemId: string;
  topicKey: string | null;
  nextDue: Date;
  active?: boolean;
  qaPassed?: boolean;
  fieldId?: string | null;
  stepLevel?: string | null;
  studentEligible?: boolean;
  publishedClinical?: boolean;
  clinicalTopic?: string | null;
};

/** Bank row or published clinical key, classified for the due set. */
export function classifyDueItem(facts: ClassifiedDueItem, practiceFieldId: string): DueReviewCandidate {
  const clinical = facts.itemId.startsWith("ngn:");
  if (clinical) {
    return {
      itemId: facts.itemId,
      topicKey: facts.topicKey ?? facts.clinicalTopic ?? null,
      nextDue: facts.nextDue,
      servable: facts.publishedClinical === true,
      clinical: true,
    };
  }
  const inField = bankRowMatchesPracticeField(
    { fieldId: facts.fieldId, stepLevel: facts.stepLevel },
    practiceFieldId
  );
  return {
    itemId: facts.itemId,
    topicKey: facts.topicKey,
    nextDue: facts.nextDue,
    servable:
      inField &&
      passesServeGate({
        active: facts.active === true,
        qaPassed: facts.qaPassed === true,
        studentEligible: facts.studentEligible === true,
      }),
    clinical: false,
  };
}
