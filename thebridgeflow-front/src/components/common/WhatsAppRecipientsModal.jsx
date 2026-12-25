import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { MessageCircle } from "lucide-react";
import Modal from "./Modal.jsx";
import { formatWhatsAppPhone } from "../../utils/whatsappDisplay.js";
import "./WhatsAppRecipientsModal.css";

function whatsappPhone(phone) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits && !digits.startsWith("216")) digits = `216${digits}`;
  return digits;
}

export default function WhatsAppRecipientsModal({ item, loadRecipients, sendRecipients, onClose }) {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [sendResult, setSendResult] = useState(null);
  const isNews = item.type === "news" && typeof sendRecipients === "function";

  useEffect(() => {
    let active = true;
    loadRecipients(item.id)
      .then(({ data: response }) => {
        if (active) setData(response);
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || t("whatsappAnnouncement.loadError"));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [item.id, loadRecipients, t]);

  const recipients = data?.recipients || [];
  const selectableRecipients = isNews ? recipients.filter((recipient) => recipient.eligible) : [];
  const selectedSet = new Set(selectedIds);
  const allSelected = selectableRecipients.length > 0
    && selectableRecipients.every((recipient) => selectedSet.has(String(recipient._id)));
  const sendingBlocked = Boolean(data?.automaticCampaignPending);

  const toggleRecipient = (recipientId, checked) => {
    setSelectedIds((current) => {
      const currentSet = new Set(current);
      if (checked) currentSet.add(String(recipientId));
      else currentSet.delete(String(recipientId));
      return [...currentSet];
    });
  };

  const handleSendSelected = async () => {
    if (!isNews || selectedIds.length === 0 || !data?.sendingEnabled || sendingBlocked || sending) return;
    setSending(true);
    setSendError("");
    try {
      const { data: result } = await sendRecipients(item.id, selectedIds);
      const sentIds = new Set(selectedIds);
      setData((current) => current && ({
        ...current,
        recipients: current.recipients.map((recipient) => (
          sentIds.has(String(recipient._id))
            ? { ...recipient, eligible: false, ineligibleReason: "alreadyQueued", messageStatus: "pending" }
            : recipient
        )),
      }));
      setSendResult(result);
      setSelectedIds([]);
    } catch (requestError) {
      setSendError(requestError.response?.data?.message || t("whatsappAnnouncement.sendError"));
    } finally {
      setSending(false);
    }
  };

  const footer = isNews ? (
    <div className="wa-recipients__footer">
      <span>{t("whatsappAnnouncement.selectedCount", { count: selectedIds.length })}</span>
      <button
        type="button"
        className="btn btn-primary"
        onClick={handleSendSelected}
        disabled={
          selectedIds.length === 0
          || !data?.sendingEnabled
          || sendingBlocked
          || sending
        }
      >
        {sending
          ? t("whatsappAnnouncement.sending")
          : t("whatsappAnnouncement.sendSelected")}
      </button>
    </div>
  ) : undefined;

  return (
    <Modal
      title={t("whatsappAnnouncement.title")}
      onClose={onClose}
      maxWidth={isNews ? 700 : 560}
      footer={footer}
    >
      <div className="wa-recipients">
        <p className="wa-recipients__hint">
          {t(isNews ? "whatsappAnnouncement.selectionInstruction" : "whatsappAnnouncement.instruction")}
        </p>
        {loading ? (
          <p role="status">{t("whatsappAnnouncement.loading")}</p>
        ) : error ? (
          <p className="wa-recipients__error" role="alert">{error}</p>
        ) : recipients.length === 0 ? (
          <p className="wa-recipients__empty">
            {t(isNews ? "whatsappAnnouncement.emptyWithPhone" : "whatsappAnnouncement.empty")}
          </p>
        ) : (
          <>
            <p className="wa-recipients__count">
              {isNews
                ? t("whatsappAnnouncement.countSummary", {
                    count: recipients.length,
                    eligible: selectableRecipients.length,
                  })
                : t("whatsappAnnouncement.count", { count: recipients.length })}
            </p>
            {isNews && (
              <>
                {!data.sendingEnabled && (
                  <p className="wa-recipients__warning" role="status">
                    {t("whatsappAnnouncement.sendingUnavailable")}
                  </p>
                )}
                {data.automaticCampaignPending && (
                  <p className="wa-recipients__warning" role="status">
                    {t("whatsappAnnouncement.automaticCampaignPending")}
                  </p>
                )}
                <label className="wa-recipients__select-all">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    disabled={selectableRecipients.length === 0 || sendingBlocked || sending}
                    onChange={(event) => {
                      setSelectedIds(event.target.checked
                        ? selectableRecipients.map((recipient) => String(recipient._id))
                        : []);
                    }}
                  />
                  {t("whatsappAnnouncement.selectEligible")}
                </label>
                {sendError && <p className="wa-recipients__error" role="alert">{sendError}</p>}
                {sendResult && (
                  <p className="wa-recipients__success" role="status">
                    {t("whatsappAnnouncement.sendSuccess", {
                      queued: sendResult.queued,
                      alreadyQueued: sendResult.alreadyQueued,
                    })}
                  </p>
                )}
              </>
            )}
            <ul className="wa-recipients__list">
              {recipients.map((recipient) => {
                if (isNews) {
                  const recipientId = String(recipient._id);
                  const reason = recipient.ineligibleReason || "consentRequired";
                  return (
                    <li key={recipientId} className={recipient.eligible ? "" : "wa-recipients__item--disabled"}>
                      <label className="wa-recipients__student">
                        <input
                          type="checkbox"
                          checked={selectedSet.has(recipientId)}
                          disabled={!recipient.eligible || sendingBlocked || sending}
                          onChange={(event) => toggleRecipient(recipientId, event.target.checked)}
                          aria-label={t("whatsappAnnouncement.selectStudent", { name: recipient.name })}
                        />
                        <span className="wa-recipients__student-info">
                          <strong>{recipient.name || t("whatsappAnnouncement.unnamedStudent")}</strong>
                          <small dir="ltr">{formatWhatsAppPhone(recipient.phone)}</small>
                        </span>
                        <span className={`wa-recipients__status${recipient.eligible ? " wa-recipients__status--eligible" : ""}`}>
                          {recipient.eligible
                            ? t("whatsappAnnouncement.eligible")
                            : t(`whatsappAnnouncement.${reason}`)}
                        </span>
                      </label>
                    </li>
                  );
                }

                const phone = whatsappPhone(recipient.phone);
                const text = t("whatsappAnnouncement.message", {
                  name: recipient.name || "",
                  kind: t(`whatsappAnnouncement.${item.type}`),
                  title: data.announcement.title,
                  url: data.announcement.url,
                });
                return (
                  <li key={recipient._id}>
                    <div>
                      <strong>{recipient.name}</strong>
                      <small dir="ltr">{formatWhatsAppPhone(recipient.phone)}</small>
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
