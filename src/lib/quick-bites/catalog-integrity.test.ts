import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  QUICK_BITE_EPISODES,
  quickBiteCaptionsPath,
  quickBitePoster,
  quickBiteVideoPath,
  type QuickBiteEpisode,
} from "@/lib/quick-bites/catalog";
import {
  FNP_QUICK_BITE_EPISODES,
  FNP_QUICK_BITES_MEDIA_VERSION,
  fnpQuickBiteCaptionsPath,
  fnpQuickBitePoster,
  fnpQuickBiteVideoPath,
} from "@/lib/quick-bites/fnp-catalog";
import {
  PANCE_QUICK_BITE_EPISODES,
  PANCE_QUICK_BITES_MEDIA_VERSION,
  panceQuickBiteCaptionsPath,
  panceQuickBitePoster,
  panceQuickBiteVideoPath,
} from "@/lib/quick-bites/pance-catalog";
import {
  OPEN_PT_QUICK_BITE_SLUG,
  PT_QUICK_BITE_EPISODES,
  PT_QUICK_BITES_MEDIA_VERSION,
  PT_QUICK_BITES_MEDIA_VERSION_V2,
  ptQuickBiteCaptionsPath,
  ptQuickBitePoster,
  ptQuickBiteVideoPath,
} from "@/lib/quick-bites/pt-catalog";
import { getPtQuickBiteQuiz } from "@/lib/quick-bites/pt-quiz-data";
import {
  PHARMACY_QUICK_BITE_EPISODES,
  pharmacyQuickBiteCaptionsPath,
  pharmacyQuickBitePoster,
  pharmacyQuickBiteVideoPath,
} from "@/lib/quick-bites/pharmacy-catalog";
import {
  USMLE_VIDEO_QUICK_BITE_EPISODES,
  USMLE_VIDEO_QUICK_BITES_MEDIA_VERSION,
  USMLE_VIDEO_WAVE2_MEDIA_VERSION,
  USMLE_VIDEO_WAVE3_MEDIA_VERSION,
  USMLE_VIDEO_WAVE4_MEDIA_VERSION,
  usmleVideoQuickBiteCaptionsPath,
  usmleVideoQuickBitePoster,
  usmleVideoQuickBiteVideoPath,
} from "@/lib/quick-bites/usmle-video-catalog";

type QuizFile = {
  episode: string;
  video: string;
  questions: { stem: string; videoTimestamp: string }[];
};

function normalizeStem(stem: string): string {
  return stem
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function duplicates(values: string[]): string[] {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) dupes.add(value);
    seen.add(value);
  }
  return [...dupes];
}

function readQuizzes(dir: string): QuizFile[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => JSON.parse(readFileSync(path.join(dir, name), "utf8")) as QuizFile);
}

function assertContinuousUniqueCatalog(
  episodes: readonly QuickBiteEpisode[],
  videoPath: (slug: string) => string,
  captionsPath: (slug: string) => string,
  poster: (slug: string) => { webp: string; jpg: string }
) {
  expect(duplicates(episodes.map((episode) => episode.slug))).toEqual([]);
  expect(duplicates(episodes.map((episode) => episode.title))).toEqual([]);
  const videos = episodes.map((episode) => videoPath(episode.slug));
  const captions = episodes.map((episode) => captionsPath(episode.slug));
  expect(duplicates(videos)).toEqual([]);
  expect(duplicates(captions)).toEqual([]);
  expect(duplicates([...videos, ...captions])).toEqual([]);
  const posters = episodes.flatMap((episode) => [poster(episode.slug).webp, poster(episode.slug).jpg]);
  expect(duplicates(posters)).toEqual([]);
  expect(episodes.map((episode) => episode.number)).toEqual(episodes.map((_, index) => index + 1));
}

describe("Quick Bites catalog integrity", () => {
  it("rejects duplicate slugs, titles, or media paths and broken numbering in each series", () => {
    assertContinuousUniqueCatalog(
      QUICK_BITE_EPISODES,
      quickBiteVideoPath,
      quickBiteCaptionsPath,
      quickBitePoster
    );
    assertContinuousUniqueCatalog(
      PHARMACY_QUICK_BITE_EPISODES,
      pharmacyQuickBiteVideoPath,
      pharmacyQuickBiteCaptionsPath,
      pharmacyQuickBitePoster
    );
    assertContinuousUniqueCatalog(
      FNP_QUICK_BITE_EPISODES,
      fnpQuickBiteVideoPath,
      fnpQuickBiteCaptionsPath,
      fnpQuickBitePoster
    );
    assertContinuousUniqueCatalog(
      PANCE_QUICK_BITE_EPISODES,
      panceQuickBiteVideoPath,
      panceQuickBiteCaptionsPath,
      panceQuickBitePoster
    );
    expect(fnpQuickBiteVideoPath(FNP_QUICK_BITE_EPISODES[0]!.slug)).toBe(
      `quick-bites-fnp/${FNP_QUICK_BITES_MEDIA_VERSION}/${FNP_QUICK_BITE_EPISODES[0]!.slug}-web.mp4`
    );
    expect(panceQuickBiteVideoPath(PANCE_QUICK_BITE_EPISODES[0]!.slug)).toBe(
      `quick-bites-pance/${PANCE_QUICK_BITES_MEDIA_VERSION}/${PANCE_QUICK_BITE_EPISODES[0]!.slug}-web.mp4`
    );
    expect(duplicates(PT_QUICK_BITE_EPISODES.map((episode) => episode.slug))).toEqual([]);
    expect(duplicates(PT_QUICK_BITE_EPISODES.map((episode) => episode.title))).toEqual([]);
    expect(PT_QUICK_BITE_EPISODES.map((episode) => episode.number)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
    ]);
    expect(PT_QUICK_BITE_EPISODES).toHaveLength(24);
    expect(OPEN_PT_QUICK_BITE_SLUG).toBe("quick-bites-pt-ep01-rotator-cuff");
    const v2Slugs = new Set([
      "quick-bites-pt-ep02-acl",
      "quick-bites-pt-ep04-stroke-rehab",
      "quick-bites-pt-ep06-vitals-exercise-termination",
      "quick-bites-pt-ep19-falls-prevention",
    ]);
    for (const episode of PT_QUICK_BITE_EPISODES) {
      const version = v2Slugs.has(episode.slug)
        ? PT_QUICK_BITES_MEDIA_VERSION_V2
        : PT_QUICK_BITES_MEDIA_VERSION;
      expect(episode.mediaVersion, episode.slug).toBe(version);
      expect(ptQuickBiteVideoPath(episode.slug)).toBe(
        `quick-bites-pt/${version}/${episode.slug}-web.mp4`
      );
      expect(ptQuickBiteCaptionsPath(episode.slug)).toBe(
        `quick-bites-pt/${version}/${episode.slug}.vtt`
      );
    }
    expect(
      PT_QUICK_BITE_EPISODES.filter((episode) => episode.mediaVersion === PT_QUICK_BITES_MEDIA_VERSION)
    ).toHaveLength(20);
    assertContinuousUniqueCatalog(
      USMLE_VIDEO_QUICK_BITE_EPISODES,
      usmleVideoQuickBiteVideoPath,
      usmleVideoQuickBiteCaptionsPath,
      usmleVideoQuickBitePoster
    );
    expect(usmleVideoQuickBiteVideoPath(USMLE_VIDEO_QUICK_BITE_EPISODES[0]!.slug)).toBe(
      `quick-bites-usmle/${USMLE_VIDEO_QUICK_BITES_MEDIA_VERSION}/${USMLE_VIDEO_QUICK_BITE_EPISODES[0]!.slug}-web.mp4`
    );
    expect(USMLE_VIDEO_QUICK_BITE_EPISODES).toHaveLength(53);
    expect(USMLE_VIDEO_QUICK_BITE_EPISODES.filter((episode) => episode.held)).toEqual([]);
    expect(usmleVideoQuickBiteVideoPath("quick-bites-usmle-ep30-safety-ethics-practice")).toBe(
      `quick-bites-usmle/${USMLE_VIDEO_WAVE3_MEDIA_VERSION}/quick-bites-usmle-ep30-safety-ethics-practice-web.mp4`
    );
    expect(usmleVideoQuickBiteVideoPath("quick-bites-usmle-ep31-fever-too-young")).toBe(
      `quick-bites-usmle/${USMLE_VIDEO_WAVE4_MEDIA_VERSION}/quick-bites-usmle-ep31-fever-too-young-web.mp4`
    );
    expect(usmleVideoQuickBiteVideoPath("quick-bites-usmle-ep20-acs-afib")).toBe(
      `quick-bites-usmle/${USMLE_VIDEO_WAVE2_MEDIA_VERSION}/quick-bites-usmle-ep20-acs-afib-web.mp4`
    );
    expect(PHARMACY_QUICK_BITE_EPISODES.at(-1)?.slug).toBe("quick-bites-pharm-bonus-exam-format");
    expect(PHARMACY_QUICK_BITE_EPISODES.filter((episode) => episode.slug.includes("ep07"))).toHaveLength(1);
    expect(pharmacyQuickBiteVideoPath("quick-bites-pharm-ep07-insulin")).toBe(
      "quick-bites-pharmacy/v3-20261212/quick-bites-pharm-ep07-insulin-web.mp4"
    );
  });

  it("points the Dec 12 re-renders at their own media versions", () => {
    const panceEp04 = PANCE_QUICK_BITE_EPISODES.find(
      (episode) => episode.slug === "quick-bites-pance-ep04-airways-lung-circulation"
    )!;
    expect(panceEp04).toMatchObject({ mediaVersion: "v2-20261212", duration: "4:19" });
    expect(panceQuickBiteVideoPath(panceEp04.slug)).toBe(
      "quick-bites-pance/v2-20261212/quick-bites-pance-ep04-airways-lung-circulation-web.mp4"
    );
    expect(panceQuickBiteCaptionsPath(panceEp04.slug)).toBe(
      "quick-bites-pance/v2-20261212/quick-bites-pance-ep04-airways-lung-circulation.vtt"
    );

    const panceEp17 = PANCE_QUICK_BITE_EPISODES.find(
      (episode) => episode.slug === "quick-bites-pance-ep17-heme"
    )!;
    expect(panceEp17).toMatchObject({ mediaVersion: "v2-20261212", duration: "4:04" });
    expect(panceQuickBiteVideoPath(panceEp17.slug)).toBe(
      "quick-bites-pance/v2-20261212/quick-bites-pance-ep17-heme-web.mp4"
    );
    expect(panceQuickBiteCaptionsPath(panceEp17.slug)).toBe(
      "quick-bites-pance/v2-20261212/quick-bites-pance-ep17-heme.vtt"
    );
    expect(
      PANCE_QUICK_BITE_EPISODES.filter((episode) => episode.mediaVersion !== PANCE_QUICK_BITES_MEDIA_VERSION).map(
        (episode) => episode.slug
      )
    ).toEqual(["quick-bites-pance-ep04-airways-lung-circulation", "quick-bites-pance-ep17-heme"]);

    const fnpEp04 = FNP_QUICK_BITE_EPISODES.find((episode) => episode.slug === "quick-bites-fnp-ep04-breathing")!;
    expect(fnpEp04).toMatchObject({ mediaVersion: "v2-20261212", duration: "4:01" });
    expect(fnpQuickBiteVideoPath(fnpEp04.slug)).toBe(
      "quick-bites-fnp/v2-20261212/quick-bites-fnp-ep04-breathing-web.mp4"
    );
    expect(fnpQuickBiteCaptionsPath(fnpEp04.slug)).toBe(
      "quick-bites-fnp/v2-20261212/quick-bites-fnp-ep04-breathing.vtt"
    );
    expect(
      FNP_QUICK_BITE_EPISODES.filter((episode) => episode.mediaVersion !== FNP_QUICK_BITES_MEDIA_VERSION).map(
        (episode) => episode.slug
      )
    ).toEqual(["quick-bites-fnp-ep04-breathing"]);

    const usmleEp22 = USMLE_VIDEO_QUICK_BITE_EPISODES.find(
      (episode) => episode.slug === "quick-bites-usmle-ep22-gram-positive-hepatitis"
    )!;
    expect(usmleEp22).toMatchObject({ mediaVersion: "v5-20261212", duration: "3:33" });
    expect(usmleVideoQuickBiteVideoPath(usmleEp22.slug)).toBe(
      "quick-bites-usmle/v5-20261212/quick-bites-usmle-ep22-gram-positive-hepatitis-web.mp4"
    );
    expect(usmleVideoQuickBiteCaptionsPath(usmleEp22.slug)).toBe(
      "quick-bites-usmle/v5-20261212/quick-bites-usmle-ep22-gram-positive-hepatitis.vtt"
    );
    expect(
      USMLE_VIDEO_QUICK_BITE_EPISODES.find(
        (episode) => episode.slug === "quick-bites-usmle-ep21-glucose-calcium-cortisol"
      )?.mediaVersion
    ).toBe(USMLE_VIDEO_WAVE3_MEDIA_VERSION);
    expect(
      USMLE_VIDEO_QUICK_BITE_EPISODES.find(
        (episode) => episode.slug === "quick-bites-usmle-ep23-do-not-wait-until-morning"
      )?.mediaVersion
    ).toBe(USMLE_VIDEO_WAVE3_MEDIA_VERSION);
  });

  it("gives every episode one quiz file and one poster pair, with no repeated stems in a series", () => {
    const root = path.join(process.cwd(), "src/lib/quick-bites");
    const nursingQuizzes = readQuizzes(path.join(root, "quizzes"));
    const pharmacyQuizzes = readQuizzes(path.join(root, "quizzes-pharmacy"));
    const fnpQuizzes = readQuizzes(path.join(root, "quizzes-fnp"));
    const panceQuizzes = readQuizzes(path.join(root, "quizzes-pance"));
    const ptQuizzes = readQuizzes(path.join(root, "quizzes-pt"));
    const usmleQuizzes = readQuizzes(path.join(root, "quizzes-usmle"));
    const nursingSlugs = nursingQuizzes.map((quiz) => `quick-bites-${quiz.episode}`);
    const pharmacySlugs = pharmacyQuizzes.map((quiz) => quiz.video.replace(/-web\.mp4$/, ""));
    const fnpSlugs = fnpQuizzes.map((quiz) => quiz.video.replace(/-web\.mp4$/, ""));
    const panceSlugs = panceQuizzes.map((quiz) => quiz.video.replace(/-web\.mp4$/, ""));
    const ptSlugs = ptQuizzes.map((quiz) => quiz.video.replace(/-web\.mp4$/, ""));
    const usmleSlugs = usmleQuizzes.map((quiz) => quiz.video.replace(/-web\.mp4$/, ""));
    expect(duplicates(nursingSlugs)).toEqual([]);
    expect(duplicates(pharmacySlugs)).toEqual([]);
    expect(duplicates(fnpSlugs)).toEqual([]);
    expect(duplicates(panceSlugs)).toEqual([]);
    expect(duplicates(ptSlugs)).toEqual([]);
    expect(nursingSlugs.sort()).toEqual(QUICK_BITE_EPISODES.map((episode) => episode.slug).sort());
    expect(pharmacySlugs.sort()).toEqual(PHARMACY_QUICK_BITE_EPISODES.map((episode) => episode.slug).sort());
    expect(fnpSlugs.sort()).toEqual(FNP_QUICK_BITE_EPISODES.map((episode) => episode.slug).sort());
    expect(panceSlugs.sort()).toEqual(PANCE_QUICK_BITE_EPISODES.map((episode) => episode.slug).sort());
    expect(ptSlugs.sort()).toEqual(PT_QUICK_BITE_EPISODES.map((episode) => episode.slug).sort());
    expect(duplicates(usmleSlugs)).toEqual([]);
    expect(usmleSlugs.sort()).toEqual(
      USMLE_VIDEO_QUICK_BITE_EPISODES.map((episode) => episode.slug).sort()
    );

    for (const [quizzes, label] of [
      [nursingQuizzes, "nursing"],
      [pharmacyQuizzes, "pharmacy"],
      [fnpQuizzes, "fnp"],
      [panceQuizzes, "pance"],
      [ptQuizzes, "pt"],
    ] as const) {
      const stems = quizzes.flatMap((quiz) => quiz.questions.map((question) => normalizeStem(question.stem)));
      expect(duplicates(stems), label).toEqual([]);
    }

    for (const quiz of usmleQuizzes) {
      const stems = quiz.questions.map((question) => normalizeStem(question.stem));
      expect(duplicates(stems), quiz.episode).toEqual([]);
      expect(quiz.questions).toHaveLength(10);
    }

    for (const [dir, episodes, posterFor] of [
      ["public/quick-bites", QUICK_BITE_EPISODES, quickBitePoster],
      ["public/quick-bites-pharmacy", PHARMACY_QUICK_BITE_EPISODES, pharmacyQuickBitePoster],
      ["public/quick-bites-fnp", FNP_QUICK_BITE_EPISODES, fnpQuickBitePoster],
      ["public/quick-bites-pance", PANCE_QUICK_BITE_EPISODES, panceQuickBitePoster],
      ["public/quick-bites-pt", PT_QUICK_BITE_EPISODES, ptQuickBitePoster],
      ["public/quick-bites-usmle", USMLE_VIDEO_QUICK_BITE_EPISODES, usmleVideoQuickBitePoster],
    ] as const) {
      const onDisk = readdirSync(dir).filter((name) => name.includes("-poster."));
      const expected = episodes.flatMap((episode) => {
        const posters = posterFor(episode.slug);
        return [path.basename(posters.webp), path.basename(posters.jpg)];
      });
      expect(duplicates(onDisk)).toEqual([]);
      expect(onDisk.sort()).toEqual([...expected].sort());
      for (const name of expected) expect(existsSync(path.join(dir, name))).toBe(true);
    }
  });

  it("rejects placeholder PT quiz timestamps and keeps the loader's video suffix", () => {
    const dir = path.join(process.cwd(), "src/lib/quick-bites/quizzes-pt");
    const files = readdirSync(dir).filter((name) => name.endsWith(".json"));
    expect(files).toHaveLength(24);
    const placeholders: string[] = [];
    for (const name of files) {
      const rawText = readFileSync(path.join(dir, name), "utf8");
      if (/set from captions|placeholder|coming soon/i.test(rawText)) {
        placeholders.push(name);
      }
      const quiz = JSON.parse(rawText) as QuizFile;
      expect(typeof quiz.episode, name).toBe("string");
      expect(quiz.video.endsWith("-web.mp4"), quiz.video).toBe(true);
      const slug = quiz.video.replace(/-web\.mp4$/, "");
      expect(getPtQuickBiteQuiz(slug)?.questions).toHaveLength(10);
      for (const question of quiz.questions) {
        expect(question.videoTimestamp, `${name} ${question.stem}`).toMatch(/^\d{1,2}:[0-5]\d$/);
      }
    }
    expect(placeholders).toEqual([]);
  });
});
