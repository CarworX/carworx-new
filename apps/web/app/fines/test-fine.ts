import type { Fine } from "../server/fines/adapter";
import { fineById, type FineRow, type Settled } from "./fine-view";

/** A fine row for tests, built the way the pages build it. */
export function testFine(fine: Partial<Fine>, settled?: Settled): FineRow {
  const id = fine.id ?? "GP-2026-118452";
  const row = fineById(
    {
      checkedAt: "2026-12-31T08:00:00Z",
      coverage: [],
      fines: [
        {
          id,
          issuer: "Highveld Metro Traffic",
          offence: "Speeding notice",
          issuedAt: "2026-11-15",
          cents: 45000,
          payable: true,
          ...fine,
        },
      ],
    },
    id,
    settled,
  );
  if (row === null) throw new Error("missing test fine");
  return row;
}
