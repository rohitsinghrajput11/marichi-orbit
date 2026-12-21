const BASE = `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#fff">
  <div style="background:#111827;padding:20px 32px;border-radius:8px 8px 0 0">
    <span style="color:#fff;font-size:18px;font-weight:700;letter-spacing:-0.5px">Marichi Orbit</span>
  </div>
  <div style="padding:32px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px">
    {{CONTENT}}
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0"/>
    <p style="color:#9ca3af;font-size:12px;margin:0">You received this email from Marichi Orbit. If you have questions, reply to this email.</p>
  </div>
</div>`;

function wrap(content: string) {
  return BASE.replace("{{CONTENT}}", content);
}

function btn(text: string, url: string) {
  return `<a href="${url}" style="display:inline-block;background:#111827;color:#fff;text-decoration:none;padding:12px 24px;border-radius:6px;font-weight:600;font-size:14px;margin:20px 0">${text}</a>`;
}

export function passwordResetEmail(name: string, resetUrl: string) {
  return wrap(`
    <h2 style="margin:0 0 8px;color:#111827;font-size:20px">Reset your password</h2>
    <p style="color:#374151;margin:0 0 4px">Hi ${name},</p>
    <p style="color:#374151">Someone requested a password reset for your Marichi Orbit account. Click the button below to set a new password. This link expires in 30 minutes.</p>
    ${btn("Reset Password", resetUrl)}
    <p style="color:#6b7280;font-size:13px">If you didn't request this, ignore this email — your password won't change.</p>
  `);
}

export function inviteEmail(name: string, orgName: string, inviterName: string, inviteUrl: string) {
  return wrap(`
    <h2 style="margin:0 0 8px;color:#111827;font-size:20px">You're invited to ${orgName}</h2>
    <p style="color:#374151;margin:0 0 4px">Hi ${name},</p>
    <p style="color:#374151">${inviterName} has invited you to join <strong>${orgName}</strong> on Marichi Orbit. Click the button below to accept the invitation and set your password.</p>
    ${btn("Accept Invitation", inviteUrl)}
    <p style="color:#6b7280;font-size:13px">This invitation link expires in 72 hours.</p>
  `);
}

export function clientOtpEmail(code: string) {
  return wrap(`
    <h2 style="margin:0 0 8px;color:#111827;font-size:20px">Your login code</h2>
    <p style="color:#374151">Use the code below to sign in to your Marichi Orbit client portal. It expires in 10 minutes.</p>
    <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:24px;text-align:center;margin:20px 0">
      <span style="font-size:36px;font-weight:700;letter-spacing:8px;color:#111827;font-family:monospace">${code}</span>
    </div>
    <p style="color:#6b7280;font-size:13px">If you didn't request this code, ignore this email.</p>
  `);
}

export function leaveRequestEmail(adminName: string, employeeName: string, leaveType: string, startDate: string, endDate: string, days: number, reason: string, reviewUrl: string) {
  return wrap(`
    <h2 style="margin:0 0 8px;color:#111827;font-size:20px">Leave request from ${employeeName}</h2>
    <p style="color:#374151;margin:0 0 16px">Hi ${adminName}, a new leave request needs your approval.</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      <tr><td style="padding:8px 0;color:#6b7280;width:40%">Employee</td><td style="padding:8px 0;color:#111827;font-weight:600">${employeeName}</td></tr>
      <tr><td style="padding:8px 0;color:#6b7280">Leave type</td><td style="padding:8px 0;color:#111827;font-weight:600">${leaveType}</td></tr>
      <tr><td style="padding:8px 0;color:#6b7280">From</td><td style="padding:8px 0;color:#111827;font-weight:600">${startDate}</td></tr>
      <tr><td style="padding:8px 0;color:#6b7280">To</td><td style="padding:8px 0;color:#111827;font-weight:600">${endDate}</td></tr>
      <tr><td style="padding:8px 0;color:#6b7280">Days</td><td style="padding:8px 0;color:#111827;font-weight:600">${days} day${days !== 1 ? "s" : ""}</td></tr>
      ${reason ? `<tr><td style="padding:8px 0;color:#6b7280">Reason</td><td style="padding:8px 0;color:#111827">${reason}</td></tr>` : ""}
    </table>
    ${btn("Review Request", reviewUrl)}
  `);
}

export function leaveStatusEmail(employeeName: string, status: "approved" | "rejected", leaveType: string, startDate: string, endDate: string, days: number, comment?: string) {
  const approved = status === "approved";
  return wrap(`
    <h2 style="margin:0 0 8px;color:#111827;font-size:20px">Leave request ${approved ? "approved" : "rejected"}</h2>
    <p style="color:#374151;margin:0 0 16px">Hi ${employeeName}, your leave request has been ${approved ? "<strong style='color:#16a34a'>approved</strong>" : "<strong style='color:#dc2626'>rejected</strong>"}.</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      <tr><td style="padding:8px 0;color:#6b7280;width:40%">Leave type</td><td style="padding:8px 0;color:#111827;font-weight:600">${leaveType}</td></tr>
      <tr><td style="padding:8px 0;color:#6b7280">From</td><td style="padding:8px 0;color:#111827;font-weight:600">${startDate}</td></tr>
      <tr><td style="padding:8px 0;color:#6b7280">To</td><td style="padding:8px 0;color:#111827;font-weight:600">${endDate}</td></tr>
      <tr><td style="padding:8px 0;color:#6b7280">Days</td><td style="padding:8px 0;color:#111827;font-weight:600">${days} day${days !== 1 ? "s" : ""}</td></tr>
    </table>
    ${comment ? `<div style="background:#f9fafb;border-left:3px solid #e5e7eb;padding:12px 16px;margin:16px 0;color:#374151;font-size:14px">${comment}</div>` : ""}
  `);
}

export function taskAssignedEmail(assigneeName: string, taskTitle: string, projectName: string, dueDate: string | null, assignerName: string, taskUrl: string) {
  return wrap(`
    <h2 style="margin:0 0 8px;color:#111827;font-size:20px">New task assigned to you</h2>
    <p style="color:#374151;margin:0 0 16px">Hi ${assigneeName}, ${assignerName} assigned you a task.</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      <tr><td style="padding:8px 0;color:#6b7280;width:40%">Task</td><td style="padding:8px 0;color:#111827;font-weight:600">${taskTitle}</td></tr>
      <tr><td style="padding:8px 0;color:#6b7280">Project</td><td style="padding:8px 0;color:#111827">${projectName}</td></tr>
      ${dueDate ? `<tr><td style="padding:8px 0;color:#6b7280">Due date</td><td style="padding:8px 0;color:#111827">${dueDate}</td></tr>` : ""}
    </table>
    ${btn("View Task", taskUrl)}
  `);
}

export function invoiceEmail(clientName: string, invoiceNumber: string, amount: string, dueDate: string, projectName: string, invoiceUrl: string) {
  return wrap(`
    <h2 style="margin:0 0 8px;color:#111827;font-size:20px">Invoice ${invoiceNumber}</h2>
    <p style="color:#374151;margin:0 0 16px">Hi ${clientName}, please find your invoice details below.</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      <tr><td style="padding:8px 0;color:#6b7280;width:40%">Invoice</td><td style="padding:8px 0;color:#111827;font-weight:600">${invoiceNumber}</td></tr>
      <tr><td style="padding:8px 0;color:#6b7280">Project</td><td style="padding:8px 0;color:#111827">${projectName}</td></tr>
      <tr><td style="padding:8px 0;color:#6b7280">Amount</td><td style="padding:8px 0;color:#111827;font-weight:700;font-size:16px">${amount}</td></tr>
      <tr><td style="padding:8px 0;color:#6b7280">Due date</td><td style="padding:8px 0;color:#dc2626;font-weight:600">${dueDate}</td></tr>
    </table>
    ${btn("View Invoice", invoiceUrl)}
  `);
}

export function forcePasswordResetEmail(name: string, resetUrl: string) {
  return wrap(`
    <h2 style="margin:0 0 8px;color:#111827;font-size:20px">Password reset required</h2>
    <p style="color:#374151;margin:0 0 4px">Hi ${name},</p>
    <p style="color:#374151">An administrator has requested a password reset for your account. Please click the button below to set a new password.</p>
    ${btn("Reset Password", resetUrl)}
    <p style="color:#6b7280;font-size:13px">If you have questions, contact your administrator.</p>
  `);
}

export function blockedTaskEmail(assigneeName: string, tasks: { title: string; projectName: string; reason?: string; taskUrl: string }[]) {
  const rows = tasks
    .map(
      (t) => `
    <tr style="border-bottom:1px solid #f3f4f6">
      <td style="padding:10px 8px;color:#111827;font-weight:600;font-size:13px">
        <a href="${t.taskUrl}" style="color:#111827;text-decoration:none">${t.title}</a>
      </td>
      <td style="padding:10px 8px;color:#374151;font-size:13px">${t.projectName}</td>
      <td style="padding:10px 8px;color:#dc2626;font-size:12px">${t.reason || "—"}</td>
    </tr>`
    )
    .join("");
  return wrap(`
    <h2 style="margin:0 0 8px;color:#111827;font-size:20px">You have blocked tasks</h2>
    <p style="color:#374151;margin:0 0 20px">Hi ${assigneeName}, the following task${tasks.length === 1 ? " is" : "s are"} blocked and need${tasks.length === 1 ? "s" : ""} your attention. Please resolve the blocker or update the team.</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px">
      <thead>
        <tr style="background:#f9fafb">
          <th style="padding:8px;text-align:left;color:#6b7280;font-weight:600;border-bottom:2px solid #e5e7eb">Task</th>
          <th style="padding:8px;text-align:left;color:#6b7280;font-weight:600;border-bottom:2px solid #e5e7eb">Project</th>
          <th style="padding:8px;text-align:left;color:#6b7280;font-weight:600;border-bottom:2px solid #e5e7eb">Reason</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <p style="color:#6b7280;font-size:12px;margin-top:20px">Log in to Marichi Orbit to update your tasks.</p>
  `);
}

export function overdueTasksEmail(assigneeName: string, tasks: { title: string; projectName: string; dueDate: string; taskUrl: string }[]) {
  const rows = tasks
    .map(
      (t) => `
    <tr style="border-bottom:1px solid #f3f4f6">
      <td style="padding:10px 8px;color:#111827;font-weight:600;font-size:13px">
        <a href="${t.taskUrl}" style="color:#111827;text-decoration:none">${t.title}</a>
      </td>
      <td style="padding:10px 8px;color:#374151;font-size:13px">${t.projectName}</td>
      <td style="padding:10px 8px;color:#dc2626;font-weight:600;font-size:13px;white-space:nowrap">${t.dueDate}</td>
    </tr>`
    )
    .join("");
  return wrap(`
    <h2 style="margin:0 0 8px;color:#111827;font-size:20px">You have overdue tasks</h2>
    <p style="color:#374151;margin:0 0 20px">Hi ${assigneeName}, the following task${tasks.length === 1 ? " is" : "s are"} past their due date. Please update or complete ${tasks.length === 1 ? "it" : "them"} as soon as possible.</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px">
      <thead>
        <tr style="background:#f9fafb">
          <th style="padding:8px;text-align:left;color:#6b7280;font-weight:600;border-bottom:2px solid #e5e7eb">Task</th>
          <th style="padding:8px;text-align:left;color:#6b7280;font-weight:600;border-bottom:2px solid #e5e7eb">Project</th>
          <th style="padding:8px;text-align:left;color:#6b7280;font-weight:600;border-bottom:2px solid #e5e7eb">Due date</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <p style="color:#6b7280;font-size:12px;margin-top:20px">Log in to Marichi Orbit to update your tasks.</p>
  `);
}

export function genericEmail(subject: string, body: string) {
  const isHtml = /<[a-z][\s\S]*>/i.test(body);
  const content = isHtml ? body : `<p style="color:#374151;line-height:1.6">${body.replace(/\n/g, "<br/>")}</p>`;
  return wrap(`
    <h2 style="margin:0 0 16px;color:#111827;font-size:20px">${subject}</h2>
    ${content}
  `);
}

export function clientProposalEmail(clientName: string, companyName: string, presentationUrl: string | null) {
  const company = companyName || clientName;
  const slides = ["Our Services","Our Methodology","Understanding Your Needs","Project Roadmap","Our Team","Technology Stack","Quality & Security","Next Steps"];
  const slideList = slides.map((s) => `<li style="padding:4px 0;color:#374151;font-size:14px">${s}</li>`).join("");
  const ctaBlock = presentationUrl
    ? btn("View Your Proposal Presentation →", presentationUrl)
    : `<div style="background:#fef3c7;border:1px solid #fbbf24;border-radius:6px;padding:16px;margin:20px 0;font-size:14px;color:#92400e">Your proposal presentation will be shared with you shortly by our team.</div>`;
  return wrap(`
    <h2 style="margin:0 0 8px;color:#111827;font-size:22px">Welcome to Marichi Solutions, ${clientName}!</h2>
    <p style="color:#374151;margin:0 0 16px">We're thrilled to have <strong>${company}</strong> onboard. We've put together a personalized 10-slide proposal outlining how we'll work together.</p>
    <div style="background:#f8fafc;border:1px solid #e5e7eb;border-radius:8px;padding:20px;margin:20px 0">
      <p style="margin:0 0 12px;font-weight:600;color:#111827;font-size:15px">What's inside your proposal:</p>
      <ul style="margin:0;padding-left:20px">
        <li style="padding:4px 0;color:#374151;font-size:14px"><strong>Cover</strong> — Your personalized introduction</li>
        ${slideList}
      </ul>
    </div>
    ${ctaBlock}
    <p style="color:#374151;font-size:14px;margin:16px 0 4px">Our team will reach out within <strong>24 hours</strong> to schedule your kick-off call.</p>
    <p style="color:#111827;font-weight:600;font-size:14px;margin:16px 0 0">— The Marichi Solutions Team</p>
  `);
}
