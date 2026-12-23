// Enquiry auto-assignment with the CRM rules on (doc 36, B02c; only when
// VITE_VS_CRM_RULES is on — with it off, Add Enquiry keeps the seed rules and
// the branch fallback exactly as before). Pure helpers, tested with node --test.
//
//   * the u1–u7 seed rules are not used;
//   * rules naming a user who is not an active sales user are skipped (the
//     server refuses saving such rules; ones saved earlier are only warned about);
//   * no rule matches → the creating user, if they are an active sales user;
//     otherwise the enquiry stays unassigned (a CRM approver assigns it through
//     Reassign Enquiries, with a reason).

export interface AssignRule {
  id: string; name: string; source: string; branch: string; franchise: string;
  assignTo: string[]; manager: string; roundRobin: boolean; enabled: boolean;
}

/** Rules that name someone outside `activeIds` (assignees and manager), with those user keys. */
export function rulesNamingInactive(rules: AssignRule[], activeIds: ReadonlySet<string>): { id: string; name: string; users: string[] }[] {
  return rules.flatMap((r) => {
    const users = [...r.assignTo, ...(r.manager ? [r.manager] : [])].filter((id) => id && !activeIds.has(id));
    return users.length ? [{ id: r.id, name: r.name, users: [...new Set(users)] }] : [];
  });
}

export interface AssignContext {
  source: string;
  branch: string;
  franchise: string;
  /** The signed-in user (the creator). */
  me: string;
  /** Active sales users (sales executive / manager / F&I) — the server's list. */
  activeIds: ReadonlySet<string>;
  /** Open enquiries per owner, for round robin. */
  openCount: (ownerId: string) => number;
}

export function assignOwner(rules: AssignRule[], ctx: AssignContext): { ownerId: string; via: string } {
  const inactive = new Set(rulesNamingInactive(rules, ctx.activeIds).map((r) => r.id));
  const rule = rules.find((r) => r.enabled && r.assignTo.length > 0 && !inactive.has(r.id) &&
    (r.source === "Any" || r.source === ctx.source) &&
    (r.branch === "Any" || r.branch === ctx.branch) &&
    (r.franchise === "Any" || r.franchise === ctx.franchise));
  if (rule) {
    const ownerId = rule.roundRobin ? [...rule.assignTo].sort((a, b) => ctx.openCount(a) - ctx.openCount(b))[0] : rule.assignTo[0];
    return { ownerId, via: `rule “${rule.name}”` };
  }
  if (ctx.me && ctx.activeIds.has(ctx.me)) return { ownerId: ctx.me, via: "you (no rule matched)" };
  return { ownerId: "", via: "unassigned — a manager assigns it (Reassign Enquiries)" };
}

/** "Unassigned" filter value for the Reassign Enquiries owner picker. */
export const UNASSIGNED_OWNER = "__unassigned";
export const ownerMatches = (ownerId: string, filter: string) =>
  filter === "All owners" || (filter === UNASSIGNED_OWNER ? !ownerId : ownerId === filter);
