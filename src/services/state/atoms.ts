// atom/userAtom.ts

import { atom } from "jotai";

import type { UserResponseDTO } from "@/types/dtos/user.dto";

/** The signed-in user, as the backend returns one. */
export type UserAtom = UserResponseDTO;

export const userAtom = atom<UserAtom | null>(null);
