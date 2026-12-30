import {
  Timestamp,
  type DocumentData,
  type FirestoreDataConverter,
  type QueryDocumentSnapshot,
  type SnapshotOptions,
} from "firebase/firestore";
import { categoryColor, UNCATEGORIZED_COLOR } from "@/lib/categoryColors";
import { DEFAULT_LEAD_DAYS } from "@/lib/notifications";
import { taskMaterialUrl } from "@/lib/taskMaterials";
import { taskDateFromDay, taskDayInBand } from "@/lib/taskDates";
import type {
  Band,
  BandMember,
  Category,
  InviteCode,
  MemberStatus,
  PermissionRole,
  Payout,
  Project,
  ProjectStatus,
  Task,
  TaskPriority,
  TaskStatus,
  TaskResponse,
  TaskReference,
  TimeEntry,
  UserProfile,
} from "@/types/models";

/**
 * Converters map Firestore `Timestamp` to `Date` on read and strip the `id`
 * field on write (the id is the document key, storing it again would let the
 * two drift apart).
 *
 * `serverTimestamp()` resolves to `null` in the local echo of a write before
 * the server responds, so every date read goes through `toDate`, which falls
 * back to "now". Without that the UI briefly renders "Invalid Date" on the very
 * document the user just created.
 */

function toDate(value: unknown): Date {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return new Date();
}

function toDateOrNull(value: unknown): Date | null {
  if (value == null) return null;
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return null;
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function strOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function int(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** Drop `id` before writing; it lives in the document key. */
function stripId<T extends { id?: string }>(data: T): DocumentData {
  const { id: _id, ...rest } = data;
  void _id;
  return rest as DocumentData;
}

export const userConverter: FirestoreDataConverter<UserProfile> = {
  toFirestore: stripId,
  fromFirestore(snap: QueryDocumentSnapshot, options?: SnapshotOptions): UserProfile {
    const d = snap.data(options);
    return {
      id: snap.id,
      displayName: str(d.displayName, "Unbenannt"),
      email: str(d.email),
      photoURL: strOrNull(d.photoURL),
      createdAt: toDate(d.createdAt),
      bandIds: Array.isArray(d.bandIds)
        ? d.bandIds.filter((v): v is string => typeof v === "string")
        : [],
    };
  },
};

export const bandConverter: FirestoreDataConverter<Band> = {
  toFirestore: stripId,
  fromFirestore(snap: QueryDocumentSnapshot, options?: SnapshotOptions): Band {
    const d = snap.data(options);
    return {
      id: snap.id,
      name: str(d.name, "Unbenannte Band"),
      description: str(d.description),
      photoURL: strOrNull(d.photoURL),
      createdAt: toDate(d.createdAt),
      createdBy: str(d.createdBy),
      inviteCode: str(d.inviteCode),
      seeded: d.seeded === true,
      hourlyRateCents: int(d.hourlyRateCents, 0),
    };
  },
};

const PERMISSION_ROLES: PermissionRole[] = ["admin", "member", "viewer"];
const MEMBER_STATUSES: MemberStatus[] = ["active", "invited"];

export const memberConverter: FirestoreDataConverter<BandMember> = {
  toFirestore: stripId,
  fromFirestore(snap: QueryDocumentSnapshot, options?: SnapshotOptions): BandMember {
    const d = snap.data(options);
    const permissionRole = PERMISSION_ROLES.includes(d.permissionRole)
      ? (d.permissionRole as PermissionRole)
      : "member";
    const status = MEMBER_STATUSES.includes(d.status) ? (d.status as MemberStatus) : "active";
    return {
      id: snap.id,
      role: str(d.role),
      roleColor: str(d.roleColor),
      joinedAt: toDate(d.joinedAt),
      status,
      permissionRole,
      displayName: str(d.displayName, "Unbenannt"),
      photoURL: strOrNull(d.photoURL),
      viaInviteCode: strOrNull(d.viaInviteCode),
    };
  },
};

const PROJECT_STATUSES: ProjectStatus[] = ["active", "paused", "done"];

export const categoryConverter: FirestoreDataConverter<Category> = {
  toFirestore: stripId,
  fromFirestore(snap: QueryDocumentSnapshot, options?: SnapshotOptions): Category {
    const data = snap.data(options);
    return {
      id: snap.id,
      name: str(data.name, "Unbenannte Kategorie"),
      color: categoryColor(snap.id, data.color),
    };
  },
};

export const projectConverter: FirestoreDataConverter<Project> = {
  toFirestore: stripId,
  fromFirestore(snap: QueryDocumentSnapshot, options?: SnapshotOptions): Project {
    const d = snap.data(options);
    return {
      id: snap.id,
      name: str(d.name, "Unbenanntes Projekt"),
      description: str(d.description),
      status: PROJECT_STATUSES.includes(d.status) ? (d.status as ProjectStatus) : "active",
      color: UNCATEGORIZED_COLOR,
      createdAt: toDate(d.createdAt),
      createdBy: str(d.createdBy),
      dueDate: toDateOrNull(d.dueDate),
      categoryId: strOrNull(d.categoryId),
      ownerId: strOrNull(d.ownerId),
      ...(Array.isArray(d.ownerIds)
        ? { ownerIds: d.ownerIds.filter((id): id is string => typeof id === "string") }
        : {}),
    };
  },
};

const TASK_STATUSES: TaskStatus[] = ["todo", "in_progress", "done"];
const TASK_PRIORITIES: TaskPriority[] = ["low", "medium", "high"];

function taskResponses(d: DocumentData, assignedTo: string[]): Record<string, TaskResponse> {
  const responses = new Map(
    Object.entries(d.responses ?? {}).filter((pair): pair is [string, TaskResponse] => {
      const value = pair[1];
      return (
        typeof value === "object" &&
        value !== null &&
        "status" in value &&
        ["pending", "accepted", "declined", "closed"].includes(String(value.status)) &&
        "reason" in value &&
        typeof value.reason === "string"
      );
    }),
  );
  const closed = new Set(Array.isArray(d.closedAssigneeIds) ? d.closedAssigneeIds : []);
  // Only past exclusions affect direct assignments. An unanswered request is active.
  return Object.fromEntries(
    assignedTo.flatMap((id): [string, TaskResponse][] => {
      const response = responses.get(id);
      if (response?.status === "declined" || response?.status === "closed") return [[id, response]];
      if (closed.has(id)) return [[id, { status: "closed", reason: "" }]];
      return [];
    }),
  );
}

export const taskConverter: FirestoreDataConverter<Task> = {
  toFirestore: stripId,
  fromFirestore(snap: QueryDocumentSnapshot, options?: SnapshotOptions): Task {
    const d = snap.data(options);
    const assignedTo = Array.isArray(d.assignedTo)
      ? d.assignedTo.filter((v): v is string => typeof v === "string")
      : [];

    const due = toDateOrNull(d.dueDate);
    return {
      id: snap.id,
      title: str(d.title, "Ohne Titel"),
      description: str(d.description),
      materialLinks: Array.isArray(d.materialLinks)
        ? d.materialLinks
            .map((value: unknown) => (typeof value === "string" ? taskMaterialUrl(value) : null))
            .filter((value: string | null): value is string => value !== null)
        : [],
      status: TASK_STATUSES.includes(d.status) ? (d.status as TaskStatus) : "todo",
      assignedTo,
      dueDate: due ? taskDateFromDay(taskDayInBand(due)) : null,
      priority: TASK_PRIORITIES.includes(d.priority) ? (d.priority as TaskPriority) : "medium",
      createdAt: toDate(d.createdAt),
      bandId: str(d.bandId),
      projectId: strOrNull(d.projectId),
      createdBy: strOrNull(d.createdBy),
      responses: taskResponses(d, assignedTo),
      assignmentNoticeKeys: Object.fromEntries(
        Object.entries(d.assignmentNoticeKeys ?? {}).flatMap(([id, value]) => {
          if (!assignedTo.includes(id)) return [];
          if (value instanceof Timestamp) return [[id, value.toDate().toISOString()]];
          return typeof value === "string" ? [[id, value]] : [];
        }),
      ),
      completedAt: toDateOrNull(d.completedAt),
      dependencies: Array.isArray(d.dependencies)
        ? d.dependencies.filter(
            (ref): ref is TaskReference =>
              ref &&
              typeof ref.taskId === "string" &&
              (ref.projectId === null || typeof ref.projectId === "string"),
          )
        : [],
    };
  },
};

export const timeEntryConverter: FirestoreDataConverter<TimeEntry> = {
  toFirestore: stripId,
  fromFirestore(snap: QueryDocumentSnapshot, options?: SnapshotOptions): TimeEntry {
    const d = snap.data(options);
    return {
      id: snap.id,
      userId: str(d.userId),
      projectId: strOrNull(d.projectId),
      taskId: strOrNull(d.taskId),
      description: str(d.description),
      startTime: toDate(d.startTime),
      endTime: toDateOrNull(d.endTime),
      duration: typeof d.duration === "number" ? d.duration : null,
      createdAt: toDate(d.createdAt),
      payoutId: strOrNull(d.payoutId),
      sessionId: strOrNull(d.sessionId),
      participantIds: Array.isArray(d.participantIds)
        ? d.participantIds.filter((v): v is string => typeof v === "string")
        : [],
    };
  },
};

export const payoutConverter: FirestoreDataConverter<Payout> = {
  toFirestore: stripId,
  fromFirestore(snap: QueryDocumentSnapshot, options?: SnapshotOptions): Payout {
    const d = snap.data(options);
    return {
      id: snap.id,
      userId: str(d.userId),
      minutes: int(d.minutes),
      hourlyRateCents: int(d.hourlyRateCents),
      amountCents: int(d.amountCents),
      createdAt: toDate(d.createdAt),
      createdBy: str(d.createdBy),
    };
  },
};

export const inviteCodeConverter: FirestoreDataConverter<InviteCode> = {
  toFirestore: stripId,
  fromFirestore(snap: QueryDocumentSnapshot, options?: SnapshotOptions): InviteCode {
    const d = snap.data(options);
    return {
      id: snap.id,
      bandId: str(d.bandId),
      bandName: str(d.bandName),
      createdAt: toDate(d.createdAt),
    };
  },
};

export const noticeConverter: FirestoreDataConverter<{
  id: string;
  kind: string;
  sourceId: string;
  createdAt: Date | null;
}> = {
  toFirestore: stripId,
  fromFirestore(snap) {
    const data = snap.data();
    return {
      id: snap.id,
      kind: str(data.kind),
      sourceId: str(data.sourceId),
      createdAt: toDateOrNull(data.createdAt),
    };
  },
};

export const noticeReadConverter: FirestoreDataConverter<{ id: string }> = {
  toFirestore: stripId,
  fromFirestore: (snap) => ({ id: snap.id }),
};

export const noticePreferencesConverter: FirestoreDataConverter<{
  id: string;
  leadDays: number | null;
}> = {
  toFirestore: stripId,
  fromFirestore(snap) {
    const candidate: unknown = snap.data().leadDays;
    const leadDays =
      candidate === null
        ? null
        : typeof candidate === "number" &&
            Number.isInteger(candidate) &&
            candidate >= 0 &&
            candidate <= 30
          ? candidate
          : DEFAULT_LEAD_DAYS;
    return { id: snap.id, leadDays };
  },
};
