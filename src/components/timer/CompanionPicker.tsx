"use client";

import { Avatar } from "@/components/ui/Avatar";
import { canTrackTime } from "@/lib/permissions";
import { roleColorVar } from "@/lib/roleColors";
import { cn } from "@/lib/cn";
import type { BandMember } from "@/types/models";

/**
 * Multi-select of bandmates who can track. Viewers and the current user are
 * omitted. Optional: an empty band (just you) renders nothing.
 */
export function CompanionPicker({
  members,
  selfId,
  value,
  onChange,
}: {
  members: BandMember[];
  selfId: string;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const options = members
    .filter((member) => member.id !== selfId && canTrackTime(member))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, "de"));

  if (options.length === 0) return null;

  function toggle(id: string) {
    onChange(value.includes(id) ? value.filter((item) => item !== id) : [...value, id]);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-muted text-xs">Mit dabei (optional)</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((member) => {
          const selected = value.includes(member.id);
          return (
            <button
              key={member.id}
              type="button"
              onClick={() => toggle(member.id)}
              aria-pressed={selected}
              className={cn(
                "border-border inline-flex min-h-11 items-center gap-1.5 rounded-full border px-2 py-1 text-xs transition-colors md:min-h-0",
                selected
                  ? "border-accent bg-accent-soft text-accent"
                  : "text-muted hover:border-border-strong hover:text-text",
              )}
            >
              <Avatar
                name={member.displayName}
                src={member.photoURL}
                color={roleColorVar(member.roleColor)}
                size="xs"
              />
              {member.displayName}
            </button>
          );
        })}
      </div>
    </div>
  );
}
