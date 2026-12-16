import { canWrite } from "@/lib/permissions";
import type { BandMember } from "@/types/models";

export function projectOwnerName(ownerId: string | null, members: BandMember[]) {
  if (ownerId === null) return "Nicht zugewiesen";
  const member = members.find((candidate) => candidate.id === ownerId);
  if (!member) return "Ehemaliges Mitglied";
  const name = member.displayName || "Unbenanntes Mitglied";
  return canWrite(member) ? name : `${name} (nicht mehr zuweisbar)`;
}
