import Application from "../models/applications.model.js";
import Enrollment from "../models/enrollment.model.js";
import EnrollmentRequest from "../models/enrollmentRequest.model.js";
import EventParticipationRequest from "../models/eventParticipationRequest.model.js";
import EventRegistration from "../models/eventRegistration.model.js";
import FollowUpTask from "../models/followUpTask.model.js";
import Interview from "../models/interview.model.js";
import PfePackRegistration from "../models/pfePackRegistration.model.js";

const recordDate = (record) => record.statusUpdatedAt || record.updatedAt || record.createdAt || null;
const referenceTitle = (reference) => reference && typeof reference === "object" ? reference.title || "" : "";

export async function getStudentActivity(student) {
  const email = typeof student.email === "string" ? student.email.trim().toLowerCase() : "";
  const [
    applications,
    trainingRequests,
    enrollments,
    pfeRegistrations,
    eventRequests,
    eventRegistrations,
    interviews,
    followUpTasks,
  ] = await Promise.all([
    Application.find({ studentId: student._id })
      .select("offerId status createdAt updatedAt")
      .populate("offerId", "title")
      .sort({ updatedAt: -1, createdAt: -1 })
      .lean(),
    EnrollmentRequest.find({ student: student._id })
      .select("formation mode message status createdAt updatedAt")
      .populate("formation", "title")
      .sort({ updatedAt: -1, createdAt: -1 })
      .lean(),
    Enrollment.find({ student: student._id })
      .select("formation overallStatus weekProgress createdAt updatedAt")
      .populate("formation", "title")
      .sort({ updatedAt: -1, createdAt: -1 })
      .lean(),
    email
      ? PfePackRegistration.find({ email })
        .select("program status contactNote callbackNote callbackAt statusUpdatedAt createdAt updatedAt")
        .sort({ updatedAt: -1, createdAt: -1 })
        .lean()
      : [],
    email
      ? EventParticipationRequest.find({ email })
        .select("source eventTitle eventStartsAt subject message status statusUpdatedAt createdAt updatedAt")
        .sort({ updatedAt: -1, createdAt: -1 })
        .lean()
      : [],
    EventRegistration.find({ student: student._id })
      .select("event status createdAt updatedAt")
      .populate("event", "title startsAt")
      .sort({ updatedAt: -1, createdAt: -1 })
      .lean(),
    Interview.find({ studentId: student._id })
      .select("applicationId status scheduledAt mode createdAt updatedAt")
      .populate({
        path: "applicationId",
        select: "offerId",
        populate: { path: "offerId", select: "title" },
      })
      .sort({ updatedAt: -1, createdAt: -1 })
      .lean(),
    FollowUpTask.find({ studentId: student._id })
      .select("type title description activityDate dueDate status createdAt updatedAt")
      .sort({ activityDate: -1, createdAt: -1 })
      .lean(),
  ]);

  const activities = [
    ...applications.map((record) => ({
      id: `application:${record._id}`,
      type: "application",
      title: referenceTitle(record.offerId),
      status: record.status,
      date: recordDate(record),
    })),
    ...trainingRequests.map((record) => ({
      id: `training-request:${record._id}`,
      type: "trainingRequest",
      title: referenceTitle(record.formation),
      status: record.status,
      mode: record.mode,
      description: record.message,
      date: recordDate(record),
    })),
    ...enrollments.map((record) => ({
      id: `enrollment:${record._id}`,
      type: "enrollment",
      title: referenceTitle(record.formation),
      status: record.overallStatus,
      completedWeeks: Array.isArray(record.weekProgress)
        ? record.weekProgress.filter((week) => week.status === "done").length
        : 0,
      totalWeeks: Array.isArray(record.weekProgress) ? record.weekProgress.length : 0,
      date: recordDate(record),
    })),
    ...pfeRegistrations.map((record) => ({
      id: `pfe-registration:${record._id}`,
      type: record.program === "summer-camp" ? "summerCamp" : "pfePack",
      status: record.status || "new",
      callbackAt: record.callbackAt || null,
      description: [record.contactNote, record.callbackNote].filter(Boolean).join(" · "),
      date: recordDate(record),
    })),
    ...eventRequests.map((record) => ({
      id: `event-request:${record._id}`,
      type: record.source === "contact" ? "contactMessage" : "eventRequest",
      title: record.eventTitle || record.subject || "",
      status: record.status,
      source: record.source,
      scheduledAt: record.eventStartsAt || null,
      description: record.message || "",
      date: recordDate(record),
    })),
    ...eventRegistrations.map((record) => ({
      id: `event-registration:${record._id}`,
      type: "eventRegistration",
      title: referenceTitle(record.event),
      status: record.status,
      scheduledAt: record.event?.startsAt || null,
      date: recordDate(record),
    })),
    ...interviews.map((record) => ({
      id: `interview:${record._id}`,
      type: "interview",
      title: referenceTitle(record.applicationId?.offerId),
      status: record.status,
      scheduledAt: record.scheduledAt || null,
      mode: record.mode,
      date: recordDate(record),
    })),
    ...followUpTasks.map((record) => ({
      id: `follow-up:${record._id}`,
      type: "followUp",
      title: record.title,
      status: record.status,
      description: record.description || "",
      dueDate: record.dueDate || null,
      date: record.activityDate || recordDate(record),
    })),
  ];

  activities.sort((first, second) => (
    new Date(second.date || 0).getTime() - new Date(first.date || 0).getTime()
  ));
  return activities;
}
