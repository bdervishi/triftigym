import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const folder = join(process.cwd(), "supabase/tests");
describe("database test files", () => {
  // Some of them empty tables before they roll back. Nobody should be able to run them against the real database.
  it.each(readdirSync(folder).filter(name => name.endsWith(".sql")))("%s stops outside the test database before it does anything", name => {
    const statements = readFileSync(join(folder, name), "utf8").split("\n").filter(line => line.trim() && !line.trim().startsWith("--"));
    expect(statements[0]).toMatch(/^begin;/i);
    expect(statements[1]).toContain("to_regnamespace('gymora_sqltest') is null then raise exception");
  });
});
