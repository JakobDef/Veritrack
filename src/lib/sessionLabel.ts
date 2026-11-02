/** "mit Anna, Ben" for everyone in the session except the current user. */
export function sessionMateLabel(
  participantIds: string[],
  members: { id: string; displayName: string }[],
  selfId: string,
): string | null {
  const others = participantIds.filter((id) => id !== selfId);
  if (others.length === 0) return null;
  const names = others.map(
    (id) => members.find((member) => member.id === id)?.displayName ?? "Unbekannt",
  );
  return `mit ${names.join(", ")}`;
}
