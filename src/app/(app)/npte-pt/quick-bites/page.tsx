import { QuickBitesPage } from "@/components/quick-bites/QuickBitesPage";

export const dynamic = "force-dynamic";

export const metadata = {
  title: { absolute: "Quick Bites: PT — AnyExamEasy" },
  robots: { index: false, follow: false },
};

export default function NpteQuickBitesPage() {
  return <QuickBitesPage exam="npte-pt" />;
}
