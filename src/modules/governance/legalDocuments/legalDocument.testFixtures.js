const sharedPublication = (version, effectiveAt) =>
  `Version: ${version}\nEffective date: ${new Date(effectiveAt).toISOString().slice(0, 10)}\nContact details and review route are stated for this test fixture.`;

const sections = {
  PRIVACY_NOTICE: [
    "# Privacy Notice",
    "## Who is responsible for your information and data controller identity",
    "## Personal information we collect",
    "## Purposes and lawful bases of processing",
    "## Service providers, payment processing, data sharing and disclosures",
    "## Storage, security and retention periods",
    "## Student and guardian privacy rights, access, correction and deletion",
    "Individuals may request access, request correction and request erasure of their personal information.",
    "## Cookies and website analytics",
    "## Personal data breaches and response procedure",
    "## Complaints and regulatory escalation",
    "## Contact details",
    "## Publication details",
    sharedPublication,
  ],
  STUDENT_TERMS: [
    "# Student Terms",
    "## Eligibility and registration",
    "## Programme access, online delivery and participation",
    "## Fees and payment",
    "## Cancellations, rescheduling and refunds",
    "## Student responsibilities and acceptable conduct",
    "## Intellectual property and use of Academy materials",
    "## Suspension and termination",
    "## Assessment, completion and certificates",
    "## Limitation of liability",
    "## Complaints and dispute resolution",
    "## Amendments to these terms",
    "## Publication details",
    sharedPublication,
  ],
  GUARDIAN_AUTHORIZATION: [
    "# Guardian Authorization",
    "## When guardian authorization is required",
    "## Student and guardian identity and relationship",
    "## Guardian declaration of authority",
    "## Authorization to register and participate",
    "## Acknowledgement of the Student Terms",
    "## Privacy information and consent",
    "## Verification and evidence requirements",
    "## Emergency contact information",
    "## Withdrawal or revocation",
    "## Authorization record",
    "## Publication details",
    sharedPublication,
  ],
};

export const getCompleteLegalDocumentTestContent = (
  documentType,
  version = "1.0.0",
  effectiveAt = new Date(),
  suffix = "",
) =>
  [...(sections[documentType] ?? ["# General Legal Notice", "## Publication details"]), sharedPublication(version, effectiveAt)]
    .join("\n\n") + (suffix ? "\n\n" + suffix : "");
