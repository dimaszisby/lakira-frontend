import { ZodMessages } from "@/constants/zod-messages";
import { readContract } from "@/src/test-utils/openapi-contract";
import { updateUserSchema } from "@/types/api/zod-user.schema";

type UpdateUserContract = {
  properties: Record<string, unknown>;
  propertyNames?: { not?: { enum?: string[] } };
};

const updateUserContract = (): UpdateUserContract => {
  const schema = readContract<{ components: { schemas: Record<string, UpdateUserContract> } }>()
    .components.schemas.UpdateUserRequest;
  if (!schema) {
    throw new Error("The contract has no UpdateUserRequest");
  }
  return schema;
};

const body = updateUserSchema.shape.body;
const clientKeys = Object.keys(body.shape).sort();

/**
 * The update-user body is the contract's `UpdateUserRequest` (#301): the profile only, with no
 * defaults. It used to carry `email`, `password` and `role`, and filled in `isPublicProfile: true`
 * and `role: "user"` on every parse.
 */
describe("updateUserSchema", () => {
  it("has exactly the contract's UpdateUserRequest properties", () => {
    expect(clientKeys).toEqual(Object.keys(updateUserContract().properties).sort());
  });

  it("has none of the keys the contract refuses with a 400", () => {
    const refused = updateUserContract().propertyNames?.not?.enum ?? [];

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
