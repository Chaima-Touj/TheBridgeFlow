import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FiImage } from "react-icons/fi";
import { compressImageToBase64 } from "../../utils/imageCompression.js";
import { isGoogleDriveUrl, resolveDriveUrl } from "../../constants/videoUrls.js";
// Styles des champs (af-*, an-*, afd-*) : importés ici, car ce composant est
// partagé entre plusieurs pages chargées séparément.
import "../../pages/dashboard/AdminFormations.css";
import "../../pages/dashboard/AdminNews.css";
import "../../pages/dashboard/AdminFeedbacks.css";

export default function DriveOrUploadField({ value = "", onChange, onBusyChange, label, hint }) {
  const { t } = useTranslation();
  // Mode choisi pour une valeur donnée : si la valeur devient une image du PC
  // (miniature prise automatiquement), le champ passe en mode « PC ».
  const [choice, setChoice] = useState(() => ({ mode: value?.startsWith("data:image/") ? "upload" : "drive", forValue: value }));
  const mode = choice.forValue !== value && value?.startsWith("data:image/") ? "upload" : choice.mode;
  const setMode = (next) => setChoice({ mode: next, forValue: value });
  const [compressing, setCompressing] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef(null);

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    onBusyChange?.(true);
    setError("");
    try {
      const base64 = await compressImageToBase64(file, { maxWidth: 800, quality: 0.8 });
      onChange(base64);
    } catch (cause) {
      setError(cause.message || t("adminFormations.errors.thumbnailUploadFailed"));
    } finally {
      setCompressing(false);
      onBusyChange?.(false);
      event.target.value = "";
    }
  };

  return (
    <div className="af-form-row">
      {label && <label className="label">{label}</label>}
      <div className="af-thumb-mode-toggle">
        <button type="button" aria-pressed={mode === "drive"} className={`af-thumb-mode-btn${mode === "drive" ? " af-thumb-mode-btn--active" : ""}`} onClick={() => setMode("drive")}>{t("adminFormations.thumbnailModeDrive")}</button>
        <button type="button" aria-pressed={mode === "upload"} className={`af-thumb-mode-btn${mode === "upload" ? " af-thumb-mode-btn--active" : ""}`} onClick={() => setMode("upload")}>{t("adminFormations.thumbnailModeUpload")}</button>
      </div>
      {mode === "upload" ? <>
        <button type="button" className="an-image-upload" onClick={() => fileInputRef.current?.click()} disabled={compressing}>
          {value?.startsWith("data:image/") || (value && !isGoogleDriveUrl(value))
            ? <img src={value} alt="" className="an-image-preview" />
            : <div className="an-image-placeholder"><FiImage size={20} /><span>{t("adminFormations.videoThumbnailChoose")}</span></div>}
          {compressing && <div className="af-video-thumb-uploading">{t("adminFormations.inProgress")}</div>}
        </button>
        <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={handleFileChange} hidden />
      </> : <>
        <input className="input" placeholder="https://drive.google.com/file/d/..." value={value?.startsWith("data:image/") ? "" : value} onChange={(event) => onChange(event.target.value)} />
        {value && isGoogleDriveUrl(value) && <div className="af-video-thumb-drive-preview"><img src={resolveDriveUrl(value, "image")} alt="" className="af-video-thumb-preview" onError={(event) => { event.target.style.display = "none"; }} /></div>}
      </>}
      {hint && !error && <span className="afd-field-hint">{hint}</span>}
      {error && <span className="af-field-error" role="alert">{error}</span>}
    </div>
  );
}
