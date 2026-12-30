import { expect, it, vi } from "vitest";

import { cardHours } from "./card-hours";

vi.mock("../search/db", () => ({
  createListingsHours: () => () => Promise.reject(new Error("no database")),
}));

const env = { CATALOGUE_DB: { connectionString: "postgres://synthetic" } };

it("gives no hours, and no error, without a binding, IDs or a database", async () => {
  expect((await cardHours({}, ["a"])).size).toBe(0);
  expect((await cardHours(env, [])).size).toBe(0);
  expect((await cardHours(env, ["a"])).size).toBe(0);
});
