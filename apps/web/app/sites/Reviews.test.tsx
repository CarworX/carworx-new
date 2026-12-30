import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RatedStars, ReviewSummary } from "./Reviews";

describe("review ratings", () => {
  it("announces the real average and rounds only the drawing", () => {
    const html = renderToStaticMarkup(
      <ReviewSummary
        reviews={[]}
        business="Shine Studio"
        aggregate={{ average: 4.3, count: 3 }}
      />,
    );
    expect(html).toContain('aria-label="4.3 out of 5 stars"');
    // 4.3 draws as four full stars and a half.
    expect(html.match(/class="f"/g)).toHaveLength(4);
    expect(html.match(/class="h"/g)).toHaveLength(1);
  });

  it("shows the number beside the stars", () => {
    const html = renderToStaticMarkup(<RatedStars rating={2} />);
    expect(html).toContain("2 / 5");
  });
});
