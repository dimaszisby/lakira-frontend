# Security audit 2027-01-02 — Plan

- **Status:** Done on 2027-01-02
- **Issue:** #466
- **Audited commit:** `f4553ee535071c57375c26d297de74d47dc3271a` (`dev`, the merge of #465). Every `file:line` in this run is at that commit.
- **Basis:** [D-01](../decisions.md): OWASP ASVS 5.0.0 Level 2, ranked by the OWASP Top 10:2025, with
  NIST CSF 2.0 and SLSA v1.0 appendices. The same as the [2026-11-28 run](../audit-2026-11-28/), which
  this one follows and does not change.

## What this run answers

1. Does each of the 31 findings that the last run's tracker marks Fixed really hold?
2. What is newly wrong, in the 111 pull requests merged since then or in what the last run missed?

## Files of this run

| File | Holds |
| --- | --- |
| `security-audit-plan.md` | This plan |
| `threat-model.md` | What changed in the system since 2026-11-28, the status of each `T-NN`, and the new threats |
| `control-matrix.md` | One row per ASVS 5.0.0 L1 and L2 requirement; NIST CSF 2.0 and SLSA appendices |
| `probe-log.md` | Every probe with its command and result, and the proof that each fix is guarded |
| `findings-log.md` | The earlier findings confirmed or reopened, the new ones from `S-37`, and the gates |
| `remediation-tracker.md` | One row per open finding, its owner and its issue |

## Sources, pinned

The pins are those of the [last plan](../audit-2026-11-28/security-audit-plan.md#sources-pinned): the
ASVS at `5cf9b03`, the test procedures at `54a7988`, and Trivy 0.76.2 by digest (D-02). The
text of every requirement whose grade is Partial or Not met by judgement was read at that pin.

## Scope

The seven trust boundaries and the chapters of the
[last plan](../audit-2026-11-28/security-audit-plan.md#scope), unchanged. The closest look went to code
written since: the session list and ending sessions, changing the password and the email address, the
pages an emailed link opens, roles on the Organization page, and the changes in the API proxy.

## Grades

| Grade | Means |
| --- | --- |
| **Met** | The requirement holds at the audited commit, with a `file:line` that shows it |
| **Partial** | Part of it holds; the row says which part does not |
| **Not met** | It does not hold. The row names its finding |
| **N/A** | It does not apply to this codebase, or the backend or the VPS owns it; the row says which |

## Severity of findings

| Severity | Means |
| --- | --- |
| **High** | Exploitable by an unauthenticated or low-privilege attacker with real impact on users or data |
| **Medium** | Exploitable under conditions, or a missing defence in depth for a likely attack |
| **Low** | Hardening, with little practical impact today |
| **Info** | Not a weakness; a record for the next run |

## How it was done

1. **Grading.** Four readers each graded a part of the matrix from the code alone. A fifth read the code
   changed since `2c09771`.
2. **Probes** against the production image built at the audited commit, with its own backend. Nothing
   public was probed.
3. **Proof of each fix.** Its probe was run again, and the control was broken once, in a throwaway copy, to
   see its test fail.
4. **Challenge.** A separate reader tried to prove the candidate weaknesses wrong. It narrowed several and
   rejected a part of one. It rated S-37 Low; this run keeps Medium.
5. **Gates** on a copy of the audited commit.

## Disclosure

This folder is public. A weakness that is not fixed is recorded by class, severity and status only. Its
reproduction goes into a private advisory draft, never into a file here. Ordinary bugs are described in
full in their issues.
