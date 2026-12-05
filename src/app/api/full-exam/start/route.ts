import { NextResponse } from "next/server";
import { createExamInstance } from "@/lib/full-exam/exam-instance";
import { abandonUnansweredInProgressSessions } from "@/lib/exam-sessions/service";
import { EXAM_CATALOG, isExamSlug } from "@/lib/edtech/exams";
import type { ExamSlug } from "@/types/edtech";
import { getUserExamPreference, touchExamStudied } from "@/lib/edtech/exam-preference";
import {
  buildSessionConfig,
  computeTimeLimitSec,
  fullExamSessionHref,
  fullExamUsageCharge,
  resolveExamServeCount,
  resolveStartLengthPreset,
} from "@/lib/full-exam/config";
import {
  resolveQuestionBankFieldId,
  resolveUserUsmleFieldId,
} from "@/lib/edtech/question-bank-scope";
import { usmleStepDefinition } from "@/lib/exam-prep/usmle/steps";
import { resolveUsmleExamStartField } from "@/lib/full-exam/usmle-start-field";
import { syncSessionConfigQuestionCount } from "@/lib/exam/session-count";
import { requirePremiumApi } from "@/lib/api-access";
import { respondDbUnavailable } from "@/lib/api-db-error";
import {
  assembleTimedExamSessionItems,
  logComposeUnavailable,
} from "@/lib/exam-prep/compose/assemble-timed-exam-session";
import { preparedTimedExamItemsForClient } from "@/lib/exam-prep/prepare-timed-exam-client-payload";
import {
  selectStoredFormSitting,
  sessionOrderSeed,
  spreadPharmacyNumericEntries,
  storedFormNeedsFreshAssembly,
} from "@/lib/exam-prep/sitting-selection";
import { createId } from "@/lib/id";
import type { BankItem } from "@/lib/question-bank";
import { resolveExamBankSampleCount } from "@/lib/questions/finalize-exam-session";
import { recordStudyQuestionsServed } from "@/lib/study/usage-limits";
import {
  isFullExamLaunchMode,
  type FullExamLaunchMode,
} from "@/lib/full-exam/launch-modes";
import { resolveSmartExamSelection } from "@/lib/full-exam/smart-exam-selection";
import { loadBankItemsByIds } from "@/lib/full-exam/load-bank-items-by-ids";
import { loadFullExamSessionQuestionsPayload } from "@/lib/full-exam/load-session-questions";
import {
  practiceExamBoardLabel,
  practiceExamDisplayIndex,
  presetFormId,
  studentPracticeExamTitle,
} from "@/lib/exam-prep/preset-form-progress";
import {
  serveNamedPresetForm,
  serveNextUnusedPresetForm,
} from "@/lib/exam-prep/serve-preset-form";
import {
  listActivePresetForms,
  type ExactPresetForm,
} from "@/lib/exam-prep/stored-preset-form";
import type { FullExamSessionConfig } from "@/types/full-exam";

function parsePresetExamNumber(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100_000) return null;
  return parsed;
}

function fixedFormSessionConfig(
  config: FullExamSessionConfig,
  examSlug: ExamSlug,
  fieldId: string,
  questionCount: number,
  timed: boolean
): FullExamSessionConfig {
  return {
    ...config,
    questionCount,
    timeLimitSec: timed ? computeTimeLimitSec(examSlug, questionCount, true, fieldId) : 0,
    adaptive: false,
    nclexCat: false,
  };
}

export const runtime = "nodejs";
// Compose itself stops at 25s. 60s covers auth, preset lookup, and the session write
// without letting a stalled database hold the function until the platform's 300s kill.
export const maxDuration = 60;

export async function POST(req: Request) {
  const premium = await requirePremiumApi();
  if (!premium.ok) return premium.response;

  const body = await req.json().catch(() => ({}));
  const examSlug = String(body.examSlug ?? "");
  if (!isExamSlug(examSlug)) {
    return NextResponse.json({ error: "Invalid exam" }, { status: 400 });
  }

  const launchMode: FullExamLaunchMode = isFullExamLaunchMode(body.launchMode)
    ? body.launchMode
    : "new_exam";

  const timed = body.timed !== false;
  const nclexLength =
    body.nclexLength === "maximum" ? ("maximum" as const) : ("minimum" as const);
  const nclexCat = body.nclexCat === true || body.nclexCat === "1";
  const focusAreasRaw = Array.isArray(body.focusAreas)
    ? body.focusAreas.map(String).filter(Boolean)
    : Array.isArray(body.focus_areas)
      ? body.focus_areas.map(String).filter(Boolean)
      : undefined;

  try {
    const pref = await getUserExamPreference(premium.userId);
    if (!pref) {
      return NextResponse.json({ error: "Select an exam before starting." }, { status: 403 });
    }
    if (pref.examSlug !== examSlug) {
      return NextResponse.json(
        { error: "That exam does not match your selected exam.", code: "EXAM_MISMATCH" },
        { status: 403 }
      );
    }

    let sessionFieldId = EXAM_CATALOG[examSlug].fieldId;
    let sessionTitle = `${EXAM_CATALOG[examSlug].shortName} Full Simulation`;

    const requestedField = body.fieldId ? resolveQuestionBankFieldId(String(body.fieldId)) : null;
    if (examSlug === "usmle") {
      const savedField = await resolveUserUsmleFieldId(premium.userId);
      const stepStart = resolveUsmleExamStartField({ requestedField, savedField });
      if (!stepStart.ok) {
        return NextResponse.json(
          {
            error: "That session does not match your selected exam step.",
            code: "USMLE_STEP_MISMATCH",
            expectedFieldId: stepStart.expectedFieldId,
          },
          { status: 403 }
        );
      }
      sessionFieldId = stepStart.fieldId;
    } else if (requestedField) {
      sessionFieldId = requestedField;
    }

    const requestedCount = Number(body.questionCount);
    const preset = resolveStartLengthPreset({
      examSlug,
      fieldId: sessionFieldId,
      lengthPreset: typeof body.lengthPreset === "string" ? body.lengthPreset : null,
      questionCount: Number.isFinite(requestedCount) ? requestedCount : null,
    });

    if (examSlug === "usmle") {
      const step = usmleStepDefinition(sessionFieldId);
      sessionTitle =
        preset === "100"
          ? `${step?.shortName ?? "USMLE"} Self-Assessment`
          : preset === "50"
            ? `${step?.shortName ?? "USMLE"} Timed Sprint`
            : `${step?.name ?? "USMLE"} Full Simulation`;
    }

    const smart = await resolveSmartExamSelection({
      userId: premium.userId,
      examSlug,
      fieldId: sessionFieldId,
      launchMode,
      focusAreas: focusAreasRaw,
    });

    if (smart.resumeSessionId) {
      // Prefetch questions into the start response so Continue Learning paints instantly.
      const loaded = await loadFullExamSessionQuestionsPayload(
        premium.userId,
        smart.resumeSessionId
      );
      return NextResponse.json({
        sessionId: smart.resumeSessionId,
        redirectUrl: fullExamSessionHref(examSlug, smart.resumeSessionId),
        resumed: true,
        launchMode,
        ...(loaded.ok
          ? {
              questions: loaded.payload.questions,
              bankItemIds: loaded.payload.bankItemIds,
            }
          : {}),
      });
    }

    const focusAreas = smart.focusAreas.length ? smart.focusAreas : focusAreasRaw;

    const presetRequested = body.presetExamNumber != null && body.presetExamNumber !== "";
    const explicitPreset = presetRequested ? parsePresetExamNumber(body.presetExamNumber) : null;
    if (presetRequested && explicitPreset == null) {
      return NextResponse.json({ error: "Unknown practice exam." }, { status: 400 });
    }

    let namedForm: ExactPresetForm | null = null;
    if (explicitPreset != null) {
      const named = await serveNamedPresetForm({
        userId: premium.userId,
        examSlug,
        fieldId: sessionFieldId,
        examNumber: explicitPreset,
      });
      if (!named) {
        return NextResponse.json(
          { error: "That practice exam is not available.", code: "PRESET_FORM_UNAVAILABLE" },
          { status: 404 }
        );
      }
      if (named.kind === "resume") {
        const loaded = await loadFullExamSessionQuestionsPayload(premium.userId, named.sessionId);
        return NextResponse.json({
          sessionId: named.sessionId,
          redirectUrl: fullExamSessionHref(examSlug, named.sessionId),
          resumed: true,
          launchMode,
          ...(loaded.ok
            ? { questions: loaded.payload.questions, bankItemIds: loaded.payload.bankItemIds }
            : {}),
        });
      }
      namedForm = named.form;
    }

    const config = buildSessionConfig(examSlug, preset, timed, {
      nclexLength: examSlug === "nclex" ? nclexLength : undefined,
      focusAreas,
      nclexCat: examSlug === "nclex" ? nclexCat : undefined,
      fieldId: sessionFieldId,
    });

    let exactForm = namedForm;
    if (
      !exactForm &&
      launchMode === "new_exam" &&
      !focusAreasRaw?.length &&
      !(config.nclexExamMode && explicitPreset == null)
    ) {
      exactForm = await serveNextUnusedPresetForm({
        userId: premium.userId,
        examSlug,
        fieldId: sessionFieldId,
        simulationLength: config.questionCount,
      });
    }
    if (config.nclexExamMode && explicitPreset == null) {
      exactForm = null;
    }

    let sessionConfig = exactForm
      ? fixedFormSessionConfig(config, examSlug, sessionFieldId, exactForm.questionCount, timed)
      : config;

    const { checkMockExamStart } = await import("@/lib/study/usage-limits");
    const usageCheck = await checkMockExamStart({
      userId: premium.userId,
      access: premium.access,
      questionCount: sessionConfig.questionCount,
      lengthPreset: preset,
    });
    if (!usageCheck.ok) return usageCheck.response;

    const serve = resolveExamServeCount({
      plan: usageCheck.plan,
      nclexCat: sessionConfig.nclexCat === true,
      requestedCount: sessionConfig.questionCount,
      allowedCount: usageCheck.allowedCount,
      remaining: usageCheck.snapshot.remainingTrialTotal,
    });
    if (!serve.ok) {
      return NextResponse.json(
        {
          error: serve.error,
          code: serve.code,
          ...(serve.code === "SESSION_SIZE_CAPPED"
            ? { allowedCount: usageCheck.allowedCount }
            : {}),
          ...(serve.remainingTrialTotal != null
            ? { remainingTrialTotal: serve.remainingTrialTotal }
            : {}),
        },
        { status: serve.status }
      );
    }
    if (serve.questionCount !== sessionConfig.questionCount) {
      sessionConfig = {
        ...sessionConfig,
        questionCount: serve.questionCount,
        timeLimitSec: sessionConfig.nclexCat
          ? sessionConfig.timeLimitSec
          : sessionConfig.timed
            ? computeTimeLimitSec(examSlug, serve.questionCount, true, sessionFieldId)
            : 0,
      };
    }
    const limit = serve.questionCount;

    let clientPayload;
    let assembleSource: string | undefined;
    let excludeSeenApplied = false;
    const optionShuffleSeed = (Date.now() ^ 0x9e3779b9) >>> 0;
    const sessionId = createId();
    const orderForSession = (items: BankItem[]) =>
      sessionFieldId === "pharmacy" ? spreadPharmacyNumericEntries(items, sessionOrderSeed(sessionId)) : items;

    if (
      exactForm &&
      storedFormNeedsFreshAssembly({
        items: exactForm.items,
        limit: exactForm.questionCount,
        seenIds: smart.excludeQuestionIds,
        namedForm: explicitPreset != null,
      })
    ) {
      exactForm = null;
      sessionConfig = config;
    }

    if (exactForm) {
      try {
        const diversified = selectStoredFormSitting({
          pool: exactForm.items,
          limit: exactForm.questionCount,
          fieldId: sessionFieldId,
          seenIds: smart.excludeQuestionIds,
          seed: optionShuffleSeed,
          nclexCaseShape: sessionConfig.nclexCaseShape === true,
        });
        if (!diversified) {
          if (explicitPreset != null) {
            throw new Error(
              `Could not compose a ${exactForm.questionCount}-question exam aligned to the board blueprint. Try again shortly.`
            );
          }
          exactForm = null;
          sessionConfig = config;
        } else {
          clientPayload = preparedTimedExamItemsForClient(
            sessionFieldId,
            sessionFieldId,
            orderForSession(diversified),
            exactForm.questionCount,
            { shuffleSeed: optionShuffleSeed, sessionId }
          );
          assembleSource = "preset";
        }
      } catch (error) {
        if (explicitPreset != null) throw error;
        exactForm = null;
        sessionConfig = config;
      }
    }
    if (!clientPayload && smart.retakeQuestionIds?.length) {
      const items = await loadBankItemsByIds(sessionFieldId, smart.retakeQuestionIds);
      if (items.length < Math.min(limit, smart.retakeQuestionIds.length)) {
        return NextResponse.json(
          {
            error: "Could not reload your last exam. Start a new exam instead.",
            code: "RETAKE_UNAVAILABLE",
          },
          { status: 503 }
        );
      }
      const retakeLimit = Math.min(limit, items.length);
      clientPayload = preparedTimedExamItemsForClient(
        sessionFieldId,
        sessionFieldId,
        orderForSession(items),
        retakeLimit,
        { shuffleSeed: optionShuffleSeed, sessionId }
      );
      assembleSource = "retake";
    } else if (!clientPayload) {
      const sampleCount = resolveExamBankSampleCount(sessionFieldId, limit, true);
      const assembled = await assembleTimedExamSessionItems({
        fieldId: sessionFieldId,
        field: sessionFieldId,
        limit,
        focusAreas,
        sampleCount,
        excludeQuestionIds: smart.excludeQuestionIds,
        sessionId,
        nclexExamMode: sessionConfig.nclexExamMode === true,
        nclexCaseShape: sessionConfig.nclexCaseShape === true,
      });

      if (!assembled || assembled.unavailable || assembled.items.length < limit) {
        logComposeUnavailable(limit, assembled?.unavailable);
        return NextResponse.json(
          {
            error: `Could not compose a ${limit}-question exam aligned to the board blueprint. Try again shortly.`,
            code: "EXAM_SESSION_UNAVAILABLE",
          },
          { status: 503 }
        );
      }

      clientPayload = preparedTimedExamItemsForClient(
        sessionFieldId,
        sessionFieldId,
        orderForSession(assembled.items),
        limit,
        { shuffleSeed: optionShuffleSeed, sessionId }
      );
      assembleSource = assembled.source;
      excludeSeenApplied = Boolean(assembled.excludeSeenApplied);
    }

    const servedCount = Math.min(clientPayload.questions.length, sessionConfig.questionCount);
    const servedQuestions = clientPayload.questions.slice(0, servedCount);
    const servedBankItemIds = clientPayload.bankItemIds.slice(0, servedCount);
    const storedBankItemIds = clientPayload.canonicalBankItemIds.slice(0, servedCount);
    const syncedConfig = syncSessionConfigQuestionCount(
      { ...sessionConfig, optionShuffleSeed },
      examSlug,
      servedQuestions.length,
      sessionFieldId
    );
    const storedConfig =
      sessionConfig.nclexCat && sessionConfig.timed
        ? { ...syncedConfig, timeLimitSec: sessionConfig.timeLimitSec }
        : syncedConfig;

    const titleSuffix =
      launchMode === "focus_weak"
        ? " · Weak Areas"
        : launchMode === "retake_last"
          ? " · Retake"
          : launchMode === "continue_learning"
            ? " · Continue"
            : "";
    const activeForms =
      exactForm && explicitPreset != null
        ? await listActivePresetForms(examSlug, sessionFieldId)
        : [];
    const title =
      exactForm && explicitPreset != null
        ? studentPracticeExamTitle(
            practiceExamBoardLabel(examSlug, sessionFieldId),
            practiceExamDisplayIndex(
              activeForms.map((form) => form.examNumber),
              exactForm.examNumber
            )
          )
        : `${sessionTitle}${titleSuffix}`;

    const storedSessionId = await createExamInstance(premium.userId, examSlug, {
      id: sessionId,
      questionCount: servedQuestions.length,
      timeLimitSec: storedConfig.timed ? storedConfig.timeLimitSec : null,
      fieldId: sessionFieldId,
      title,
      sessionConfig: storedConfig,
      prefetchedQuestionIds: storedBankItemIds,
      assembleSource,
      launchMode,
      focusAreas,
      excludeSeenApplied,
      retakeOfSessionId: smart.retakeOfSessionId ?? undefined,
      ...(exactForm
        ? {
            presetFormId: presetFormId(examSlug, exactForm.examNumber),
            presetExamNumber: exactForm.examNumber,
          }
        : {}),
    });

    // An empty sitting from a few seconds ago is a retry, not a second exam.
    try {
      await abandonUnansweredInProgressSessions(premium.userId, examSlug, storedSessionId);
    } catch (error) {
      console.error(
        "[full-exam] could not close the previous empty session:",
        error instanceof Error ? error.message : error
      );
    }

    void touchExamStudied(premium.userId);
    const usageCharge = fullExamUsageCharge({
      plan: usageCheck.plan,
      nclexCat: serve.billAnswered,
      prefetchedCount: servedQuestions.length,
      answeredCount: 0,
    });
    if (usageCharge > 0) {
      void recordStudyQuestionsServed(
        premium.userId,
        usageCharge,
        "exam_session",
        usageCheck.plan
      );
    }

    return NextResponse.json({
      sessionId: storedSessionId,
      redirectUrl: fullExamSessionHref(examSlug, storedSessionId),
      config: storedConfig,
      questions: servedQuestions,
      bankItemIds: servedBankItemIds,
      requested: servedQuestions.length,
      launchMode,
    });
  } catch (e) {
    const dbResponse = respondDbUnavailable(e);
    if (dbResponse) return dbResponse;
    const message = e instanceof Error ? e.message : "Could not start exam";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
