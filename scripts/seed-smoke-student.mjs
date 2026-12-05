#!/usr/bin/env node
/**
 * Idempotent student used by the signed-in smoke test.
 *
 * The email must be an @anyexameasy.test address. Role is always "user".
 * Question rows are inserted only when SMOKE_SEED_QUESTIONS=1, and never
 * into the production database.
 *
 * Production (Ryan, once), from a shell whose DATABASE_URL is production:
 *   SMOKE_SEED_PRODUCTION=1 \
 *   SMOKE_STUDENT_EMAIL=smoke-student@anyexameasy.test \
 *   SMOKE_STUDENT_PASSWORD='<value stored as the SMOKE_STUDENT_PASSWORD secret>' \
 *   npm run db:seed-smoke-student
 */
import { PrismaClient } from "@prisma/client";
import { EXAM_CATALOG } from "../src/lib/edtech/exams.ts";
import { hashPassword, passwordCredentialFields } from "../src/lib/password-hash.ts";
import { isProductionDatabaseHost } from "./prisma-env.mjs";

const CI_PUBLIC_PASSWORD = "ci-smoke-student-password";
const EMAIL_SUFFIX = "@anyexameasy.test";
/** Mixed untimed smoke sessions request 25. Each board's seed must fill that. */
const MIXED_SESSION_SIZE = 25;
const TOPIC_SESSION_SIZE = 5;

const SMOKE_SUBJECTS = [
  {
    slug: "nclex",
    fieldId: "nursing",
    subjectId: process.env.SMOKE_SUBJECT_NCLEX ?? "pharmacology-nursing",
  },
  {
    slug: "naplex",
    fieldId: "pharmacy",
    subjectId: process.env.SMOKE_SUBJECT_NAPLEX ?? "pharmaceutics",
  },
  {
    slug: "pance",
    fieldId: "pance",
    subjectId: process.env.SMOKE_SUBJECT_PANCE ?? "cardiovascular",
  },
  {
    slug: "aanp-fnp",
    fieldId: "aanp-fnp",
    subjectId: process.env.SMOKE_SUBJECT_FNP ?? "assess",
  },
];

const email = (process.env.SMOKE_STUDENT_EMAIL ?? "smoke-student@anyexameasy.test")
  .trim()
  .toLowerCase();
const password = process.env.SMOKE_STUDENT_PASSWORD ?? "";
const databaseUrl = process.env.DATABASE_URL ?? "";
const productionHost = isProductionDatabaseHost(databaseUrl);
const seedQuestions = process.env.SMOKE_SEED_QUESTIONS === "1";

function daysFromNow(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!email.endsWith(EMAIL_SUFFIX)) {
  fail(`Smoke student email must end with ${EMAIL_SUFFIX}. Refusing ${email}.`);
}
if (!password) {
  fail("Set SMOKE_STUDENT_PASSWORD. This script does not invent a password.");
}
if (productionHost && process.env.SMOKE_SEED_PRODUCTION !== "1") {
  fail(
    "DATABASE_URL is the production database. Re-run with SMOKE_SEED_PRODUCTION=1 to create the smoke student there."
  );
}
if (productionHost && password === CI_PUBLIC_PASSWORD) {
  fail("Refusing to store the public CI password on the production database.");
}
if (productionHost && seedQuestions) {
  fail("Refusing to insert smoke questions into the production database.");
}

const prisma = new PrismaClient();

async function ensureBoardExams() {
  for (const exam of Object.values(EXAM_CATALOG)) {
    await prisma.boardExam.upsert({
      where: { slug: exam.slug },
      create: {
        slug: exam.slug,
        name: exam.name,
        shortName: exam.shortName,
        fieldId: exam.fieldId,
        description: exam.description,
        simulatedDurationMin: exam.simulatedDurationMin,
        simulatedQuestionCount: exam.simulatedQuestionCount,
      },
      update: {
        name: exam.name,
        shortName: exam.shortName,
        fieldId: exam.fieldId,
        description: exam.description,
        simulatedDurationMin: exam.simulatedDurationMin,
        simulatedQuestionCount: exam.simulatedQuestionCount,
      },
    });
  }
}

async function upsertStudent() {
  const credentialFields = passwordCredentialFields(await hashPassword(password));
  const subscription = {
    status: "active",
    planTier: "pro",
    planInterval: "yearly",
    purchaseType: "subscription",
    trialEndsAt: null,
    currentPeriodEnd: daysFromNow(365),
    compAccessUntil: daysFromNow(365),
    stripeCustomerId: null,
    stripeSubscriptionId: null,
  };
  const tourMetadata = JSON.stringify({
    tours: {
      "firstLogin.v1": {
        status: "skipped",
        step: 0,
        at: "2026-01-01T00:00:00.000Z",
        device: "mobile",
      },
    },
  });

  const existing = await prisma.user.findUnique({ where: { email } });
  const user = existing
    ? await prisma.user.update({
        where: { email },
        data: {
          name: "Smoke Student",
          role: "user",
          accountStatus: "active",
          emailVerified: existing.emailVerified ?? new Date(),
          ...credentialFields,
        },
      })
    : await prisma.user.create({
        data: {
          email,
          name: "Smoke Student",
          role: "user",
          accountStatus: "active",
          emailVerified: new Date(),
          dateOfBirth: new Date("1995-06-15"),
          ...credentialFields,
        },
      });

  await prisma.subscription.upsert({
    where: { userId: user.id },
    create: { userId: user.id, ...subscription },
    update: subscription,
  });
  await prisma.userPreference.upsert({
    where: { userId: user.id },
    create: { userId: user.id, metadata: tourMetadata },
    update: { metadata: tourMetadata },
  });
  await prisma.userExamPreference.upsert({
    where: { userId: user.id },
    create: { userId: user.id, examSlug: "nclex", lastStudiedAt: new Date() },
    update: { examSlug: "nclex", lastStudiedAt: new Date() },
  });
  await prisma.userSession.deleteMany({ where: { userId: user.id } });
  console.log(`Smoke student ready: ${email} (role user)`);
}

function serveReadyPool(filterBankItemsForServe, rows, fieldId) {
  return filterBankItemsForServe(
    fieldId,
    rows.map((row) => ({ ...row.item, subjectId: row.subjectId }))
  );
}

async function seedServeReadyQuestions() {
  const { collectSeedQuestionRows } = await import("../src/lib/question-bank-seed.ts");
  const { filterBankItemsForServe } = await import("../src/lib/exam-prep/prepare-bank-session.ts");
  const { smokeNclexFixtureItems } = await import("../src/lib/exam-prep/smoke-nclex-fixtures.ts");
  const { rowToCreateData } = await import("../src/lib/sync-question-bank.ts");

  const catalog = collectSeedQuestionRows();
  for (const board of SMOKE_SUBJECTS) {
    const fieldRows = catalog.filter((row) => row.fieldId === board.fieldId);
    const preferred = fieldRows.filter((row) => row.subjectId === board.subjectId);
    const others = fieldRows.filter((row) => row.subjectId !== board.subjectId);
    const catalogReady = [
      ...serveReadyPool(filterBankItemsForServe, preferred, board.fieldId),
      ...serveReadyPool(filterBankItemsForServe, others, board.fieldId),
    ];
    // The NCLEX format=all step launches 25 questions in pharmacology-nursing
    // itself, so those fixtures come first and are not crowded out by the
    // one serve-ready catalog item in another nursing subject.
    const ready =
      board.fieldId === "nursing"
        ? [
            ...filterBankItemsForServe("nursing", smokeNclexFixtureItems(MIXED_SESSION_SIZE)),
            ...catalogReady,
          ]
        : catalogReady;
    const optional = (process.env.SMOKE_SKIP_SESSION ?? "")
      .split(",")
      .map((slug) => slug.trim())
      .includes(board.slug);
    const subjectMinimum = board.fieldId === "nursing" ? MIXED_SESSION_SIZE : TOPIC_SESSION_SIZE;
    const onSubject = ready.filter((item) => item.subjectId === board.subjectId).length;
    if (ready.length < MIXED_SESSION_SIZE || onSubject < subjectMinimum) {
      if (optional) {
        console.log(
          `Smoke questions skipped for ${board.slug}: ${ready.length} serve-ready ${board.fieldId} items, ${onSubject} in ${board.subjectId}.`
        );
        continue;
      }
      fail(
        `Need ${MIXED_SESSION_SIZE} serve-ready ${board.fieldId} items (${onSubject} in ${board.subjectId}) for the mixed smoke session. Found ${ready.length}.`
      );
    }
    const chosen = ready.slice(0, MIXED_SESSION_SIZE);
    for (const item of chosen) {
      const subjectId = item.subjectId || board.subjectId;
      const data = {
        ...rowToCreateData(board.fieldId, subjectId, item, "seed"),
        qaPassed: true,
        active: true,
      };
      await prisma.questionBankItem.upsert({
        where: { contentHash: data.contentHash },
        create: data,
        update: data,
      });
    }
    console.log(
      `Smoke questions: ${chosen.length} ${board.fieldId} (${chosen.filter((item) => item.subjectId === board.subjectId).length} in ${board.subjectId})`
    );
  }
}

try {
  await ensureBoardExams();
  await upsertStudent();
  if (seedQuestions) await seedServeReadyQuestions();
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
} finally {
  await prisma.$disconnect();
}
