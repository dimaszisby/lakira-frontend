import type { z } from "zod";

import type { components } from "@/types/api/generated/lakira-backend";
import type {
  createUserSchema,
  loginUserSchema,
  updateUserSchema,
} from "@/types/api/zod-user.schema";

/**
 * @file src/types/dtos/user.dto.ts
 * @description Defines the Data Transfer Objects (DTOs) for User-related API contracts.
 * These interfaces and types are used for incoming and outgoing API requests and responses,
 * defining the structure of data exchanged between the client and server.
 * DTOs are often immutable.
 */

// * Response DTOs

/**
 * A user as the backend returns one, on login, registration and the profile. Taken from the contract:
 * the hand-written copy had a `role` the backend never sends, which the Account page then showed as a
 * blank row (#332). Roles belong to a membership, `src/features/organizations/types.ts`.
 */
export type UserResponseDTO = Readonly<components["schemas"]["User"]>;

/**
 * What the browser receives from login and registration.
 *
 * The backend's response also carries an access token. The proxy stores it as
 * the httpOnly session cookie and removes it from the body (ADR-0025), so it is
 * deliberately absent here: no client code should ever expect one.
 */
export interface AuthResponseDTO {
  user?: UserResponseDTO;
}

// * Request DTOs

/**
 * @typedef CreateUserRequestDTO
 * @description Represents the expected structure of the request body when creating a new user.
 * Inferred from the Zod schema for validation.
 */
export type CreateUserRequestDTO = z.infer<typeof createUserSchema.shape.body>;

/** The register form before validation: zod 4 types a defaulted field as optional on input. */
export type CreateUserFormFields = z.input<typeof createUserSchema.shape.body>;

/**
 * @typedef UpdateUserRequestDTO
 * @description The request body for updating the signed-in user's profile: `username` and
 * `isPublicProfile` only. Email and password change through their own endpoints (#301).
 * Inferred from the Zod schema for validation.
 */
export type UpdateUserRequestDTO = z.infer<typeof updateUserSchema.shape.body>;

/**
 * @typedef LoginRequestDTO
 * @description Represents the expected structure of the request body when logging in a user.
 * Inferred from the Zod schema for validation.
 */
export type LoginRequestDTO = z.infer<typeof loginUserSchema.shape.body>;
