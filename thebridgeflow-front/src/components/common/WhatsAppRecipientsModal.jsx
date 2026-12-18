import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { MessageCircle } from "lucide-react";
import Modal from "./Modal.jsx";
import "./WhatsAppRecipientsModal.css";

function whatsappPhone(phone) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits && !digits.startsWith("216")) digits = `216${digits}`;
  return digits;
}

export default function WhatsAppRecipientsModal({ item, loadRecipients, onClose }) {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    loadRecipients(item.id)
      .then(({ data: response }) => {
        if (active) {
          setData(response);
          setError("");
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || t("whatsappAnnouncement.loadError"));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [item.id, loadRecipients, t]);

  const recipients = data?.recipients || [];
  const announcement = data?.announcement;
  return (
    <Modal title={t("whatsappAnnouncement.title")} onClose={onClose} maxWidth={560}>
      <div className="wa-recipients">
        <p className="wa-recipients__hint">{t("whatsappAnnouncement.instruction")}</p>
        {loading ? (
          <p role="status">{t("whatsappAnnouncement.loading")}</p>
        ) : error ? (
          <p className="wa-recipients__error" role="alert">{error}</p>
        ) : recipients.length === 0 ? (
          <p className="wa-recipients__empty">{t("whatsappAnnouncement.empty")}</p>
        ) : (
          <>
            <p className="wa-recipients__count">{t("whatsappAnnouncement.count", { count: recipients.length })}</p>
            <ul className="wa-recipients__list">
              {recipients.map((recipient) => {
                const phone = whatsappPhone(recipient.phone);
                const text = t("whatsappAnnouncement.message", {
                  name: recipient.name || "",
                  kind: t(`whatsappAnnouncement.${item.type}`),
                  title: announcement.title,
                  url: announcement.url,
                });
                return (
                  <li key={recipient._id}>
                    <div>
                      <strong>{recipient.name}</strong>
                      <small dir="ltr">{recipient.phone}</small>
                    </div>
                    <a
                      className="wa-recipients__open"
                      href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageCircle size={16} aria-hidden="true" />
                      {t("whatsappAnnouncement.openChat")}
                    </a>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </Modal>
  );
}
