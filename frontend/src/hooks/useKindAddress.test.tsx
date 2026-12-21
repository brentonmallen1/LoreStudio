import { act, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { describe, expect, it } from "vitest";
import { useKindAddress } from "./useKindAddress";

/** How a test moves the address, as a link or a close button would. */
const nav: { go: (to: string) => void } = { go: () => {} };

/** A kind filter in miniature: the address's kind, else the remembered one, else All. */
function Filter({ remembered }: { remembered: string | null }) {
  const { entryId } = useParams<{ entryId?: string }>();
  const [params] = useSearchParams();
  const kind = params.get("kind") ?? (entryId ? null : remembered);
  useKindAddress(kind, entryId, "/w");
  const navigate = useNavigate();
  useEffect(() => {
    nav.go = (to) => navigate(to);
  }, [navigate]);
  const loc = useLocation();
  return <output data-testid="where">{loc.pathname + loc.search}</output>;
}

function renderAt(path: string, remembered: string | null = null) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/w/:entryId?" element={<Filter remembered={remembered} />} />
      </Routes>
    </MemoryRouter>,
  );
}

const where = () => screen.getByTestId("where").textContent;
const step = (to: string) => act(() => nav.go(to));

describe("useKindAddress", () => {
  it("writes a remembered kind into the address, so a tab on it can name it", () => {
    // Given Images remembered and an address that names no kind
    renderAt("/w", "images");
    // Then the address names Images
    expect(where()).toBe("/w?kind=images");
  });

  it("leaves All's address alone", () => {
    renderAt("/w");
    expect(where()).toBe("/w");
  });

  it("goes back to All when an entry opened from All closes to its own kind", () => {
    // Given All, and an image opened from it
    renderAt("/w");
    step("/w/a1?kind=images");
    // When the image closes to its kind's list
    step("/w?kind=images");
    // Then All is shown again
    expect(where()).toBe("/w");
  });

  it("keeps All as the way back across entries opened one from another", () => {
    renderAt("/w");
    step("/w/a1?kind=images");
    step("/w/a2?kind=images");
    step("/w?kind=images");
    expect(where()).toBe("/w");
  });

  it("stays on the kind when the entry was opened from that kind's list", () => {
    // Given the Images list, and an image opened from it
    renderAt("/w?kind=images");
    step("/w/a1?kind=images");
    // When it closes
    step("/w?kind=images");
    // Then the Images list stays
    expect(where()).toBe("/w?kind=images");
  });

  it("follows a different kind chosen while an entry from All is open", () => {
    renderAt("/w");
    step("/w/a1?kind=images");
    step("/w?kind=diagrams");
    expect(where()).toBe("/w?kind=diagrams");
  });

  it("does not count an old link's entry as opened from All", () => {
    // Given a link naming an entry but no kind, which then finds its kind
    renderAt("/w/a1");
    step("/w/a1?kind=images");
    // When it closes
    step("/w?kind=images");
    // Then its kind's list stays
    expect(where()).toBe("/w?kind=images");
  });
});
