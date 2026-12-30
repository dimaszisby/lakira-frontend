/**
 * A new password ends the invites its owner sent (`POST /organizations/{id}/invites`), whether it was
 * changed or reset. Everyone is told: after a reset nobody is signed in, and the list of waiting
 * invites covers one organization only, so the app can't tell who has any (#397).
 */
export const INVITES_ENDED_MESSAGE =
  "Invites you sent that nobody has accepted yet have stopped working. Send them again if they are still needed.";
