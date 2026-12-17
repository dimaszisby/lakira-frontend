import type { z } from "zod";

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
 * @interface UserResponseDTO
 * @description Represents the structure of a User object as returned in API responses (e.g., on login, profile retrieval).
 */
export interface UserResponseDTO {
  /**
   * @property {string} id - The unique identifier for the user (typically a UUID).
   * @readonly
   */
  readonly id: string;

  /**
   * @property {string} username - The user's unique username.
   * @readonly
   */
  readonly username: string;

  /**
   * @property {string} email - The user's unique email address.
   * @readonly
   */
  readonly email: string;

  /**
   *  @property {'user' | 'admin'} role - The role assigned to the user, determining their permissions.
   * @readonly
   */
  readonly role: "user" | "admin";

  /**
   * @property {boolean} isPublicProfile - Indicates if the user's profile is publicly visible.
   * @readonly
   */
  readonly isPublicProfile: boolean;

  /**
   * @property {string | null} emailVerifiedAt - When the address was confirmed,
   * or null while unverified. Present in the generated types and returned by
   * the live API; this hand-written DTO was missing it.
   * @readonly
   */
  readonly emailVerifiedAt: string | null;

  /**
   * @property {string} createdAt - The timestamp when the user account was created, formatted as an ISO string.
   * @readonly
   */
  readonly createdAt: string;

  /**
   * @property {string} updatedAt - The timestamp when the user account was last updated, formatted as an ISO string.
   * @readonly
   */
  readonly updatedAt: string;
}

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
