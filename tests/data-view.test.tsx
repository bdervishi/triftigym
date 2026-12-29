import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DataView } from "@/components/portal/data-view";
import { Segmented } from "@/components/portal/ui";
import type { SectionConfig } from "@/components/portal/sections";

const config: SectionConfig = {
  title: "Liste", description: "",
  fields: [{ key: "name", label: "Name" }], sorts: [{ key: "name", dir: "asc", label: "Name" }], views: ["timeline", "table"], timeline: "created_at",
  card: { title: row => String(row.name), meta: [] }, empty: "Hier stehen später die Einträge.",
};
const render = (rows: Record<string, unknown>[], extra?: React.ReactNode) => renderToStaticMarkup(<DataView storageKey="t" config={config} rows={rows} toolbarExtra={extra} />);

describe("list view", () => {
  it("offers no search, view or export while there is nothing in the list", () => {
    const html = render([]);
    expect(html).toContain("Noch keine Einträge");
    expect(html).not.toMatch(/type="search"|radiogroup|CSV/);
  });
  it("keeps the page's own button while the list is empty", () => expect(render([], <button>Neu</button>)).toContain("<button>Neu</button>"));
  it("shows the tools as soon as there is one entry, and keeps list entries as a list", () => {
    const html = render([{ id: "1", name: "Eintrag", created_at: "2026-12-01T10:00:00Z" }]);
    expect(html).toContain('type="search"');
    expect(html).toContain("<li><div");
    expect(html).not.toMatch(/<li[^>]*role="button"/);
  });
  it("names view buttons even where a phone shows only the icon", () => expect(renderToStaticMarkup(<Segmented label="Ansicht" value="a" onChange={() => {}} options={[{ value: "a", label: "Tabelle" }]} />)).toContain('aria-label="Tabelle"'));
});
