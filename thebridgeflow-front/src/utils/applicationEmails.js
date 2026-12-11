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
