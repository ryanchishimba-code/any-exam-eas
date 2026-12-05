import { NextResponse } from "next/server";

/** True when a query key or value contains a NUL. Postgres text cannot store 0x00. */
export function searchParamsContainNul(searchParams: URLSearchParams): boolean {
  for (const [key, value] of searchParams) {
    if (key.includes("\u0000") || value.includes("\u0000")) return true;
  }
  return false;
}

export function nulQueryResponse(): NextResponse {
  return NextResponse.json(
    { error: "Query parameters cannot contain null bytes.", code: "INVALID_QUERY" },
    { status: 400 }
  );
}
