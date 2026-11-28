import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { Organization } from "../organizations/organization.model.js";
import { Project } from "../projects/project.model.js";
import { loadVisibleProject } from "../roles/authorization.service.js";
import { RoleBinding } from "../roles/role-binding.model.js";
import { User } from "../users/user.model.js";
import { ALLOWED_PARENTS, createWorkItem } from "../work-items/work-item.service.js";

const DAY = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const PRIORITY: Record<string, string> = { critical: "critical", urgent: "critical", high: "high", medium: "medium", normal: "medium", low: "low" };
const TYPES: Record<string, string> = { bug: "bug", story: "user_story", feature: "feature", epic: "epic", task: "task", deliverable: "deliverable", request: "client_request" };

type Parsed = {
  title: string;
  projectCode?: string;
  mention?: string;
  dueDate?: string;
  priority?: string;
  type?: string;
  estimateHours?: number;
  dateText?: string;
};

const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

export function parseText(text: string, today: string): Parsed {
  let rest = ` ${text} `;
  const take = (re: RegExp) => {
    const m = rest.match(re);
    if (m) rest = rest.replace(m[0], " ");
    return m;
  };
  const out: Parsed = { title: "" };

  const project = take(/\s#([A-Za-z][A-Za-z0-9]{1,9}-\d{1,5})(?=\s)/);
  if (project) out.projectCode = project[1]!.toUpperCase();
  const mention = take(/\s@([\w.\-]+)(?=\s)/);
  if (mention) out.mention = mention[1]!.toLowerCase();
  const bang = take(/\s(!{2,3})(?=\s)/);
  if (bang) out.priority = bang[1]!.length === 3 ? "critical" : "high";
  const prio = take(/\s!(critical|urgent|high|medium|normal|low)(?=\s)/i);
  if (prio) out.priority = PRIORITY[prio[1]!.toLowerCase()];
  const type = take(/\s\/(bug|story|feature|epic|task|deliverable|request)(?=\s)/i);
  if (type) out.type = TYPES[type[1]!.toLowerCase()];
  const est = take(/\s~(\d+(?:\.\d+)?)\s?h(?:ours?|rs?)?(?=\s)/i);
  if (est) out.estimateHours = Number(est[1]);

  const base = Date.parse(`${today}T00:00:00Z`);
  const weekday = new Date(base).getUTCDay();
  const resolve = (): [RegExp, (m: RegExpMatchArray) => number | null][] => [
    [/\s(?:due\s+|by\s+|on\s+)?(today|tod|eod)(?=\s)/i, () => base],
    [/\s(?:due\s+|by\s+|on\s+)?(tomorrow|tmr|tmrw)(?=\s)/i, () => base + DAY],
    [/\s(?:due\s+|by\s+)?next\s+week(?=\s)/i, () => base + (((8 - weekday) % 7) || 7) * DAY],
    [/\s(?:due\s+|by\s+)?in\s+(\d{1,3})\s+(day|days|week|weeks)(?=\s)/i, (m) => base + Number(m[1]) * (m[2]!.startsWith("week") ? 7 : 1) * DAY],
    [/\s(?:due\s+|by\s+)?(\d{4})-(\d{2})-(\d{2})(?=\s)/, (m) => Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))],
    [/\s(?:due\s+|by\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=\s)/, (m) => {
      const year = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : new Date(base).getUTCFullYear();
      let t = Date.UTC(year, Number(m[2]) - 1, Number(m[1]));
      if (!m[3] && t < base) t = Date.UTC(year + 1, Number(m[2]) - 1, Number(m[1]));
      return t;
    }],
    [/\s(?:due\s+|by\s+|on\s+)?(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?=\s)/i, (m) => {
      const year = new Date(base).getUTCFullYear();
      let t = Date.UTC(year, MONTHS.indexOf(m[2]!.toLowerCase().slice(0, 3)), Number(m[1]));
      if (t < base) t = Date.UTC(year + 1, MONTHS.indexOf(m[2]!.toLowerCase().slice(0, 3)), Number(m[1]));
      return t;
    }],
    [/\s(?:due\s+|by\s+|on\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?=\s)/i, (m) => {
      const year = new Date(base).getUTCFullYear();
      let t = Date.UTC(year, MONTHS.indexOf(m[1]!.toLowerCase().slice(0, 3)), Number(m[2]));
      if (t < base) t = Date.UTC(year + 1, MONTHS.indexOf(m[1]!.toLowerCase().slice(0, 3)), Number(m[2]));
      return t;
    }],
    [/\s(?:due\s+|by\s+|on\s+)?(?:next\s+)?(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|rsday|urday)?(?=\s)/i, (m) => {
      const target = WEEKDAYS.findIndex((d) => d.startsWith(m[1]!.toLowerCase().slice(0, 3)));
      return base + (((target - weekday + 7) % 7) || 7) * DAY;
    }],
  ];
  for (const [re, fn] of resolve()) {
    const m = rest.match(re);
    if (!m) continue;
    const t = fn(m);
    if (t === null || Number.isNaN(t)) continue;
    out.dueDate = iso(t);
    out.dateText = m[0].trim();
    rest = rest.replace(m[0], " ");
    break;
  }
  out.title = rest.replace(/\s+/g, " ").trim();
  return out;
}

async function orgToday(orgId: any) {
  const org = await Organization.findById(orgId).select("timeZone").lean();
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: org?.timeZone || "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

async function resolveMention(user: AuthUser, project: any, mention: string) {
  if (mention === "me") return { user: await User.findById(user.id).select("name").lean(), warning: undefined };
  const people = await User.find({ orgId: user.orgId, status: "active", isExternal: false }).select("name email").lean();
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const hits = people.filter((p) => {
    const first = p.name.split(/\s+/)[0] ?? "";
    return norm(p.email.split("@")[0]!) === norm(mention) || norm(first) === norm(mention) || norm(p.name) === norm(mention) || p.email.toLowerCase() === mention;
  });
  if (hits.length === 1) return { user: hits[0], warning: undefined };
  if (hits.length > 1 && project) {
    const members = new Set((await RoleBinding.find({ projectId: project._id, status: "active", userId: { $in: hits.map((h) => h._id) } }).distinct("userId")).map(String));
    const inProject = hits.filter((h) => members.has(h._id.toString()));
    if (inProject.length === 1) return { user: inProject[0], warning: undefined };
    return { user: null, warning: `@${mention} matches ${hits.length} people. Use their email name, e.g. @${hits[0]!.email.split("@")[0]}` };
  }
  return { user: null, warning: `Nobody matches @${mention}` };
}

export async function preview(user: AuthUser, data: { text: string; projectId?: string }) {
  if (user.isExternal) throw new HttpError(403, "Not allowed");
  const parsed = parseText(data.text, await orgToday(user.orgId));
  const warnings: string[] = [];
  let project: any = null;
  if (parsed.projectCode) {
    const found = await Project.findOne({ orgId: user.orgId, code: parsed.projectCode }).lean();
    if (found) project = await loadVisibleProject(user, found._id.toString()).catch(() => null);
    if (!project) warnings.push(`No project ${parsed.projectCode} that you can see`);
  } else if (data.projectId) {
    project = await loadVisibleProject(user, data.projectId).catch(() => null);
  }
  if (!project && !parsed.projectCode) warnings.push("Add a project, e.g. #SVC-003");
  const assignee = parsed.mention ? await resolveMention(user, project, parsed.mention) : { user: null, warning: undefined };
  if (assignee.warning) warnings.push(assignee.warning);
  let type = parsed.type ?? "task";
  if (project && !ALLOWED_PARENTS[project.type]?.[type]?.includes(null)) {
    warnings.push(`${type.replace("_", " ")} is not used on ${project.type} projects, so this will be a task`);
    type = "task";
  }
  if (project?.type === "service" && !parsed.dueDate) warnings.push("Service projects need a due date, e.g. tomorrow or 5 Dec");
  if (!parsed.title) warnings.push("Add a title");
  return {
    title: parsed.title,
    project: project ? { _id: project._id, code: project.code, name: project.name, type: project.type } : null,
    assignee: assignee.user ? { _id: assignee.user._id, name: assignee.user.name } : null,
    dueDate: parsed.dueDate,
    dateText: parsed.dateText,
    priority: parsed.priority,
    type,
    estimateHours: parsed.estimateHours,
    warnings,
    ready: !!project && !!parsed.title && !assignee.warning && !(project.type === "service" && !parsed.dueDate),
  };
}

export async function quickAdd(user: AuthUser, data: { text: string; projectId?: string }) {
  const p = await preview(user, data);
  if (!p.ready) throw new HttpError(422, p.warnings[0] ?? "Could not understand that");
  const item = await createWorkItem(user, p.project!._id.toString(), {
    title: p.title.slice(0, 200),
    type: p.type,
    priority: p.priority,
    assigneeId: p.assignee?._id.toString(),
    dueDate: p.dueDate ? new Date(`${p.dueDate}T00:00:00Z`) : undefined,
    estimateHours: p.estimateHours,
  });
  return { _id: item._id, key: item.key, title: item.title, project: p.project };
}
