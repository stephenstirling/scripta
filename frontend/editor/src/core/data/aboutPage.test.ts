import fs from "node:fs";
import path from "node:path";
import { parse } from "smol-toml";
import { describe, expect, it } from "vitest";
import { MIT_LICENCE_TEXT, SCRIPTA_COPYRIGHT } from "@app/data/scriptaLicence";
import { BUNDLED_PROGRAMS } from "@app/data/bundledPrograms";
import { SOURCE_SET } from "@app/constants/branding";

const ROOT = path.join(import.meta.dirname, "../../../../..");
const squash = (text: string) => text.replace(/\s+/g, " ").trim();

describe("Settings > About", () => {
  it("shows the licence exactly as the repository's LICENSE has it", () => {
    const licence = squash(fs.readFileSync(path.join(ROOT, "LICENSE"), "utf8"));
    for (const line of SCRIPTA_COPYRIGHT) expect(licence).toContain(line);
    expect(licence).toContain(squash(MIT_LICENCE_TEXT));
  });

  it("lists every program the Windows package bundles", () => {
    const workflow = fs.readFileSync(path.join(ROOT, ".github/workflows/windows.yml"), "utf8");
    const readme = workflow.slice(workflow.indexOf("Programs bundled with Scripta"));
    const folders = [...readme.matchAll(/^ {12}([a-z]+) {2,}/gm)].map((match) => match[1]);
    expect(folders.length).toBeGreaterThan(5);
    for (const folder of folders) expect(BUNDLED_PROGRAMS.map((program) => program.id)).toContain(folder);
  });

  it("shows the exact version pinned for each bundled program", () => {
    const pins = JSON.parse(fs.readFileSync(path.join(ROOT, "installer/bundled-programs.json"), "utf8")) as {
      programs: Record<string, { version: string }>;
    };
    for (const program of BUNDLED_PROGRAMS) {
      const pinned = pins.programs[program.id]?.version;
      if (pinned) expect(program.version.split(" ")[0], program.id).toBe(pinned);
    }
    for (const id of Object.keys(pins.programs).filter((id) => id !== "tessdata"))
      expect(BUNDLED_PROGRAMS.map((program) => program.id)).toContain(id);
  });

  it.each(["en-GB", "en-US"])("uses no website wording in its %s text", (locale) => {
    const toml = parse(
      fs.readFileSync(path.join(ROOT, `frontend/editor/public/locales/${locale}/translation.toml`), "utf8"),
    ) as { settings: Record<string, unknown> };
    const texts = (value: unknown): string[] =>
      typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(texts) : [];
    const about = ["about", "build", "help", "legal", "bundled", "licenses"]
      .flatMap((key) => texts(toml.settings[key]))
      .join("\n")
      .toLowerCase();
    expect(about).toContain("privacy");
    for (const phrase of [
      "cookie preferences",
      "this service",
      "the admin area",
      "uploading",
      "this server",
      "backend",
      "frontend",
      "legal documents",
    ])
      expect(about).not.toContain(phrase);
  });

  it("has the exact source pinned for every program whose licence asks for it", () => {
    const sources = JSON.parse(fs.readFileSync(path.join(ROOT, "installer/bundled-sources.json"), "utf8")) as {
      set: string;
      groups: { id: string }[];
    };
    const pinned = sources.groups.map((group) => group.id);
    for (const program of BUNDLED_PROGRAMS.filter((p) => /GPL|MPL|LGPL|EPL/.test(p.licence)))
      expect(pinned, program.id).toContain(program.id);
    // The About page links to the set the pins name, so it can't point at an older one.
    expect(SOURCE_SET).toBe(sources.set);
  });
});
