import { ZodMessages } from "@/constants/zod-messages";
import { readContract } from "@/src/test-utils/openapi-contract";
import { createUserSchema, updateUserSchema } from "@/types/api/zod-user.schema";

type ContractSchema = {
  properties: Record<string, unknown>;
  propertyNames?: { not?: { enum?: string[] } };
};

const contractSchema = (name: string): ContractSchema => {
  const schema = readContract<{ components: { schemas: Record<string, ContractSchema> } }>()
    .components.schemas[name];
  if (!schema) {
    throw new Error(`The contract has no ${name}`);
  }
  return schema;
};

const contractKeys = (name: string): string[] =>
  Object.keys(contractSchema(name).properties).sort();

/**
 * Each user request body has exactly the keys of its contract schema. `createUserSchema` sent
 * `role: "user"` on every registration, which `RegisterRequest` has no property for (#303).
 */
describe("createUserSchema", () => {
  const body = createUserSchema.shape.body;

  it("has exactly the contract's RegisterRequest properties", () => {
    expect(Object.keys(body.shape).sort()).toEqual(contractKeys("RegisterRequest"));
  });

  it("parses a valid registration without adding a role", () => {
    const parsed = body.parse({
      username: "john",
      email: "john@example.com",
      password: "password123",
      passwordConfirmation: "password123",
    });

    expect(parsed).not.toHaveProperty("role");
  });
});

/**
 * The update-user body is the contract's `UpdateUserRequest` (#301): the profile only, with no
 * defaults. It used to carry `email`, `password` and `role`, and filled in `isPublicProfile: true`
 * and `role: "user"` on every parse.
 */
describe("updateUserSchema", () => {
  const body = updateUserSchema.shape.body;
  const clientKeys = Object.keys(body.shape).sort();

  it("has exactly the contract's UpdateUserRequest properties", () => {
    expect(clientKeys).toEqual(contractKeys("UpdateUserRequest"));
  });

  it("has none of the keys the contract refuses with a 400", () => {
    const refused = contractSchema("UpdateUserRequest").propertyNames?.not?.enum ?? [];

    expect(refused).toEqual(expect.arrayContaining(["email", "password"]));
    expect(clientKeys).toEqual(expect.not.arrayContaining(refused));
  });

  it.each([
    ["a username alone", { username: "abc" }],
    ["an empty body", {}],
    ["a private profile", { isPublicProfile: false }],
  ])("parses %s without adding a field", (_label, value) => {
    expect(body.parse(value)).toStrictEqual(value);
  });

  it("still checks the username rule", () => {
    const result = body.safeParse({ username: "ab" });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(ZodMessages.user.usernameMin);
  });
});
