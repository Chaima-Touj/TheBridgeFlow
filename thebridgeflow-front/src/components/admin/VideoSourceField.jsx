import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FiCheckCircle, FiUpload, FiX } from "react-icons/fi";
import { uploadVideoInChunks, videoFileProblem, VIDEO_UPLOAD_ACCEPT } from "../../services/mediaUpload.service.js";
import { resolveMediaUrl } from "../../utils/testimonialMedia.js";
// Styles des champs (af-*, an-*, afd-*) : importés ici, car ce composant est
// partagé entre plusieurs pages chargées séparément.
import "../../pages/dashboard/AdminFormations.css";
import "../../pages/dashboard/AdminFeedbacks.css";

export default function VideoSourceField({ id, label, value, onChange, onBusyChange, onVideoFile, error }) {
  const { t } = useTranslation();
  const fileInputRef = useRef(null);
  const abortRef = useRef(null);
  const [progress, setProgress] = useState(null);
  const [uploadError, setUploadError] = useState("");
  const [fileName, setFileName] = useState("");
  const uploading = progress !== null;

  useEffect(() => () => abortRef.current?.abort(), []);
  const setMode = (mode) => onChange({ ...value, mode });

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const problem = videoFileProblem(file);
    if (problem) {
      setUploadError(t(problem === "size" ? "adminFeedbacks.video.tooLarge" : "adminFeedbacks.video.typeInvalid"));
      return;
    }
    setUploadError("");
    setFileName(file.name);
    onVideoFile?.(file);
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress(0);
    onBusyChange?.(true);
    try {
      const uploadUrl = await uploadVideoInChunks(file, { signal: controller.signal, onProgress: setProgress });
      onChange({ ...value, mode: "upload", uploadUrl });
    } catch (cause) {
      if (!controller.signal.aborted) setUploadError(cause?.response?.data?.message || t("adminFeedbacks.video.uploadFailed"));
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setProgress(null);
      onBusyChange?.(false);
    }
  };

  const percent = Math.round((progress || 0) * 100);
  return (
    <div className="af-form-row">
      {label && <span className="label" id={`${id}-label`}>{label}</span>}
      <div className="af-thumb-mode-toggle" role="group" aria-labelledby={label ? `${id}-label` : undefined}>
        <button type="button" aria-pressed={value.mode === "drive"} className={`af-thumb-mode-btn${value.mode === "drive" ? " af-thumb-mode-btn--active" : ""}`} onClick={() => setMode("drive")} disabled={uploading}>{t("adminFeedbacks.video.modeDrive")}</button>
        <button type="button" aria-pressed={value.mode === "upload"} className={`af-thumb-mode-btn${value.mode === "upload" ? " af-thumb-mode-btn--active" : ""}`} onClick={() => setMode("upload")}>{t("adminFeedbacks.video.modeUpload")}</button>
      </div>
      {value.mode === "drive" ? <input id={id} className="input" placeholder="https://drive.google.com/file/d/..." value={value.driveUrl} onChange={(event) => onChange({ ...value, driveUrl: event.target.value })} /> : <div className="afd-video-upload">
        <input ref={fileInputRef} id={id} type="file" accept={VIDEO_UPLOAD_ACCEPT} onChange={handleFileChange} hidden />
        {uploading ? <div className="afd-video-upload__progress" role="status" aria-live="polite"><div className="afd-video-upload__progress-head"><span className="afd-video-upload__file">{fileName}</span><strong>{t("adminFeedbacks.video.uploading", { percent })}</strong></div><div className="afd-video-upload__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{ width: `${percent}%` }} /></div><button type="button" className="btn btn-ghost afd-video-upload__cancel" onClick={() => abortRef.current?.abort()}><FiX size={14} /> {t("adminFeedbacks.video.cancelUpload")}</button></div>
          : value.uploadUrl ? <div className="afd-video-upload__done"><video className="afd-video-upload__preview" src={resolveMediaUrl(value.uploadUrl)} controls preload="metadata" playsInline /><div className="afd-video-upload__done-row"><span><FiCheckCircle size={14} /> {fileName || t("adminFeedbacks.video.uploaded")}</span><button type="button" className="btn btn-ghost" onClick={() => fileInputRef.current?.click()}><FiUpload size={14} /> {t("adminFeedbacks.video.replace")}</button></div></div>
            : <button type="button" className="afd-video-upload__pick" onClick={() => fileInputRef.current?.click()}><FiUpload size={20} /><strong>{t("adminFeedbacks.video.choose")}</strong><span>{t("adminFeedbacks.video.formats")}</span></button>}
      </div>}
      {(uploadError || error) && <span className="af-field-error" role="alert">{uploadError || error}</span>}
    </div>
  );
}
