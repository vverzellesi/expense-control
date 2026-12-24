import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { reviewCountQuery, reviewNote } from "./review-counts";

const show = (note: React.ReactNode) => render(<p>{note}</p>).container.textContent;

describe("contagem a revisar", () => {
  it("consulta com a mesma regra do menu, no mês ou no intervalo", () => {
    expect(reviewCountQuery({ month: 12, year: 2026 }, true)).toBe(
      "/api/transactions/count?categoryId=uncategorized&type=EXPENSE&month=12&year=2026&excludePendingUnnamed=true"
    );
    expect(reviewCountQuery({ startDate: "2026-01-01", endDate: "2026-12-31" }, false)).toBe(
      "/api/transactions/count?categoryId=uncategorized&type=EXPENSE&startDate=2026-01-01&endDate=2026-12-31"
    );
  });

  it("pede revisão só do que dá para categorizar e deixa em cinza o que espera o banco", () => {
    const both = reviewNote({ reviewable: 6, awaiting: 5 });
    expect(both.canReview).toBe(true);
    expect(show(both.note)).toBe("Revisar 6 lançamentos · 5 aguardando o banco");
    expect(screen.getByText(/5 aguardando o banco/).closest(".text-muted-foreground")).not.toBeNull();

    const waiting = reviewNote({ reviewable: 0, awaiting: 2 });
    expect(waiting.canReview).toBe(false);
    expect(show(waiting.note)).toBe("2 aguardando o banco");

    expect(show(reviewNote({ reviewable: 1, awaiting: 0 }).note)).toBe("Revisar 1 lançamento");
    expect(reviewNote({ reviewable: 0, awaiting: 0 })).toEqual({ note: undefined, canReview: false });
    expect(reviewNote(null)).toEqual({ note: "Revisar lançamentos", canReview: true });
  });
});
