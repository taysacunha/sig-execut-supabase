// Both resend and an invitation for an existing email must pass this guard
// before any account or permission is removed.
export function canRecreatePendingAccount(
  callerRole: string,
  targetRole: string | null,
  existingSystems: readonly { system_name: string }[] | null,
  adminScope: ReadonlySet<string> | null,
): boolean {
  if (!targetRole || !existingSystems) return false;
  if (callerRole === "super_admin") return true;
  return callerRole === "admin"
    && targetRole === "collaborator"
    && adminScope !== null
    && existingSystems.every((system) => adminScope.has(system.system_name));
}