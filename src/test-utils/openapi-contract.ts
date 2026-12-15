import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * The synced OpenAPI snapshot, read by path so every contract check sees the same file.
 *
 * Keep the file name one literal string: `scripts/bootstrap-fork.sh` renames the snapshot for a
 * fork and rewrites the name in every tracked text file, and a name built from parts escapes the
 * rewrite.
 */
export const readContract = <T>(): T =>
  JSON.parse(
    readFileSync(
      path.join(process.cwd(), "docs", "reference", "api", "lakira-backend-openapi.json"),
      "utf8",
    ),
  ) as T;

type SchemaProperty = { minLength?: number; maxLength?: number; pattern?: string };
type ContractWithSchemas = {
  components: { schemas: Record<string, { properties?: Record<string, SchemaProperty> }> };
};

/**
 * One property of a named component schema, such as `RegisterRequest.username`. Throws when
 * either is missing, so a renamed schema fails the check that reads it rather than passing on
 * `undefined`.
 */
export const contractProperty = (schema: string, property: string): SchemaProperty => {
  const found =
    readContract<ContractWithSchemas>().components.schemas[schema]?.properties?.[property];
  if (!found) {
    throw new Error(`The contract has no ${schema}.${property}`);
  }
  return found;
};
