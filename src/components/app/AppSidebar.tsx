"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo } from "react";
import { usePrefetchHrefs } from "@/lib/navigation/use-prefetch-hrefs";
import {
  BarChart3,
  Bone,
  BookMarked,
  Clapperboard,
  Clock,
  Layers,
  LayoutGrid,
  Lock,
  PenLine,
  RefreshCw,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { SubscribeToContinueHint } from "@/components/app/SubscribeToContinueHint";
import { GlobalExamSwitcher } from "@/components/navigation/GlobalExamSwitcher";
import { useUserAccess } from "@/lib/client/use-user-access";
import { useAppPreferences } from "@/lib/client/use-app-preferences";
import { hasClinicalStudyTools } from "@/lib/edtech/exam-content-scope";
import { anatomyHref, questionBankHref } from "@/lib/edtech/practice-links-core";
import { STUDY_NAV_COLOR } from "@/lib/layout/nav-motion";
import { isExamPracticeLockedRoute } from "@/lib/navigation/app-shell";
import { STUDY_GUIDE_EXAMS } from "@/lib/nclex-study-guide/guide-registry";
import { isUsmleStudyGuidePublic } from "@/lib/nclex-study-guide/usmle-guide-flags";
import { QUICK_BITE_BOARDS, QUICK_BITE_EXAMS } from "@/lib/quick-bites/boards";
import { isUsmleQuickBitesPublic, USMLE_QUICK_BITES_PATH } from "@/lib/quick-bites/usmle-flags";
import { isUsmleVideoQuickBitesPublic } from "@/lib/quick-bites/usmle-video-flags";
import { ROUTES, fullExamHref } from "@/lib/routes";
import { publicGuidePathForExam } from "@/lib/study-guides/public-catalog";
import { STUDY_FEEDS } from "@/lib/study-feed/catalog";
import { isUsmleStudyFeedPublic, USMLE_FEED_PATH } from "@/lib/study-feed/usmle-feed";
import type { ExamSlug } from "@/types/edtech";
import { cn } from "@/lib/utils";

type NavItem = {
  id: string;
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  clinicalOnly?: boolean;
  /**
   * Exams whose learners see this item. Omit to show for every exam.
   * A list rather than a boolean so a feature can launch per exam — the
   * study guide now ships for both NCLEX and NAPLEX.
   */
  exams?: readonly string[];
};

type NavSection = {
  id: string;
  label: string | null;
  items: NavItem[];
};

const NAV_SECTIONS: NavSection[] = [
  {
    id: "primary",
    label: null,
    items: [
      {
        id: "dashboard",
        href: ROUTES.dashboard,
        label: "Dashboard",
        icon: SlidersHorizontal,
        exact: true,
      },
      {
        id: "question-bank",
        href: "__question_bank__",
        label: "Question Bank",
        icon: PenLine,
      },
    ],
  },
  {
    id: "study-tools",
    label: "Study Tools",
    items: [
      {
        id: "study-guide",
        href: "__study_guide__",
        label: "Study Guide",
        icon: BookMarked,
        exams: STUDY_GUIDE_EXAMS,
      },
      ...(isUsmleStudyGuidePublic()
        ? [
            {
              id: "usmle-study-guide",
              href: "/usmle-study-guide",
              label: "Study Guide",
              icon: BookMarked,
              exams: ["usmle" as const],
            },
          ]
        : []),
      ...QUICK_BITE_EXAMS.filter(
        (exam) => exam !== "usmle" || isUsmleVideoQuickBitesPublic()
      ).map((exam) => {
        const board = QUICK_BITE_BOARDS[exam];
        return {
          id: board.navId,
          href: board.route,
          label: board.navLabel,
          icon: Clapperboard,
          exams: [board.exam],
        };
      }),
      ...(isUsmleQuickBitesPublic()
        ? [
            {
              id: "usmle-quick-bites",
              href: USMLE_QUICK_BITES_PATH,
              label: "Rapid Review Cards",
              icon: Clapperboard,
              exams: ["usmle" as const],
            },
          ]
        : []),
      {
        id: "pance-feed",
        href: STUDY_FEEDS.pance.href,
        label: STUDY_FEEDS.pance.label,
        icon: Layers,
        exams: ["pance"],
      },
      {
        id: "npte-pt-feed",
        href: STUDY_FEEDS["npte-pt"].href,
        label: STUDY_FEEDS["npte-pt"].label,
        icon: Layers,
        exams: ["npte-pt"],
      },
      {
        id: "nclex-feed",
        href: STUDY_FEEDS.nclex.href,
        label: STUDY_FEEDS.nclex.label,
        icon: Layers,
        exams: ["nclex"],
      },
      {
        id: "naplex-feed",
        href: STUDY_FEEDS.naplex.href,
        label: STUDY_FEEDS.naplex.label,
        icon: Layers,
        exams: ["naplex"],
      },
      {
        id: "fnp-feed",
        href: STUDY_FEEDS["aanp-fnp"].href,
        label: STUDY_FEEDS["aanp-fnp"].label,
        icon: Layers,
        exams: ["aanp-fnp"],
      },
      ...(isUsmleStudyFeedPublic()
        ? [
            {
              id: "usmle-feed",
              href: USMLE_FEED_PATH,
              label: "USMLE Feed",
              icon: Layers,
              exams: ["usmle"],
            },
          ]
        : []),
    ],
  },
  {
    id: "clinical",
    label: "Clinical",
    items: [
      {
        id: "anatomy",
        href: "__anatomy__",
        label: "Anatomy Explorer",
        icon: Bone,
        clinicalOnly: true,
      },
      {
        id: "top-500",
        href: ROUTES.drugs300,
        label: "Top 500 Drugs",
        icon: RefreshCw,
        clinicalOnly: true,
      },
    ],
  },
  {
    id: "practice",
    label: "Practice",
    items: [
      { id: "full-exam", href: "__full_exam__", label: "Full Exam", icon: Clock },
      { id: "analytics", href: ROUTES.analytics, label: "Analytics", icon: BarChart3 },
    ],
  },
];

type Props = {
  embedded?: boolean;
  onNavigate?: () => void;
};

function tourHook(id: string): string | undefined {
  if (id === "question-bank") return "bank";
  if (id === "study-guide") return "study-guide";
  return undefined;
}

function navPath(href: string) {
  return href.split("?")[0]!;
}

function isNavActive(pathname: string, href: string, exact?: boolean) {
  if (href.includes("#")) return false;
  const path = navPath(href);
  if (path.startsWith(`${ROUTES.fullExam}/`)) {
    return pathname === path || pathname.startsWith(`${path}/`);
  }
  return exact ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);
}

function resolveHref(item: NavItem, examSlug: ExamSlug | null | undefined): string {
  if (item.href === "__question_bank__") {
    return examSlug ? questionBankHref(examSlug) : ROUTES.questionBank;
  }
  if (item.href === "__full_exam__") {
    return examSlug ? fullExamHref(examSlug) : ROUTES.fullExam;
  }
  if (item.href === "__anatomy__") {
    return examSlug ? anatomyHref(examSlug) : ROUTES.anatomy;
  }
  if (item.href === "__study_guide__") {
    return (examSlug && publicGuidePathForExam(examSlug)) || publicGuidePathForExam("nclex")!;
  }
  return item.href;
}

function SidebarNavLink({
  item,
  active,
  locked,
  onNavigate,
}: {
  item: Pick<NavItem, "id" | "href" | "label" | "icon">;
  active: boolean;
  locked?: boolean;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;

  if (locked) {
    return (
      <span
        aria-disabled="true"
        title="Subscribe to continue studying"
        data-tour={tourHook(item.id)}
        className={cn(
          "study-nav-link cursor-not-allowed opacity-45",
          "text-[var(--color-ink-muted)]"
        )}
      >
        <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} aria-hidden />
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
        <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden />
      </span>
    );
  }

  return (
    <Link
      href={item.href}
      prefetch
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      data-tour={tourHook(item.id)}
      data-active={active ? "true" : "false"}
      className={cn(
        "study-nav-link",
        STUDY_NAV_COLOR,
        active
          ? "text-[var(--study-accent)]"
          : "text-[var(--color-ink)] hover:bg-[color-mix(in_srgb,var(--color-ink)_4%,transparent)]"
      )}
    >
      <Icon
        className={cn(
          "h-[18px] w-[18px] shrink-0",
          active ? "text-[var(--study-accent)]" : "text-[var(--color-ink-muted)]"
        )}
        strokeWidth={active ? 2 : 1.75}
        aria-hidden
      />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
    </Link>
  );
}

function SidebarSectionLabel({ label }: { label: string }) {
  return (
    <p className="mb-1.5 mt-5 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--color-ink-muted)] first:mt-0">
      {label}
    </p>
  );
}

export function AppSidebar({ embedded = false, onNavigate }: Props) {
  const pathname = usePathname();
  const { examSlug } = useAppPreferences();
  const { hasStudyAccess, hasFreeTierAccess, loading: accessLoading } = useUserAccess();
  const clinical = hasClinicalStudyTools(examSlug);
  const examSwitchLocked = isExamPracticeLockedRoute(pathname);
  const studyLocked = !accessLoading && hasFreeTierAccess && !hasStudyAccess;

  const sections = useMemo(
    () =>
      NAV_SECTIONS.map((section) => ({
        ...section,
        items: section.items
          .filter((item) => {
            if (item.clinicalOnly && !clinical) return false;
            // Without a resolved exam the item cannot be shown to apply, and
            // linking anyway would open a book the learner has no access to.
            if (item.exams && !(examSlug && item.exams.includes(examSlug))) return false;
            return true;
          })
          .map((item) => ({
            ...item,
            href: resolveHref(item, examSlug),
          })),
      })).filter((section) => section.items.length > 0),
    [clinical, examSlug]
  );

  usePrefetchHrefs(sections.flatMap((section) => section.items.map((item) => item.href)));

  return (
    <aside className={cn(embedded ? "block w-full" : "w-60 shrink-0")}>
      {embedded ? (
        <div className="mb-4">
          <GlobalExamSwitcher variant="mobile" onNavigate={onNavigate} />
        </div>
      ) : null}
      <nav
        className={cn(
          "study-nav-panel rounded-2xl px-2.5 py-4",
          embedded ? "static" : "sticky top-[calc(var(--nav-height)+1rem)]"
        )}
        aria-label="Study navigation"
      >
        <div className="mb-5 flex items-center gap-2.5 px-2.5">
          <BrandLogo href={ROUTES.dashboard} variant="nav" className="h-9 w-auto" />
          <Link
            href={ROUTES.dashboard}
            onClick={onNavigate}
            className="truncate text-[15px] font-bold tracking-tight text-[var(--color-ink)]"
          >
            AnyExamEasy
          </Link>
        </div>

        <div className="space-y-0.5">
          {sections.map((section) => (
            <div key={section.id}>
              {section.label ? <SidebarSectionLabel label={section.label} /> : null}
              <ul className="space-y-0.5">
                {section.items.map((item) => (
                  <li key={item.id}>
                    <SidebarNavLink
                      item={item}
                      active={isNavActive(pathname, item.href, item.exact)}
                      locked={studyLocked && item.id !== "dashboard"}
                      onNavigate={onNavigate}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {studyLocked ? (
          <div className="mt-4 rounded-xl border border-dashed border-[var(--color-border)]/80 bg-[var(--color-surface)] px-3 py-2.5">
            <SubscribeToContinueHint />
          </div>
        ) : null}
        {embedded && !examSwitchLocked && !studyLocked ? (
          <Link
            href={`${ROUTES.selectExam}?switch=1`}
            onClick={onNavigate}
            className={cn(
              "study-nav-link mt-3 border border-dashed border-[var(--color-border)]/70 text-[var(--color-ink-muted)]",
              STUDY_NAV_COLOR,
              "hover:border-[var(--color-accent)]/40 hover:bg-[var(--color-surface)] hover:text-[var(--color-ink)]"
            )}
          >
            <LayoutGrid className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} aria-hidden />
            Switch exam
          </Link>
        ) : null}
      </nav>
    </aside>
  );
}
