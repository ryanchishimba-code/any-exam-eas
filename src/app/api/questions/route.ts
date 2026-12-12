import { NextResponse } from "next/server";
import { getFieldSubject } from "@/lib/field-subjects";
import { withDbRetry } from "@/lib/db";
import { nulQueryResponse, searchParamsContainNul } from "@/lib/http/reject-nul-query";
import {
  countActiveQuestions,
  countBlueprintAreaQuestions,
  sampleActiveItemsByFormat,
  sampleQuestionBankItems,
  sampleQuestionBankItemsForBlueprintArea,
  sampleQuestionBankItemsForField,
} from "@/lib/question-bank-db";
import {
  loadSeenNclexFamilies,
  seenNclexFamilyKeySet,
  type SeenNclexFamilies,
} from "@/lib/exam-prep/nclex/question-family-history";
import {
  fieldLoadsQuestionFamilyHistory,
  poolHasStoredQuestionFamily,
  selectPickerQuestionsByFamily,
} from "@/lib/exam-prep/nclex/question-family";
import {
  blueprintAreaLabel,
  isBlueprintAreaId,
} from "@/lib/inventory/blueprint-domain-pool";
import {
  parseDeliberatePracticeFormat,
  retainItemsForPracticeFormat,
} from "@/lib/study/practice-format";
import { MIN_QUESTIONS_PER_SUBJECT } from "@/lib/question-bank/min-per-subject";
import {
  getLastQuestionBankSync,
  getSubjectQuestionCount,
} from "@/lib/question-bank-sync-meta";
import {
  parseNclexTimedVariant,
  resolveTimedExamLimit,
} from "@/lib/exam/exam-lengths";
import { clampQuestionBankCount } from "@/lib/exam/modes";
import { resolveQuestionBankSessionCount } from "@/lib/study/question-bank-setup";
import { sealStudentFacingIds } from "@/lib/exam-prep/prepare-timed-exam-client-payload";
import { studyQuestionsToExamQuestions } from "@/lib/questions/prepare";
import type { ExamQuestion } from "@/lib/ai";
import { trackEvent } from "@/lib/analytics/events";
import { EVENT_TYPES } from "@/lib/analytics/types";
import { fieldSupportsBlueprintTimedExam } from "@/lib/exam-prep/compose/blueprint-timed-fields";
import { usmleBlueprintPracticeSlug } from "@/lib/exam-prep/usmle/blueprint-practice-subject";
import { resolveExamBankSampleCount } from "@/lib/questions/exam-sample-count";
import type { BankItem } from "@/lib/question-bank";

const MIXED_SUBJECT_ID = "__mixed__";
const MAX_BANK_LIMIT = 100;
const MAX_TIMED_LIMIT = 300;

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET(req: Request) {
  try {
  const { requireStudyApi } = await import("@/lib/api-access");
  const premium = await requireStudyApi();
  if (!premium.ok) return premium.response;
  const userId = premium.userId;
  const userAccess = premium.access;

  const { searchParams } = new URL(req.url);
  if (searchParamsContainNul(searchParams)) return nulQueryResponse();
  const field = searchParams.get("field");
  const subjectId = searchParams.get("subjectId");
  const mode = searchParams.get("mode");
  const timedExam = mode === "timed";
  const questionBank = mode === "bank";

  if (!field) {
    return NextResponse.json({ error: "Query param field is required" }, { status: 400 });
  }

  if (questionBank && searchParams.get("scope") === "field") {
    return NextResponse.json(
      { error: "Question bank requires a topic — use subjectId, not mixed scope" },
      { status: 400 }
    );
  }

  const { resolveQuestionBankFieldId, enforceQuestionBankFieldAccess } = await import(
    "@/lib/edtech/question-bank-scope"
  );
  const requestedFieldId = resolveQuestionBankFieldId(field);

  const nclexLength = parseNclexTimedVariant(searchParams.get("nclexLength"));
  const nclexPresetEarly = searchParams.get("nclexPreset")?.trim();
  const aanpFnpPresetEarly = searchParams.get("aanpFnpPreset")?.trim();
  const mixed =
    timedExam ||
    searchParams.get("scope") === "field" ||
    subjectId === MIXED_SUBJECT_ID ||
    searchParams.get("mixed") === "1" ||
    (requestedFieldId === "nursing" && Boolean(nclexPresetEarly)) ||
    (requestedFieldId === "aanp-fnp" && Boolean(aanpFnpPresetEarly));

  const maxLimit = timedExam ? MAX_TIMED_LIMIT : MAX_BANK_LIMIT;
  const requestedCountParam = Number(searchParams.get("limit") ?? searchParams.get("count"));
  const requestedLimit = Number.isFinite(requestedCountParam) ? requestedCountParam : NaN;
  const defaultLimit = timedExam
    ? resolveTimedExamLimit(field, undefined, nclexLength)
    : 25;
  const resolvedLimit = timedExam
    ? resolveTimedExamLimit(
        field,
        Number.isFinite(requestedLimit) ? requestedLimit : undefined,
        nclexLength
      )
    : questionBank
      ? resolveQuestionBankSessionCount(
          Number.isFinite(requestedLimit) ? requestedLimit : defaultLimit
        )
      : clampQuestionBankCount(
          Number.isFinite(requestedLimit) ? requestedLimit : defaultLimit
        );
  const requestedSessionCount = Math.min(resolvedLimit, maxLimit);
  const timedFullMock = timedExam && requestedSessionCount >= 50;

  const [access, usageCheck] = await Promise.all([
    enforceQuestionBankFieldAccess(userId, field),
    (async () => {
      const { checkStudyQuestionUsage } = await import("@/lib/study/usage-limits");
      return checkStudyQuestionUsage({
        userId,
        access: userAccess,
        requestedCount: requestedSessionCount,
        timedExam,
        fullLengthMock: timedFullMock,
      });
    })(),
  ]);
  if (!access.ok) return access.response;
  if (!usageCheck.ok) return usageCheck.response;
  const fieldId = access.fieldId;
  const blueprintAreaParam = searchParams.get("blueprintArea")?.trim() || "";
  const blueprintAreaId =
    blueprintAreaParam && isBlueprintAreaId(fieldId, blueprintAreaParam)
      ? blueprintAreaParam
      : "";
  if (blueprintAreaParam && !blueprintAreaId) {
    return NextResponse.json(
      { error: "Unknown blueprint area for this exam.", code: "INVALID_BLUEPRINT_AREA" },
      { status: 400 }
    );
  }

  if (usageCheck.allowedCount < requestedSessionCount && usageCheck.plan !== "trial") {
    return NextResponse.json(
      {
        error: `Your plan allows ${usageCheck.allowedCount} questions per session. Choose ${usageCheck.allowedCount} or fewer, or upgrade for larger sessions.`,
        code: "SESSION_SIZE_CAPPED",
        allowedCount: usageCheck.allowedCount,
        requested: requestedSessionCount,
      },
      { status: 403 }
    );
  }

  const limit = usageCheck.allowedCount;

  const focusAreasParam = searchParams.get("focusAreas") ?? searchParams.get("focus_areas");
  const focusAreas = focusAreasParam
    ? focusAreasParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;

  const nclexPresetParam = searchParams.get("nclexPreset")?.trim() || undefined;
  const aanpFnpPresetParam = searchParams.get("aanpFnpPreset")?.trim() || undefined;
  const difficultyTier = searchParams.get("difficultyTier")?.trim() || undefined;
  const weakArea = searchParams.get("weakArea") === "1";
  const blueprintTopicsParam = searchParams.get("blueprintTopics")?.trim();
  let blueprintTopics = blueprintTopicsParam
    ? blueprintTopicsParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;
  let usmleTopic = searchParams.get("usmleTopic")?.trim() || undefined;
  const naplexTopic = searchParams.get("naplexTopic")?.trim() || undefined;
  const blueprintSubject = subjectId ? usmleBlueprintPracticeSlug(fieldId, subjectId) : null;
  if (blueprintSubject) {
    if (!blueprintTopics?.length) blueprintTopics = [blueprintSubject];
    if (!usmleTopic) usmleTopic = blueprintSubject;
  }
  const panceTopic = searchParams.get("panceTopic")?.trim() || undefined;
  const aanpFnpTopic = searchParams.get("aanpFnpTopic")?.trim() || undefined;
  const nptePtTopic = searchParams.get("nptePtTopic")?.trim() || undefined;

  let nclexPresetConfig: Awaited<
    ReturnType<(typeof import("@/lib/exam-prep/nclex/study-presets"))["getNclexStudyPreset"]>
  > | undefined;
  if (fieldId === "nursing" && nclexPresetParam) {
    const { getNclexStudyPreset } = await import("@/lib/exam-prep/nclex/study-presets");
    nclexPresetConfig = getNclexStudyPreset(nclexPresetParam as never);
    if (!nclexPresetConfig) {
      return NextResponse.json(
        { error: `Unknown NCLEX preset: ${nclexPresetParam}`, code: "INVALID_NCLEX_PRESET" },
        { status: 400 }
      );
    }
  }

  let aanpFnpPresetConfig: Awaited<
    ReturnType<(typeof import("@/lib/exam-prep/aanp-fnp/study-presets"))["getAanpFnpStudyPreset"]>
  > | undefined;
  if (fieldId === "aanp-fnp" && aanpFnpPresetParam) {
    const { getAanpFnpStudyPreset } = await import("@/lib/exam-prep/aanp-fnp/study-presets");
    aanpFnpPresetConfig = getAanpFnpStudyPreset(aanpFnpPresetParam);
    if (!aanpFnpPresetConfig) {
      return NextResponse.json(
        {
          error: `Unknown AANP FNP preset: ${aanpFnpPresetParam}`,
          code: "INVALID_AANP_FNP_PRESET",
        },
        { status: 400 }
      );
    }
  }

  const taskCategory = searchParams.get("taskCategory")?.trim() || undefined;
  const formatBucket = questionBank
    ? parseDeliberatePracticeFormat(searchParams.get("format"))
    : null;

  const topicPracticeLaunch =
    questionBank &&
    !timedExam &&
    Boolean(
      blueprintTopics?.length ||
        naplexTopic ||
        usmleTopic ||
        panceTopic ||
        aanpFnpTopic ||
        nptePtTopic ||
        nclexPresetConfig ||
        aanpFnpPresetConfig
    );

  if (
    formatBucket &&
    questionBank &&
    !timedExam &&
    !topicPracticeLaunch &&
    !blueprintAreaId &&
    (mixed || subjectId)
  ) {
    const { tryClinicalSessionResponse } = await import("@/lib/assessment/clinical-session-response");
    const clinical = await tryClinicalSessionResponse({
      field,
      fieldId,
      subjectId: mixed ? MIXED_SUBJECT_ID : subjectId ?? MIXED_SUBJECT_ID,
      format: formatBucket,
      limit,
      userId,
      access: userAccess,
      req,
    });
    if (clinical) return clinical;
  }

  const { recordStudyQuestionsServed } = await import("@/lib/study/usage-limits");

  if (!mixed && !blueprintAreaId && !blueprintSubject) {
    if (!subjectId) {
      return NextResponse.json(
        { error: "Query param subjectId is required for topic-specific practice" },
        { status: 400 }
      );
    }

    const subject = getFieldSubject(field, subjectId);
    if (!subject) {
      return NextResponse.json({ error: "Invalid subject for this field" }, { status: 400 });
    }
  }

  const bankPractice = questionBank && !timedExam;
  const topicPractice = bankPractice;
  const sampleCount = resolveExamBankSampleCount(fieldId, limit, timedExam, {
    topicPractice,
    bankPractice,
  });
  const presetSampleCount = nclexPresetConfig
    ? Math.min(400, Math.max(sampleCount, nclexPresetConfig.count * 4, 80))
    : aanpFnpPresetConfig
      ? Math.min(400, Math.max(sampleCount, aanpFnpPresetConfig.count * 4, 80))
      : sampleCount;

  let items: BankItem[];
  let preAssembledTimed = false;

  let sessionModulesFailed: unknown = null;
  const loadSessionModule = <T>(promise: Promise<T>): Promise<T | null> =>
    promise.then(
      (value) => value,
      (error) => {
        sessionModulesFailed = error;
        return null;
      }
    );
  // Overlap gate/module init with the bank read. Topic gather and timed
  // assembly need their modules before a pooled connection is checked out.
  const preparePromise = loadSessionModule(import("@/lib/exam-prep/prepare-bank-session"));
  const finalizePromise = loadSessionModule(import("@/lib/questions/finalize-exam-session"));
  const topicPromise = bankPractice
    ? loadSessionModule(import("@/lib/exam-prep/topic-bank-practice"))
    : null;
  const timedAssemblePromise =
    mixed && timedExam
      ? loadSessionModule(import("@/lib/exam-prep/compose/assemble-timed-exam-session"))
      : null;

  const includeMeta = searchParams.get("meta") !== "0";
  let metaResult: [number, number, Awaited<ReturnType<typeof getLastQuestionBankSync>>] | null =
    null;
  let metaFailed: unknown = null;
  const metaPromise = includeMeta
    ? Promise.all([
        countActiveQuestions(fieldId),
        blueprintAreaId
          ? countBlueprintAreaQuestions(fieldId, blueprintAreaId)
          : !mixed && subjectId
            ? getSubjectQuestionCount(fieldId, subjectId)
            : Promise.resolve(0),
        getLastQuestionBankSync(),
      ]).then(
        (value) => {
          metaResult = value;
        },
        (error) => {
          metaFailed = error;
        }
      )
    : null;

  if (topicPromise || timedAssemblePromise) {
    await Promise.all([topicPromise, timedAssemblePromise].filter((promise) => promise != null));
    if (sessionModulesFailed) throw sessionModulesFailed;
  }

  let nclexSeen: SeenNclexFamilies | null =
    !timedExam && fieldLoadsQuestionFamilyHistory(fieldId)
      ? await loadSeenNclexFamilies(userId, fieldId)
      : null;

  const sampled = await withDbRetry(async () => {
    if (blueprintAreaId && questionBank && !timedExam && !formatBucket) {
      return {
        kind: "ok" as const,
        items: await sampleQuestionBankItemsForBlueprintArea({
          fieldId,
          blueprintAreaId,
          count: presetSampleCount,
          seenFamilies: nclexSeen ?? undefined,
        }),
        preAssembledTimed: false,
      };
    }

    if (formatBucket && questionBank && !timedExam && !topicPracticeLaunch) {
      return {
        kind: "ok" as const,
        items: await sampleActiveItemsByFormat({
          fieldId,
          subjectId: mixed ? null : subjectId,
          count: Math.min(400, Math.max(limit * 4, limit)),
          formatBucket,
          seenFamilies: nclexSeen ?? undefined,
        }),
        preAssembledTimed: false,
      };
    }

    if (mixed && timedExam) {
      const timedMod = await timedAssemblePromise;
      if (!timedMod) throw sessionModulesFailed;
      const assembled = await timedMod.assembleTimedExamSessionItems({
        fieldId,
        field,
        limit,
        focusAreas,
        sampleCount,
      });

      if (!assembled || assembled.unavailable || assembled.items.length < limit) {
        return { kind: "empty-timed" as const };
      }

      return {
        kind: "ok" as const,
        items: assembled.items,
        preAssembledTimed: assembled.items.length >= limit,
      };
    }

    if (mixed) {
      return {
        kind: "ok" as const,
        items: await sampleQuestionBankItemsForField({
          fieldId,
          count: presetSampleCount,
          taskCategory,
          seenFamilies: nclexSeen ?? undefined,
        }),
        preAssembledTimed: false,
      };
    }

    if (bankPractice && blueprintTopics?.length && subjectId && !getFieldSubject(field, subjectId)) {
      const { sampleQuestionBankItemsByBlueprintTopics, sampleWeakAreaItems } = await import(
        "@/lib/question-bank-db"
      );
      return {
        kind: "ok" as const,
        items: weakArea
          ? await sampleWeakAreaItems({
              userId,
              fieldId,
              subjectId,
              blueprintTopics,
              limit,
              seenFamilies: nclexSeen ?? undefined,
            })
          : await sampleQuestionBankItemsByBlueprintTopics({
              fieldId,
              blueprintTopics,
              count: limit,
              requireStemMatch: fieldId.startsWith("usmle-"),
              seenFamilies: nclexSeen ?? undefined,
            }),
        preAssembledTimed: false,
      };
    }

    if (bankPractice && weakArea) {
      const { sampleWeakAreaItems } = await import("@/lib/question-bank-db");
      return {
        kind: "ok" as const,
        items: await sampleWeakAreaItems({
          userId,
          fieldId,
          subjectId: subjectId ?? "",
          blueprintTopics,
          limit,
          seenFamilies: nclexSeen ?? undefined,
        }),
        preAssembledTimed: false,
      };
    }

    if (bankPractice) {
      const topicMod = await topicPromise;
      if (!topicMod) throw sessionModulesFailed;
      return {
        kind: "ok" as const,
        items: await topicMod.gatherTopicBankSessionPool({
          fieldId,
          subjectId: blueprintSubject ? MIXED_SUBJECT_ID : subjectId!,
          sessionLimit: limit,
          taskCategory,
          blueprintTopics,
          naplexTopic,
          usmleTopic,
          panceTopic,
          aanpFnpTopic,
          nptePtTopic,
          seenFamilies: nclexSeen ?? undefined,
        }),
        preAssembledTimed: false,
      };
    }

    return {
      kind: "ok" as const,
      items: await sampleQuestionBankItems({
        fieldId,
        subjectId: subjectId!,
        count: presetSampleCount,
        taskCategory,
        seenFamilies: nclexSeen ?? undefined,
      }),
      preAssembledTimed: false,
    };
  }, "api-questions-sample");

  if (sampled.kind === "empty-timed") {
    if (fieldSupportsBlueprintTimedExam(fieldId)) {
      return NextResponse.json(
        {
          error: `Could not compose a ${limit}-question exam aligned to the board blueprint. Try again shortly.`,
          code: "EXAM_SESSION_UNAVAILABLE",
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      {
        error: "No questions available for this selection.",
        code: "EMPTY_BANK",
        fieldId,
        subjectId: MIXED_SUBJECT_ID,
      },
      { status: 404 }
    );
  }

  items = sampled.items;
  preAssembledTimed = sampled.preAssembledTimed;

  const prepareMod = await preparePromise;
  const finalizeMod = await finalizePromise;
  if (!prepareMod || !finalizeMod) {
    throw sessionModulesFailed ?? new Error("Failed to load question session modules");
  }
  const { bankItemToSessionRaw, prepareBankItemsForSession } = prepareMod;
  const {
    finalizeExamSessionQuestions,
    assertExamSessionReady,
    mapApiQuestionsToStudy,
    assessExamSessionQuality,
  } = finalizeMod;

  if (items.length > 0 && !(mixed && timedExam) && !bankPractice) {
    items = prepareBankItemsForSession({
      fieldId,
      field,
      items,
      limit,
      poolLimit: items.length,
      topicPractice,
      seenFamilies: nclexSeen ? seenNclexFamilyKeySet(nclexSeen) : undefined,
    });
  }

  if (formatBucket && questionBank) {
    const formatted = retainItemsForPracticeFormat(items, formatBucket);
    items = fieldId === "nursing" ? formatted : formatted.slice(0, limit);
  } else if (fieldId === "nursing" && bankPractice && (nclexPresetConfig || blueprintTopics?.length)) {
    const { filterItemsForNclexTopicPractice } = await import(
      "@/lib/exam-prep/nclex/topic-practice-filter"
    );
    const { shuffleBankItems } = await import("@/lib/exam-prep/nclex/session-preset-filters");
    items = shuffleBankItems(
      filterItemsForNclexTopicPractice(
        items,
        {
          blueprintTopics,
          nclexPreset: nclexPresetConfig,
        },
        { strict: true }
      )
    );
  } else if (fieldId === "aanp-fnp" && bankPractice && aanpFnpPresetConfig) {
    const { filterItemsForAanpFnpPreset, shuffleBankItems } = await import(
      "@/lib/exam-prep/aanp-fnp/session-preset-filters"
    );
    items = shuffleBankItems(
      filterItemsForAanpFnpPreset(items, aanpFnpPresetConfig, { strict: bankPractice })
    ).slice(0, Math.min(limit, aanpFnpPresetConfig.count));
  } else if (
    fieldId === "pharmacy" &&
    bankPractice &&
    (blueprintTopics?.length || naplexTopic)
  ) {
    const { filterItemsForNaplexTopicPractice } = await import(
      "@/lib/exam-prep/naplex/topic-practice-filter"
    );
    const { shuffleBankItems } = await import("@/lib/exam-prep/nclex/session-preset-filters");
    items = shuffleBankItems(
      filterItemsForNaplexTopicPractice(items, {
        blueprintTopics,
        topicSlug: naplexTopic,
      })
    ).slice(0, limit);
  } else if (
    (fieldId === "usmle-step-1" ||
      fieldId === "usmle-step-2" ||
      fieldId === "usmle-step-3") &&
    bankPractice &&
    !weakArea &&
    (blueprintTopics?.length || usmleTopic)
  ) {
    const { filterItemsForUsmleTopicPractice } = await import(
      "@/lib/exam-prep/usmle/topic-practice-filter"
    );
    const { shuffleBankItems } = await import("@/lib/exam-prep/nclex/session-preset-filters");
    items = shuffleBankItems(
      filterItemsForUsmleTopicPractice(items, {
        blueprintTopics,
        topicSlug: usmleTopic,
      })
    ).slice(0, limit);
  } else if (fieldId === "pance" && bankPractice && (blueprintTopics?.length || panceTopic)) {
    const { filterItemsForPanceTopicPractice } = await import(
      "@/lib/exam-prep/pance/topic-practice-filter"
    );
    const { shuffleBankItems } = await import("@/lib/exam-prep/nclex/session-preset-filters");
    items = shuffleBankItems(
      filterItemsForPanceTopicPractice(items, {
        blueprintTopics,
        topicSlug: panceTopic,
      })
    ).slice(0, limit);
  } else if (
    fieldId === "aanp-fnp" &&
    bankPractice &&
    (blueprintTopics?.length || aanpFnpTopic)
  ) {
    const { filterItemsForAanpFnpTopicPractice } = await import(
      "@/lib/exam-prep/aanp-fnp/topic-practice-filter"
    );
    const { shuffleBankItems } = await import("@/lib/exam-prep/nclex/session-preset-filters");
    items = shuffleBankItems(
      filterItemsForAanpFnpTopicPractice(items, {
        blueprintTopics,
        topicSlug: aanpFnpTopic,
      })
    ).slice(0, limit);
  } else if (
    fieldId === "npte-pt" &&
    bankPractice &&
    (blueprintTopics?.length || nptePtTopic)
  ) {
    const { filterItemsForNptePtTopicPractice } = await import(
      "@/lib/exam-prep/npte-pt/topic-practice-filter"
    );
    const { shuffleBankItems } = await import("@/lib/exam-prep/nclex/session-preset-filters");
    items = shuffleBankItems(
      filterItemsForNptePtTopicPractice(items, {
        blueprintTopics,
        topicSlug: nptePtTopic,
      })
    ).slice(0, limit);
  } else if (nclexPresetConfig) {
    const { filterItemsForNclexPreset, shuffleBankItems } = await import(
      "@/lib/exam-prep/nclex/session-preset-filters"
    );
    const pool = filterItemsForNclexPreset(items, nclexPresetConfig, { strict: bankPractice });
    const minPool = Math.min(5, limit);
    const source = bankPractice ? pool : pool.length >= minPool ? pool : items;
    items = shuffleBankItems(source);
  } else if (fieldId === "nursing" && blueprintTopics?.length) {
    const { filterItemsForNclexBlueprintTopics } = await import(
      "@/lib/exam-prep/nclex/topic-blueprint-match"
    );
    const { shuffleBankItems } = await import("@/lib/exam-prep/nclex/session-preset-filters");
    const pool = filterItemsForNclexBlueprintTopics(items, blueprintTopics, {
      tagOnly: topicPracticeLaunch,
      contentMatch: !topicPracticeLaunch,
    });
    const minPool = Math.min(5, limit);
    if (bankPractice || pool.length >= minPool) {
      items = shuffleBankItems(pool);
    }
  } else if (fieldId === "pharmacy" && blueprintTopics?.length) {
    const { filterItemsForNaplexBlueprintTopics } = await import(
      "@/lib/exam-prep/naplex/topic-blueprint-match"
    );
    const { shuffleBankItems } = await import("@/lib/exam-prep/nclex/session-preset-filters");
    const pool = filterItemsForNaplexBlueprintTopics(items, blueprintTopics, {
      contentMatch: true,
      topicSlug: naplexTopic,
    });
    const minPool = Math.min(5, limit);
    if (bankPractice || pool.length >= minPool) {
      items = shuffleBankItems(pool).slice(0, limit);
    }
  } else if (
    (fieldId === "usmle-step-1" ||
      fieldId === "usmle-step-2" ||
      fieldId === "usmle-step-3") &&
    blueprintTopics?.length
  ) {
    const { filterItemsForUsmleBlueprintTopics } = await import(
      "@/lib/exam-prep/usmle/topic-blueprint-match"
    );
    const { shuffleBankItems } = await import("@/lib/exam-prep/nclex/session-preset-filters");
    const pool = filterItemsForUsmleBlueprintTopics(items, blueprintTopics, {
      contentMatch: true,
      topicSlug: usmleTopic,
    });
    const minPool = Math.min(5, limit);
    if (bankPractice || pool.length >= minPool) {
      items = shuffleBankItems(pool).slice(0, limit);
    }
  } else if (fieldId === "pance" && blueprintTopics?.length) {
    const { filterItemsForPanceBlueprintTopics } = await import(
      "@/lib/exam-prep/pance/topic-blueprint-match"
    );
    const { shuffleBankItems } = await import("@/lib/exam-prep/nclex/session-preset-filters");
    const pool = filterItemsForPanceBlueprintTopics(items, blueprintTopics, {
      contentMatch: true,
      topicSlug: panceTopic,
    });
    const minPool = Math.min(5, limit);
    if (bankPractice || pool.length >= minPool) {
      items = shuffleBankItems(pool).slice(0, limit);
    }
  } else if (fieldId === "aanp-fnp" && blueprintTopics?.length) {
    const { filterItemsForAanpFnpBlueprintTopics } = await import(
      "@/lib/exam-prep/aanp-fnp/topic-blueprint-match"
    );
    const { shuffleBankItems } = await import("@/lib/exam-prep/nclex/session-preset-filters");
    const pool = filterItemsForAanpFnpBlueprintTopics(items, blueprintTopics, {
      contentMatch: true,
    });
    const minPool = Math.min(5, limit);
    if (bankPractice || pool.length >= minPool) {
      items = shuffleBankItems(pool).slice(0, limit);
    }
  } else if (fieldId === "npte-pt" && blueprintTopics?.length) {
    const { filterItemsForNptePtBlueprintTopics } = await import(
      "@/lib/exam-prep/npte-pt/topic-blueprint-match"
    );
    const { shuffleBankItems } = await import("@/lib/exam-prep/nclex/session-preset-filters");
    const pool = filterItemsForNptePtBlueprintTopics(items, blueprintTopics, {
      contentMatch: true,
    });
    const minPool = Math.min(5, limit);
    if (bankPractice || pool.length >= minPool) {
      items = shuffleBankItems(pool).slice(0, limit);
    }
  } else if (fieldId === "nursing" && difficultyTier) {
    const { matchesNclexDifficultyTier, shuffleBankItems } = await import(
      "@/lib/exam-prep/nclex/session-preset-filters"
    );
    const tier = difficultyTier as "foundation" | "exam" | "trap";
    const pool = items.filter((item) => matchesNclexDifficultyTier(item, tier));
    if (pool.length >= 5) {
      items = shuffleBankItems(pool);
    }
  }

  const areaLabel = blueprintAreaId ? blueprintAreaLabel(fieldId, blueprintAreaId) : null;
  const resolvedSubjectId = blueprintAreaId
    ? blueprintAreaId
    : mixed
      ? MIXED_SUBJECT_ID
      : subjectId!;

  const sessionLimit =
    topicPracticeLaunch && items.length > 0 && items.length < limit ? items.length : limit;

  if (bankPractice && items.length < limit && !topicPracticeLaunch) {
    const formatNoun =
      formatBucket === "case"
        ? "case"
        : formatBucket === "ngn"
          ? fieldId === "nursing"
            ? "NGN"
            : "other format"
          : null;
    return NextResponse.json(
      {
        error: formatNoun
          ? `Only ${items.length} published ${formatNoun} items were available for a ${limit}-question set.`
          : `Not enough ${fieldId} questions available for this topic (${items.length}/${limit}). Try fewer questions or another topic.`,
        code: "SESSION_UNAVAILABLE",
        ...(formatBucket ? { practiceFormat: formatBucket } : {}),
      },
      { status: 503 }
    );
  }

  if (
    topicPracticeLaunch &&
    fieldId === "nursing" &&
    blueprintTopics?.length &&
    bankPractice
  ) {
    const { bankItemMatchesNclexBlueprintTopicTags } = await import(
      "@/lib/exam-prep/nclex/topic-blueprint-match"
    );
    items = items.filter((item) =>
      bankItemMatchesNclexBlueprintTopicTags(item, blueprintTopics)
    );
  }

  if (items.length === 0) {
    return NextResponse.json(
      {
        error: "No questions available for this selection.",
        code: "EMPTY_BANK",
        fieldId,
        subjectId: resolvedSubjectId,
      },
      { status: 404 }
    );
  }

  const subjectLabel = areaLabel
    ? areaLabel
    : mixed
      ? "Assorted topics"
      : blueprintSubject
        ? blueprintSubject.replace(/-/g, " ")
        : getFieldSubject(field, subjectId!)!.label;

  if (
    !preAssembledTimed &&
    !timedExam &&
    !fieldLoadsQuestionFamilyHistory(fieldId) &&
    poolHasStoredQuestionFamily(items)
  ) {
    nclexSeen = await loadSeenNclexFamilies(userId, fieldId);
  }

  if (!preAssembledTimed) {
    items = selectPickerQuestionsByFamily({
      fieldId,
      items,
      limit: sessionLimit,
      seen: nclexSeen,
    });
  }

  const raw: ExamQuestion[] = items.map((item, i) =>
    bankItemToSessionRaw(fieldId, field, item.subjectId ?? resolvedSubjectId, item, i)
  );

  const rawInputs = raw.map((q, i) => ({
    ...q,
    field,
    subjectId: items[i]?.subjectId ?? resolvedSubjectId,
    bankItemId: items[i]?.id ?? undefined,
    difficultyLabel:
      q.difficultyLabel ??
      (items[i]?.difficulty != null
        ? items[i]!.difficulty! <= 2
          ? "Easy"
          : items[i]!.difficulty! >= 4
            ? "Hard"
            : "Medium"
        : undefined),
  }));

  let prepared;
  let sessionQuality;

  try {
    if (preAssembledTimed && items.length >= limit) {
      const selected = items.slice(0, limit);
      const rawForMap = selected.map((item, i) =>
        bankItemToSessionRaw(fieldId, field, item.subjectId ?? resolvedSubjectId, item, i)
      );
      const rawInputsForMap = rawForMap.map((q, i) => ({
        ...q,
        field,
        subjectId: selected[i]?.subjectId ?? resolvedSubjectId,
        bankItemId: selected[i]?.id ?? undefined,
        difficultyLabel:
          q.difficultyLabel ??
          (selected[i]?.difficulty != null
            ? selected[i]!.difficulty! <= 2
              ? "Easy"
              : selected[i]!.difficulty! >= 4
                ? "Hard"
                : "Medium"
            : undefined),
      }));
      prepared = mapApiQuestionsToStudy(rawInputsForMap, { shuffleOptions: true });
      sessionQuality = assessExamSessionQuality(prepared, limit);
      if (sessionQuality.returned !== limit) {
        throw new Error(
          `Not enough ${fieldId} questions available (${sessionQuality.returned}/${limit}). Try a shorter exam length.`
        );
      }
    } else {
      const finalized = finalizeExamSessionQuestions(rawInputs, sessionLimit, {
        fieldId,
        topicPractice,
      });
      prepared = finalized.prepared;
      sessionQuality = finalized.quality;
    }
    if (
      topicPracticeLaunch &&
      sessionQuality.returned > 0 &&
      sessionQuality.returned < limit
    ) {
      // Topic practice may return fewer than the launcher count when the pool is small.
    } else {
      assertExamSessionReady(sessionQuality, fieldId);
    }
  } catch (e) {
    const message =
      e instanceof Error ? e.message : "Could not build exam session at the requested length";
    return NextResponse.json(
      {
        error: message,
        code: timedExam ? "EXAM_SESSION_UNAVAILABLE" : "SESSION_UNAVAILABLE",
      },
      { status: 503 }
    );
  }

  if (prepared.length > limit) {
    prepared = prepared.slice(0, limit);
    sessionQuality = assessExamSessionQuality(prepared, limit);
  }

  if (prepared.length !== limit) {
    if (topicPracticeLaunch && prepared.length > 0) {
      // Served a shorter topic-practice session.
    } else {
      return NextResponse.json(
        {
          error: `Not enough ${fieldId} questions available (${prepared.length}/${limit}). Try a shorter exam length.`,
          code: timedExam ? "EXAM_SESSION_UNAVAILABLE" : "SESSION_UNAVAILABLE",
        },
        { status: 503 }
      );
    }
  }

  if (prepared.length === limit) {
    const mixFlag = (
      process.env.NEXT_PUBLIC_NCLEX_ALL_NGN_MIX ??
      process.env.NCLEX_ALL_NGN_MIX ??
      ""
    )
      .trim()
      .toLowerCase();
    if (
      (mixFlag === "true" || mixFlag === "1") &&
      fieldId === "nursing" &&
      questionBank &&
      !timedExam &&
      !formatBucket &&
      !weakArea &&
      !nclexPresetConfig &&
      !difficultyTier &&
      !blueprintTopics?.length
    ) {
      const { maybeMixNclexAllNgn } = await import("@/lib/assessment/nclex-all-ngn-mix");
      const mixedWithNgn = await maybeMixNclexAllNgn({
        fieldId,
        questionBank,
        timedExam,
        format: formatBucket,
        weakArea,
        topicNarrowed: false,
        subjectId: mixed ? null : subjectId,
        blueprintAreaId: blueprintAreaId || null,
        userId,
        field,
        prepared,
        limit,
      });
      if (mixedWithNgn) prepared = mixedWithNgn;
    }
  }

  const delivered = sealStudentFacingIds(
    studyQuestionsToExamQuestions(prepared),
    prepared.map((item) => item.bankItemId)
  );
  const questions: ExamQuestion[] = delivered.questions;

  if (metaPromise) await metaPromise;
  if (metaFailed) throw metaFailed;
  const totalActive = metaResult ? metaResult[0] : 0;
  const scopedCount = metaResult ? metaResult[1] : 0;
  const subjectTotal = metaResult ? (blueprintAreaId || !mixed ? scopedCount : metaResult[0]) : 0;
  // The sync row is written inside the meta promise. Control-flow analysis still
  // sees the initial null, and `null?.finishedAt` is a type error (`never`).
  const metaSnapshot = metaResult as
    | [number, number, Awaited<ReturnType<typeof getLastQuestionBankSync>>]
    | null;
  const lastSync = metaSnapshot?.[2] ?? null;

  trackEvent({
    userId,
    eventType: EVENT_TYPES.QUESTION_BANK_FETCH,
    category: "education",
    metadata: {
      field,
      fieldId,
      subjectId: resolvedSubjectId,
      mixed,
      timedExam,
      nclexLength: timedExam ? nclexLength : undefined,
      requestedLimit: limit,
      returned: questions.length,
      practiceFormat: formatBucket ?? "all",
    },
    req,
  });

  await recordStudyQuestionsServed(
    userId,
    questions.length,
    timedExam ? "timed" : "bank",
    usageCheck.plan
  );

  return NextResponse.json({
    field,
    fieldId,
    subjectId: resolvedSubjectId,
    subjectLabel,
    mixed,
    timedExam,
    questions,
    requested: limit,
    ...(formatBucket
      ? {
          practiceFormat: formatBucket,
          subjectIds: prepared.map((item) => item.subjectId ?? null),
        }
      : {}),
    bankItemIds: delivered.bankItemIds,
    ...(includeMeta
      ? {
          meta: {
            returned: questions.length,
            requested: limit,
            availableForSubject: subjectTotal,
            minimumPerSubject: MIN_QUESTIONS_PER_SUBJECT,
            meetsMinimum: mixed ? totalActive > 0 : subjectTotal >= MIN_QUESTIONS_PER_SUBJECT,
            totalActiveInField: totalActive,
            lastSyncedAt: lastSync?.finishedAt ?? null,
            lastSyncStatus: lastSync?.status ?? null,
          },
        }
      : {}),
  });
  } catch (error) {
    const { respondDbUnavailable } = await import("@/lib/api-db-error");
    const dbResponse = respondDbUnavailable(error);
    if (dbResponse) return dbResponse;
    console.error("[api/questions]", error);
    return NextResponse.json(
      { error: "internal_error", message: "Something went wrong loading questions." },
      { status: 500 }
    );
  }
}
