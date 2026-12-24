import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useReviewCount } from "./useReviewCount";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useReviewCount", () => {
  it("pede a contagem sem as compras no cartão provisórias e sem nome", async () => {
    const fetchMock = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ count: 2 }) }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useReviewCount("/dashboard"));
    await waitFor(() => expect(result.current).toBe(2));
    const url = new URL(String((fetchMock.mock.calls[0] as unknown[])[0]), "http://localhost");
    expect(url.pathname).toBe("/api/transactions/count");
    expect(url.searchParams.get("excludePendingUnnamed")).toBe("true");
    expect(url.searchParams.get("categoryId")).toBe("uncategorized");
    expect(url.searchParams.get("type")).toBe("EXPENSE");
  });
});
