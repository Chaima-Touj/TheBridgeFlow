import { useTranslation } from "react-i18next";
import { FiActivity } from "react-icons/fi";
import { RequestStatusBadge } from "./RequestStatus.jsx";
import "./StudentActivity.css";

function formatDateTime(value, locale) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
}

const ACTIVITY_STATUS_KEYS = {
  "en attente": "pending",
  en_attente: "pending",
  "en cours": "inProgress",
  "acceptée": "accepted",
  "refusée": "rejected",
  not_started: "notStarted",
  in_progress: "inProgress",
  completed: "completed",
  registered: "registered",
  cancelled: "cancelled",
  "proposé": "proposed",
  "confirmé": "confirmed",
  "annulé": "cancelled",
  "terminé": "completed",
  pending: "pending",
};

function activityStatusKey(status) {
  return typeof status === "string" ? ACTIVITY_STATUS_KEYS[status.toLowerCase()] || "" : "";
}

export default function StudentActivity({ activities = [], locale }) {
  const { t } = useTranslation();

  const activityDetails = (item) => {
    const details = [];
    if (item.mode) {
      const modeKey = ["en ligne", "online"].includes(item.mode.toLowerCase()) ? "online" : "onsite";
      details.push(t(`adminUsers.activity.modes.${modeKey}`));
    }
    if (item.scheduledAt) {
      details.push(t("adminUsers.activity.scheduledFor", { date: formatDateTime(item.scheduledAt, locale) }));
    }
    if (item.callbackAt) {
      details.push(t("adminUsers.activity.callbackFor", { date: formatDateTime(item.callbackAt, locale) }));
    }
    if (item.dueDate) {
      details.push(t("adminUsers.activity.followUpDue", { date: formatDateTime(item.dueDate, locale) }));
    }
    if (item.totalWeeks > 0) {
      details.push(t("adminUsers.activity.progress", {
        completed: item.completedWeeks,
        total: item.totalWeeks,
      }));
    }
    if (item.description) details.push(item.description);
    return details.filter(Boolean);
  };
  const usesRequestStatus = (type) => (
    type === "pfePack"
    || type === "summerCamp"
    || type === "eventRequest"
    || type === "contactMessage"
  );

  return (
    <section className="student-activity">
      <header className="student-activity__header">
        <span className="student-activity__icon"><FiActivity aria-hidden="true" /></span>
        <h2>{t("adminUsers.activity.title")}</h2>
      </header>
      <p className="student-activity__count">
        {t("adminUsers.activity.count", { count: activities.length })}
      </p>
      {activities.length ? (
        <ol className="student-activity__list">
          {activities.map((item) => {
            const statusKey = activityStatusKey(item.status);
            const details = activityDetails(item);
            return (
              <li className="student-activity__item" key={item.id}>
                <div className="student-activity__main">
                  <span className="student-activity__type">
                    {t(`adminUsers.activity.types.${item.type}`)}
                  </span>
                  <h3>{item.title || t(`adminUsers.activity.types.${item.type}`)}</h3>
                  {details.length > 0 && (
                    <p className="student-activity__details">{details.join(" · ")}</p>
                  )}
                  <time className="student-activity__date" dateTime={item.date || undefined}>
                    {formatDateTime(item.date, locale) || "—"}
                  </time>
                </div>
                {item.status && (
                  usesRequestStatus(item.type)
                    ? <RequestStatusBadge status={item.status} className="student-activity__request-status" />
                    : (
                      <span className={`student-activity__status${statusKey ? ` student-activity__status--${statusKey}` : ""}`}>
                        {statusKey
                          ? t(`adminUsers.activity.status.${statusKey}`)
                          : item.status}
                      </span>
                    )
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="student-activity__empty">{t("adminUsers.activity.empty")}</p>
      )}
    </section>
  );
}
