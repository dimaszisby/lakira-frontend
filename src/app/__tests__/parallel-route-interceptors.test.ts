/**
 * @jest-environment node
 *
 * Reads the route tree from disk; nothing is rendered.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import path from "path";

import { dialogPage } from "@/lib/routes";

/**
 * A parallel slot must not hold two interceptors that can match the same
 * segment.
 *
 * `metrics/[metricId]/logs/@modal` held `(.)new` and `(.)[logId]` side by side.
 * Both match a single segment, and Next built the interception path with the
 * marker applied twice — `/metrics/<id>/logs/(.)(.)new` — which
 * `extractInterceptionRouteInformation` rejects, because splitting that on
 * `(.)` leaves an empty intercepted route.
 *
 * The symptom was quiet enough to survive a release: the throw killed the soft
 * navigation, Next fell back to a full page load, and the modal still appeared
 * — over a reloaded page rather than over the list, with a 500 logged on every
 * click. A test that renders cannot see that. Reading the directory names can.
 *
 * Sibling interceptors are fine when only one can match a given segment:
 * `metrics/@modal` pairs `(.)new` with `(.)[metricId]/edit`, and the second is a
 * nested path rather than a bare leaf, so nothing is ambiguous.
 */

const APP_DIR = path.join(process.cwd(), "src", "app");

/** Next's markers, longest first so `(..)(..)` is not read as `(..)`. */
const MARKERS = ["(..)(..)", "(...)", "(..)", "(.)"];

const markerFor = (name: string): string | null =>
  MARKERS.find((marker) => name.startsWith(marker)) ?? null;

const isDirectory = (target: string) => existsSync(target) && statSync(target).isDirectory();

/** A leaf interceptor owns a `page` file directly, so it matches one segment. */
const isLeafRoute = (dir: string) =>
  ["page.tsx", "page.ts", "page.jsx", "page.js"].some((file) => existsSync(path.join(dir, file)));

const isDynamicSegment = (segment: string) => segment.startsWith("[");

const collectSlotDirs = (dir: string, found: string[] = []): string[] => {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (!isDirectory(full)) continue;
    if (entry.startsWith("@")) found.push(full);
    collectSlotDirs(full, found);
  }
  return found;
};

const collectPages = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (isDirectory(full)) return collectPages(full);
    return entry === "page.tsx" ? [full] : [];
  });

/** `(app)/metrics/@modal/(.)new/page.tsx` is at `/metrics/new`; a dynamic segment stays as it is. */
const addressOf = (page: string): string =>
  path
    .relative(APP_DIR, path.dirname(page))
    .split(path.sep)
    .map((segment) => segment.slice(markerFor(segment)?.length ?? 0))
    .filter((segment) => !segment.startsWith("(") && !segment.startsWith("@"))
    .map((segment) => `/${segment}`)
    .join("");

describe("parallel route slots", () => {
  const slotDirs = collectSlotDirs(APP_DIR);

  it("finds the slots it is meant to be checking", () => {
    // Guards against the walker silently matching nothing, which is how an
    // unenforced rule looks exactly like a passing one.
    expect(slotDirs.length).toBeGreaterThan(0);
  });

  it.each(slotDirs.map((dir) => [path.relative(APP_DIR, dir), dir]))(
    "%s holds no two interceptors that match the same segment",
    (_label, dir) => {
      const leafInterceptors = readdirSync(dir)
        .map((entry) => ({ entry, full: path.join(dir, entry) }))
        .filter(({ full }) => isDirectory(full))
        .map(({ entry, full }) => ({ entry, full, marker: markerFor(entry) }))
        .filter((candidate): candidate is typeof candidate & { marker: string } =>
          Boolean(candidate.marker),
        )
        .filter(({ full }) => isLeafRoute(full))
        .map(({ entry, marker }) => ({ marker, segment: entry.slice(marker.length) }));

      const byMarker = new Map<string, string[]>();
      for (const { marker, segment } of leafInterceptors) {
        byMarker.set(marker, [...(byMarker.get(marker) ?? []), segment]);
      }

      for (const [marker, segments] of byMarker) {
        const dynamic = segments.filter(isDynamicSegment);
        const staticOnes = segments.filter((segment) => !isDynamicSegment(segment));

        // A dynamic leaf swallows every static sibling under the same marker.
        expect({
          marker,
          dynamic,
          static: staticOnes,
          conflict: dynamic.length > 0 && staticOnes.length > 0,
        }).toMatchObject({ conflict: false });

        expect(dynamic.length).toBeLessThanOrEqual(1);
      }
    },
  );

  // A slot is a prop of the layout in its own folder. Without one nothing draws it, and its
  // interceptors match only from routes under that folder: the page opens on its own instead of in
  // a dialog, with no error to show for it (#344).
  it.each(slotDirs.map((dir) => [path.relative(APP_DIR, dir), dir]))(
    "%s is drawn by the layout beside it",
    (_label, dir) => {
      const layout = path.join(path.dirname(dir), "layout.tsx");
      const slot = path.basename(dir).slice(1);

      expect(existsSync(layout) && readFileSync(layout, "utf8")).toContain(`{${slot}}`);
    },
  );

  // An error in an intercepted route is caught by its slot's own boundary, which keeps the page
  // under the dialog; without one it reaches `(app)/error.tsx` and replaces that page too
  // (register row F-47).
  it.each(slotDirs.map((dir) => [path.relative(APP_DIR, dir), dir]))(
    "%s has its own error.tsx",
    (_label, dir) => {
      expect(existsSync(path.join(dir, "error.tsx"))).toBe(true);
    },
  );

  // A dialog that is opened by its address closes to the page its address names (ADR-0082). A new
  // dialog under a folder that has no page of its own needs its own rule in `dialogPage`.
  const pages = new Set(
    collectPages(APP_DIR)
      .filter((page) => !path.relative(APP_DIR, page).includes("@"))
      .map(addressOf),
  );
  const dialogs = new Set(slotDirs.flatMap(collectPages).map(addressOf));

  it.each([...dialogs])("%s closes to a page that exists", (address) => {
    expect(pages).toContain(address);
    expect(pages).toContain(dialogPage(address));
    expect(dialogs).not.toContain(dialogPage(address));
  });
});
