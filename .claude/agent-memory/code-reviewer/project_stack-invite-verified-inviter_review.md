---
name: stack-invite-verified-inviter-review
description: Approve with nits for fix/246-stack-invite-verified-inviter (stack e2e verifyEmail helper); how to review Cypress stack-helper additions
metadata:
  type: project
---

Approve with nits, uncommitted diff on fix/246-stack-invite-verified-inviter.

**How to apply:** When a stack-spec fix adds a Cypress support helper, verify the spec's own comment claims against the backend router in `../lakira-backend` (here: only the invite POST carries `requireVerifiedEmail`, accept does not) rather than trusting the issue text. Check `cypress/support/mailpit.ts` for polling before worrying about delivery races, and for the "newest" claim: it takes the first search hit, which holds only because `newUser()` makes each address fresh. Then grep `.claude/rules/testing.md` "Stack helpers" and the comment header of `cypress/support/stack.ts` for lists or claims the new export makes stale; both lag helper additions.
