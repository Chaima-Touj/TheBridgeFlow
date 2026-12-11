import { jsPDF } from "jspdf";

export function getApplicationStudentEmails(applications = []) {
  const emailsByNormalizedAddress = new Map();

  applications.forEach((application) => {
    const email = application?.studentId?.email?.trim();
    const normalizedEmail = email?.toLowerCase();
    if (email && !emailsByNormalizedAddress.has(normalizedEmail)) {
      emailsByNormalizedAddress.set(normalizedEmail, email);
    }
  });

  return [...emailsByNormalizedAddress.values()];
}

export function buildApplicationStudentEmailsPdf(applications, { title, filename }) {
  const emails = getApplicationStudentEmails(applications);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.setProperties({ title });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text(title, 14, 16);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  const pageHeight = doc.internal.pageSize.getHeight();
  let y = 26;
  emails.forEach((email) => {
    const lines = doc.splitTextToSize(email, 182);
    if (y + lines.length * 5 > pageHeight - 10) {
      doc.addPage();
      y = 16;
    }
    doc.text(lines, 14, y);
    y += lines.length * 5 + 2;
  });
  return { doc, emails, title, filename };
}
