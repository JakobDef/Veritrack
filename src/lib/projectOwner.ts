import { canWrite } from "@/lib/permissions";
import type { BandMember, Project } from "@/types/models";

export function projectOwnerIds(project: Pick<Project, "ownerId" | "ownerIds">): string[] {
  return project.ownerIds ?? (project.ownerId ? [project.ownerId] : []);
}

export function projectOwnerNames(project: Project, members: BandMember[]) {
  return (
    projectOwnerIds(project)
      .map((id) => projectOwnerName(id, members))
      .join(", ") || "Nicht zugewiesen"
  );
}

export function projectOwnerName(ownerId: string | null, members: BandMember[]) {
  if (ownerId === null) return "Nicht zugewiesen";
  const member = members.find((candidate) => candidate.id === ownerId);
  if (!member) return "Ehemaliges Mitglied";
  const name = member.displayName || "Unbenanntes Mitglied";
  return canWrite(member) ? name : `${name} (nicht mehr zuweisbar)`;
}
