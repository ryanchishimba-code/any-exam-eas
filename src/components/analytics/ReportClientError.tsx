"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/analytics/client-error";

/** Records a boundary error. Renders nothing. */
export function ReportClientError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    reportClientError(error);
  }, [error]);
  return null;
}
