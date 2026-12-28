import { Project } from "./project.model.js";
import { WorkItem } from "../work-items/work-item.model.js";
import { User } from "../users/user.model.js";
import { sendEmail } from "../notifications/notification.service.js";

async function nextKey(projectId: any) {
  const project = await Project.findOneAndUpdate(
    { _id: projectId },
    { $inc: { taskSequence: 1 } },
    { returnDocument: "after" }
  );
  if (!project!.typeLockedAt) {
    await Project.updateOne({ _id: projectId }, { typeLockedAt: new Date() });
  }
  return `${project!.code}-${project!.taskSequence}`;
}

async function insert(base: Record<string, any>, title: string, extra: Record<string, any> = {}) {
  const key = await nextKey(base.projectId);
  return WorkItem.create({ ...base, key, title, ...extra });
}

export async function seedProjectWorkItems(projectId: string) {
  const project = await Project.findById(projectId).lean();
  if (!project) return;

  const isService = project.type === "service";
  const dueDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  const base = {
    projectId: project._id,
    orgId: project.orgId,
    createdBy: project.createdBy,
    reporterId: project.createdBy,
    watcherIds: [project.createdBy],
    ancestorIds: [],
    depth: 0,
    priority: "medium",
    dueDate,
    visibility: "internal",
  };

  // ── 1. Client Documents ───────────────────────────────────────────────────
  await insert(base, "Client Documents", {
    type: isService ? "client_request" : "task",
    status: "todo",
    visibility: "shared",
    description: `Please upload the following documents to complete onboarding:\n\n1. Certificate of Incorporation / Articles of Incorporation\n2. Business Registration Certificate or Business License\n3. Government-issued Business Tax Document (e.g., Tax Registration Certificate)\n4. Business Bank Statement\n5. Utility Bill\n\nUpload each document as an attachment to this task on your client portal.`,
  });

  // Email the client about required documents
  sendClientDocumentsEmail(project).catch((err) =>
    console.error("[seed] client docs email failed", err)
  );

  // ── 2. Onboarding ─────────────────────────────────────────────────────────
  await insert(base, "Onboarding", {
    type: "task",
    status: "todo",
    visibility: "internal",
    description: "Complete client onboarding process.",
  });

  // ── 3–9. Project delivery work items ──────────────────────────────────────
  const deliveryItems = [
    "Demo flow",
    "Client's feedback",
    "Engine (if required)",
    "API document",
    "Building flow",
    "Handover to client for feedback",
    "Make the changes (if any)",
  ];

  for (const title of deliveryItems) {
    await insert(base, title, {
      type: "task",
      status: "todo",
      visibility: "internal",
    });
  }
}

async function sendClientDocumentsEmail(project: any) {
  if (!project.clientId) return;
  const clientUser = await User.findOne({
    clientId: project.clientId,
    isExternal: true,
    isClientAdmin: true,
    status: "active",
  }).select("name email").lean();
  if (!clientUser?.email) return;

  const url = process.env.APP_BASE_URL ?? "http://localhost:3000";
  await sendEmail(
    clientUser.email,
    `Action Required: Documents Needed for ${project.name}`,
    `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
      <div style="background:#111827;padding:20px 32px;border-radius:8px 8px 0 0">
        <span style="color:#fff;font-size:18px;font-weight:700">Marichi Orbit</span>
      </div>
      <div style="padding:32px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px">
        <h2 style="margin:0 0 8px;color:#111827;font-size:20px">Documents Required</h2>
        <p style="color:#374151">Hi ${clientUser.name},</p>
        <p style="color:#374151">To proceed with your project <strong>${project.name}</strong>, we need the following documents from you. Please upload them through your client portal at your earliest convenience:</p>
        <ol style="color:#374151;line-height:1.8">
          <li>Certificate of Incorporation / Articles of Incorporation</li>
          <li>Business Registration Certificate or Business License</li>
          <li>Government-issued Business Tax Document (e.g., Tax Registration Certificate)</li>
          <li>Business Bank Statement</li>
          <li>Utility Bill</li>
        </ol>
        <a href="${url}/portal" style="display:inline-block;background:#111827;color:#fff;text-decoration:none;padding:12px 24px;border-radius:6px;font-weight:600;font-size:14px;margin:20px 0">Upload Documents →</a>
        <p style="color:#6b7280;font-size:13px">Log in with your email (${clientUser.email}) using a one-time code. If you have any questions, reply to this email.</p>
      </div>
    </div>`
  );
}
