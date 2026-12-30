import { beforeEach, expect, it, vi } from "vitest";
import { cataloguePage } from "./catalogue-page.server";

const createCatalogueSearch = vi.hoisted(() => vi.fn());
vi.mock("./db", () => ({ createCatalogueSearch }));
vi.mock("./page", () => ({ buildSearchPage: vi.fn() }));

const env = { CATALOGUE_DB: { connectionString: "postgres://catalogue" } };
const request = new Request("https://carworx.test/search");

beforeEach(() => createCatalogueSearch.mockClear());

it("does not read opening hours unless the page asks for them", async () => {
  await cataloguePage(request, env);
  expect(createCatalogueSearch).toHaveBeenCalledWith(expect.any(String), {
    withHours: false,
  });
});

it("reads opening hours for pages that show cards", async () => {
  await cataloguePage(request, env, { withHours: true });
  expect(createCatalogueSearch).toHaveBeenCalledWith(expect.any(String), {
    withHours: true,
  });
});
