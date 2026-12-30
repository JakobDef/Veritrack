const noticeWindow = 30 * 60_000;
const sessionWindow = 10 * 60_000;
const bandCalendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Vienna",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});

function dateValue(value) {
  return typeof value === "string" ? Date.parse(value) : NaN;
}

function bandClock(ms) {
  const values = Object.fromEntries(
    bandCalendar.formatToParts(ms).map(({ type, value }) => [type, value]),
  );
  return `${values.year}-${values.month}-${values.day}T${values.hour}`;
}

function dayAt(value) {
  const ms = dateValue(value);
  return Number.isFinite(ms) ? bandClock(ms).slice(0, 10) : null;
}

function dayDiff(left, right) {
  return (Date.parse(left) - Date.parse(right)) / 86_400_000;
}

export function endpointAllowed(value) {
  if (typeof value !== "string" || value.length > 4096) return false;
  try {
    const url = new URL(value);
    const allowed =
      ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"].includes(
        url.hostname,
      ) || url.hostname.endsWith(".notify.windows.com");
    return (
      allowed &&
      url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.hash &&
      (url.pathname !== "/" || !!url.search)
    );
  } catch {
    return false;
  }
}

function validKey(value, length) {
  if (typeof value !== "string" || !/^[\w-]+={0,2}$/.test(value)) return false;
  try {
    const decoded = atob(value.replaceAll("_", "/").replaceAll("-", "+"));
    return decoded.length === length && (length !== 65 || decoded.charCodeAt(0) === 4);
  } catch {
    return false;
  }
}

export function activeDevice(device, kind, eventAt) {
  return (
    typeof device.id === "string" &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(device.id) &&
    device.enabled === true &&
    Array.isArray(device.kinds) &&
    device.kinds.includes(kind) &&
    endpointAllowed(device.endpoint) &&
    validKey(device.p256dh, 65) &&
    validKey(device.auth, 16) &&
    dateValue(device.createdAt) <= eventAt
  );
}

export function activeMember(member) {
  return (
    member?.status === "active" && ["admin", "member", "viewer"].includes(member.permissionRole)
  );
}

export async function confirmedDevice(db, bandId, uid, expected, event) {
  const [member, device] = await Promise.all([
    db.get("bands", bandId, "members", uid),
    db.get("users", uid, "pushDevices", expected.id),
  ]);
  if (!activeMember(member) || !device || !activeDevice(device, event.kind, event.triggerMs))
    return false;
  if (
    member.permissionRole === "viewer" &&
    (event.kind.startsWith("task_") || event.kind === "project_due")
  )
    return false;
  return (
    device.endpoint === expected.endpoint &&
    device.p256dh === expected.p256dh &&
    device.auth === expected.auth
  );
}

function openUrl(band, extra) {
  const params = new URLSearchParams({ band, ...extra });
  return `/push-open?${params}`;
}

function taskKey(projectId, id) {
  return JSON.stringify([projectId, id]);
}

function assigned(task, uid) {
  const status = task.responses?.[uid]?.status;
  return (
    Array.isArray(task.assignedTo) &&
    task.assignedTo.includes(uid) &&
    status !== "declined" &&
    status !== "closed" &&
    !task.closedAssigneeIds?.includes?.(uid)
  );
}

function leadsProject(project, uid) {
  return Array.isArray(project?.ownerIds)
    ? project.ownerIds.includes(uid)
    : project?.ownerId === uid;
}

export function pushEvents({ bandId, uid, tasks, projects, notices, leadDays, now }) {
  const nowMs = now.getTime();
  const today = dayAt(now.toISOString());
  const byKey = new Map(tasks.map((task) => [taskKey(task.projectId, task.id), task]));
  const events = [];

  function add(kind, key, triggerMs, until, url, source = null) {
    if (!Number.isFinite(triggerMs) || triggerMs > nowMs || until <= nowMs) return;
    events.push({
      kind,
      key: JSON.stringify([bandId, kind, ...key]),
      triggerMs,
      until,
      url,
      source,
    });
  }

  for (const notice of notices) {
    if (notice.userId !== uid || !["session_started", "payout_recorded"].includes(notice.kind))
      continue;
    const at = dateValue(notice.createdAt);
    const session = notice.kind === "session_started";
    add(
      notice.kind,
      [notice.id],
      at,
      at + (session ? sessionWindow : noticeWindow),
      openUrl(bandId, { view: session ? "timer" : "inbox" }),
      session ? { type: "session", id: notice.sourceId } : null,
    );
  }

  function deadline(kind, key, dueDate, url, source) {
    const day = dayAt(dueDate);
    if (!day || !Number.isInteger(leadDays) || leadDays < 0 || leadDays > 30) return;
    const distance = dayDiff(day, today);
    if (distance < 0 || distance > leadDays || bandClock(nowMs) < `${today}T09`) return;
    const morning = firstInstant(`${today}T09`, nowMs);
    const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
    add(kind, [...key, day], morning, firstInstant(`${tomorrow}T00`, nowMs), url, {
      ...source,
      day,
    });
  }

  for (const task of tasks) {
    if (!assigned(task, uid) || task.status === "done") continue;
    const assignment = task.assignmentNoticeKeys?.[uid];
    const generation = [task.projectId ?? "", task.id, task.createTime];
    const key = [...generation, typeof assignment === "string" ? assignment : "initial"];
    const url = openUrl(bandId, { task: task.id, taskProject: task.projectId ?? "" });
    const source = {
      type: "task",
      id: task.id,
      projectId: task.projectId,
      createTime: task.createTime,
    };
    // The Firestore REST API returns server timestamps as ISO strings. Old UUIDs
    // have no trustworthy assignment date and must not trigger on unrelated edits.
    const assignedAt = dateValue(assignment);
    if (Number.isFinite(assignedAt)) {
      add("task_assigned", key, assignedAt, assignedAt + noticeWindow, url, {
        ...source,
        assignment,
      });
    }
    // A device may opt into deadline reminders independently of assignment pushes.
    deadline("task_due", key, task.dueDate, url, source);

    const prerequisites = Array.isArray(task.dependencies)
      ? task.dependencies.flatMap((ref) => {
          if (!ref || typeof ref.taskId !== "string") return [];
          const prerequisite = byKey.get(taskKey(ref.projectId, ref.taskId));
          return prerequisite ? [prerequisite] : [];
        })
      : [];
    if (prerequisites.length && prerequisites.every(({ status }) => status === "done")) {
      const latest = Math.max(
        ...prerequisites.map(({ completedAt }) => dateValue(completedAt) || 0),
      );
      if (latest > 0)
        add("task_released", [...key, latest], latest, latest + noticeWindow, url, {
          ...source,
          updateTime: task.updateTime,
          completedAt: latest,
        });
    }
  }

  for (const project of projects) {
    if (!leadsProject(project, uid) || project.status === "done") continue;
    deadline(
      "project_due",
      [project.id, project.createTime],
      project.dueDate,
      openUrl(bandId, { view: "project", taskProject: project.id }),
      { type: "project", id: project.id, createTime: project.createTime },
    );
  }
  return events;
}

export async function confirmedSource(db, bandId, uid, event, now = new Date()) {
  const { source } = event;
  if (!source) return true;
  const band = ["bands", bandId];
  if (source.type === "session") {
    if (typeof source.id !== "string" || !/^[a-zA-Z0-9_-]+$/.test(source.id)) return false;
    const copy = await db.get(...band, "timeEntries", source.id);
    return copy?.userId === uid && copy.endTime === null && !!copy.sessionId;
  }
  if (source.day) {
    const preferences = await db.get("users", uid, "notificationState", "preferences");
    const lead = preferences ? preferences.leadDays : 7;
    const distance = dayDiff(source.day, bandClock(now.getTime()).slice(0, 10));
    if (!Number.isInteger(lead) || distance < 0 || distance > lead) return false;
  }
  if (source.type === "project") {
    const project = await db.get(...band, "projects", source.id);
    return (
      leadsProject(project, uid) &&
      project.status !== "done" &&
      project.createTime === source.createTime &&
      dayAt(project.dueDate) === source.day
    );
  }
  const parent = source.projectId === null ? band : [...band, "projects", source.projectId];
  if (source.projectId !== null && !(await db.get(...parent))) return false;
  const task = await db.get(...parent, "tasks", source.id);
  if (
    !task ||
    task.createTime !== source.createTime ||
    task.status === "done" ||
    !assigned(task, uid)
  )
    return false;
  if (event.kind === "task_assigned") return task.assignmentNoticeKeys?.[uid] === source.assignment;
  if (event.kind === "task_due") return dayAt(task.dueDate) === source.day;
  if (task.updateTime !== source.updateTime) return false;
  const refs = Array.isArray(task.dependencies) ? task.dependencies : [];
  const prerequisites = await Promise.all(
    refs.map(async (ref) => {
      if (
        !ref ||
        typeof ref.taskId !== "string" ||
        (ref.projectId !== null && typeof ref.projectId !== "string")
      )
        return null;
      const parent = ref.projectId === null ? band : [...band, "projects", ref.projectId];
      if (ref.projectId !== null && !(await db.get(...parent))) return null;
      return db.get(...parent, "tasks", ref.taskId);
    }),
  );
  const present = prerequisites.filter(Boolean);
  const latest = Math.max(0, ...present.map(({ completedAt }) => dateValue(completedAt) || 0));
  return (
    present.length > 0 &&
    present.every(({ status }) => status === "done") &&
    latest === source.completedAt
  );
}

function firstInstant(clockHour, anchor) {
  // Search actual instants so changing clocks never shifts the 09:00 send.
  let low = anchor - 26 * 60 * 60_000;
  let high = anchor + 26 * 60 * 60_000;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (bandClock(mid) < clockHour) low = mid + 1;
    else high = mid;
  }
  return low;
}
