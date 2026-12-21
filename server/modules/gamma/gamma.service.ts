import { sendEmail } from "../notifications/notification.service.js";
import { clientProposalEmail } from "../notifications/email-templates.js";

const GAMMA_API_KEY = process.env.GAMMA_API_KEY ?? "";
const GAMMA_API_URL = "https://api.gamma.app/v1/generate";

const SLIDE_OUTLINE = [
  "Cover slide — client name, company name, tagline: 'Your Digital Transformation Partner'",
  "About Marichi Solutions — who we are, our mission, years of experience, team size, and core values",
  "Our Services — software development, mobile apps, cloud solutions, UI/UX design, digital transformation consulting",
  "Our Methodology — Agile-first approach, sprint planning, continuous delivery, transparent communication at every step",
  "Understanding Your Needs — tailored engagement model, discovery phase, requirement workshops, stakeholder alignment",
  "Project Roadmap — phased delivery timeline: Discovery → Design → Development → Testing → Launch → Support",
  "Our Team — dedicated project manager, senior developers, QA engineers, and UI/UX designers assigned to your project",
  "Technology Stack — React, Next.js, Node.js, MongoDB, AWS/Azure, CI/CD pipelines, modern and scalable architecture",
  "Quality & Security — automated testing, code reviews, security audits, ISO-aligned practices, 99.9% uptime SLA",
  "Next Steps — sign the engagement, kick-off meeting in 3 days, start discovery within 1 week. Contact us to begin!",
];

function buildPrompt(clientName: string, companyName: string) {
  const company = companyName || clientName;
  return (
    `Create a 10-slide professional business proposal presentation for a client named ${clientName} from ${company}. ` +
    `The proposal is from Marichi Solutions, a software development and digital transformation company. ` +
    `Make each slide visually engaging with a modern dark-navy and white colour scheme. ` +
    `Slide topics in order:\n` +
    SLIDE_OUTLINE.map((s, i) => `${i + 1}. ${s}`).join("\n")
  );
}

export async function generateProposal(clientName: string, companyName: string): Promise<string | null> {
  if (!GAMMA_API_KEY) {
    console.warn("[Gamma] GAMMA_API_KEY not set — skipping proposal generation");
    return null;
  }
  try {
    const res = await fetch(GAMMA_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${GAMMA_API_KEY}` },
      body: JSON.stringify({
        prompt: buildPrompt(clientName, companyName),
        format: "presentation",
        slides: 10,
        theme: "dark",
      }),
    });
    if (!res.ok) {
      const err = await res.text();
      console.error("[Gamma] API error", res.status, err);
      return null;
    }
    const data: any = await res.json();
    return data.url ?? data.presentation_url ?? data.link ?? null;
  } catch (err) {
    console.error("[Gamma] fetch failed", err);
    return null;
  }
}

const AGREEMENT_SLIDES = [
  "Cover — project name, client company, Marichi Solutions, date",
  "Project Overview — purpose, scope summary, key objectives and success criteria",
  "Scope of Work — detailed list of deliverables, features, and modules included",
  "Project Timeline — phase-by-phase delivery plan with milestones and deadlines",
  "Team Structure — project manager, developers, QA, designers assigned to this project",
  "Technology Stack — tech choices and architecture overview for this specific project",
  "Quality Assurance — testing approach, review cycles, bug resolution process",
  "Communication Plan — meeting cadence, reporting, escalation path, tools used",
  "Commercial Terms — pricing summary, billing model, payment schedule",
  "Sign-off & Next Steps — acceptance criteria, sign-off process, go-live plan",
];

export async function generateProjectAgreement(projectName: string, projectType: string): Promise<string | null> {
  if (!GAMMA_API_KEY) {
    console.warn("[Gamma] GAMMA_API_KEY not set — skipping project agreement");
    return null;
  }
  const prompt =
    `Create a 10-slide professional project agreement presentation for a project named "${projectName}" (${projectType} project). ` +
    `This is from Marichi Solutions, a software development company. Modern dark-navy and white design. ` +
    `Slide topics:\n` +
    AGREEMENT_SLIDES.map((s, i) => `${i + 1}. ${s}`).join("\n");
  try {
    const res = await fetch(GAMMA_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${GAMMA_API_KEY}` },
      body: JSON.stringify({ prompt, format: "presentation", slides: 10, theme: "dark" }),
    });
    if (!res.ok) { console.error("[Gamma] agreement error", res.status, await res.text()); return null; }
    const data: any = await res.json();
    return data.url ?? data.presentation_url ?? data.link ?? null;
  } catch (err) {
    console.error("[Gamma] agreement fetch failed", err);
    return null;
  }
}

export async function sendProposalToClient(
  clientName: string,
  companyName: string,
  clientEmail: string
): Promise<void> {
  if (!clientEmail) return;
  const presentationUrl = await generateProposal(clientName, companyName);
  const html = clientProposalEmail(clientName, companyName, presentationUrl);
  await sendEmail(clientEmail, `Your Proposal from Marichi Solutions — Welcome, ${clientName}!`, html);
}
