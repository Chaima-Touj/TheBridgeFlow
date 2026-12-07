// src/pages/offers/ApplyOffer.jsx
import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  FiArrowLeft, FiMapPin, FiClock, FiBriefcase,
  FiUpload, FiCheckCircle, FiAlertCircle, FiExternalLink,
  FiMail, FiPhone, FiFileText, FiX, FiSend,
  FiBook, FiCode,
} from "react-icons/fi";
import DashboardLayout from "../../components/layout/DashboardLayout.jsx";
import { useAuth }               from "../../context/AuthContext.jsx";
import { offersService }         from "../../services/offers.service.js";
import { profileService }        from "../../services/profile.service.js";
import { applicationsService }   from "../../services/applications.service.js";
import { usePhoneRequirement } from "../../hooks/usePhoneRequirement.jsx";
import { useRecaptchaCheckbox } from "../../hooks/useRecaptchaCheckbox.jsx";
import { offerTypeLabel } from "../../constants/offerTypes.js";
import "./ApplyOffer.css";

/* ── helpers ─────────────────────────────────────────────────────────────── */
const LOGO_PALETTES = [
  { bg: "#4F46E5", color: "#fff" }, { bg: "#0EA5E9", color: "#fff" },
  { bg: "#10B981", color: "#fff" }, { bg: "#F59E0B", color: "#fff" },
  { bg: "#EF4444", color: "#fff" }, { bg: "#8B5CF6", color: "#fff" },
];
function getLogoStyle(name = "") {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
  return LOGO_PALETTES[Math.abs(h) % LOGO_PALETTES.length];
}

function getInitials(name = "") {
  return name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
}

const AVATAR_COLORS = ["#4F46E5","#0EA5E9","#10B981","#F59E0B","#EF4444","#8B5CF6"];
function getAvatarColor(name = "") {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

// Lien de fichier ouvrable : URL http(s) ou chemin relatif du site (/uploads/...).
function isOpenableFileUrl(url) {
  return typeof url === "string" && (/^https?:\/\//i.test(url) || /^\/(?![\\/])/.test(url));
}


/* ── SkeletonSidebar ─────────────────────────────────────────────────────── */
function SkeletonSidebar() {
  return (
    <div className="ao-left">
      <div className="ao-card">
        {[80, 60, 50, 40].map((w, i) => (
          <div key={i} className="ao-skel" style={{ height: i === 0 ? 20 : 14, width: `${w}%`, marginBottom: 10 }} />
        ))}
      </div>
      <div className="ao-card">
        {[70, 55, 45, 35, 35].map((w, i) => (
          <div key={i} className="ao-skel" style={{ height: i === 0 ? 48 : 14, width: `${w}%`, marginBottom: 10 }} />
        ))}
      </div>
    </div>
  );
}

/* ── AlreadyApplied ──────────────────────────────────────────────────────── */
function AlreadyApplied({ t, offerTitle, navigate }) {
  return (
    <div className="ao-already">
      <div className="ao-already-icon">
        <FiCheckCircle size={40} />
      </div>
      <h2 className="ao-already-title">{t("apply.alreadyTitle")}</h2>
      <p className="ao-already-desc">
        {t("apply.alreadyDesc")}
      </p>
      {offerTitle && (
        <div className="ao-already-offer">"{offerTitle}"</div>
      )}
      <button
        type="button"
        className="btn btn-primary ao-already-btn"
        onClick={() => navigate("/dashboard/student/applications")}
      >
        {t("apply.alreadyCta")}
      </button>
    </div>
  );
}

/* ── SuccessScreen ───────────────────────────────────────────────────────── */
function SuccessScreen({ t, offer, navigate, profileCvSaved }) {
  return (
    <div className="ao-success">
      <div className="ao-success-ring">
        <div className="ao-success-icon">
          <FiCheckCircle size={44} />
        </div>
      </div>
      <h2 className="ao-success-title">{t("apply.successTitle")}</h2>
      {offer && (
        <div className="ao-success-offer">
          <strong>{offer.title}</strong>
          <span>{offer.companyName}</span>
        </div>
      )}
      <p className="ao-success-sub">{t("apply.successSub")}</p>
      {profileCvSaved && (
        <p className="ao-success-sub ao-success-cv">
          <FiFileText size={14} /> {t("apply.cvProfileSaved")}
        </p>
      )}
      <div className="ao-success-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => navigate("/dashboard/student/applications")}
        >
          {t("apply.successCta")}
        </button>
        <Link
          to="/dashboard/student/offers"
          className="btn btn-outline"
        >
          {t("apply.successBack")}
        </Link>
      </div>
    </div>
  );
}

/* ── Main component ──────────────────────────────────────────────────────── */
export default function ApplyOffer() {
  const { id }   = useParams();
  const navigate = useNavigate();
  const { t }    = useTranslation();
  const { user } = useAuth();
  const { runWithPhone, askForPhone, phoneRequiredModal } = usePhoneRequirement();

  /* state ─────────────────────────────────────────────────────────────────── */
  const [offer,          setOffer]         = useState(null);
  const [profile,        setProfile]       = useState(null);
  const [loading,        setLoading]       = useState(true);
  const [loadedId,       setLoadedId]      = useState(null);
  const isLoading = loading || loadedId !== id;
  const [submitting,     setSubmitting]    = useState(false);
  const [submitted,      setSubmitted]     = useState(false);
  const [alreadyApplied, setAlreadyApplied]= useState(false);
  const [coverLetterFile, setCoverLetterFile] = useState(null);
  const [cvFile,         setCvFile]        = useState(null);
  const [cvMissing,      setCvMissing]     = useState(false);
  const [profileCvSaved, setProfileCvSaved] = useState(false);
  const [error,          setError]         = useState("");
  const fileInputRef = useRef(null);
  const coverLetterInputRef = useRef(null);
  const hasCvProfile = !!(profile?.cv?.fileUrl);
  const captcha = useRecaptchaCheckbox();

  /* load ──────────────────────────────────────────────────────────────────── */
  useEffect(() => {
    let active = true;
    Promise.all([
      offersService.getOne(id),
      profileService.getMyProfile(),
      applicationsService.getAll(),
    ])
      .then(([offRes, profRes, appRes]) => {
        if (!active) return;
        const o = offRes.data.offer || offRes.data.offers?.[0] || offRes.data;
        setOffer(o);

        const p = profRes.data?.user || profRes.data?.profile || profRes.data;
        setProfile(p);

        const apps = appRes.data.applications || [];
        const found = apps.find(
          (a) => String(a.offerId?._id || a.offerId) === String(id)
        );
        if (found) setAlreadyApplied(true);
      })
      .catch(() => {})
      .finally(() => {
        if (active) {
          setLoadedId(id);
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, [id]);

  /* submit ─────────────────────────────────────────────────────────────────── */
  const submitApplication = async () => {
    setError("");
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("offerId", id);
      if (cvFile) formData.append("cv", cvFile);
      if (coverLetterFile) formData.append("coverLetter", coverLetterFile);

      const { data } = await applicationsService.create(formData, captcha.requestConfig);
      setProfileCvSaved(!!data?.profileCvSaved);
      setSubmitted(true);
    } catch (err) {
      const status  = err?.response?.status;
      const code    = err?.response?.data?.code;
      const message = err?.response?.data?.message || "";
      // Comparaison sur le texte français d'origine (messageFr quand le message a été traduit).
      const messageFr = err?.response?.data?.messageFr || message;

      if (status === 409 || messageFr.toLowerCase().includes("déjà postulé")) {
        setAlreadyApplied(true);
      } else if (code === "STUDENT_PHONE_REQUIRED") {
        // Le serveur exige un numéro valide (profil incomplet ou numéro non
        // conforme) : on ouvre la saisie au lieu d'afficher une erreur brute.
        setError(t("apply.errorPhoneRequired"));
        askForPhone(null, { title: t("phoneRequirement.applyTitle"), message: t("phoneRequirement.applyMessage") });
      } else if (status === 404) {
        setError(t("apply.errorOfferUnavailable"));
      } else {
        setError(message || t("apply.errorSubmit"));
      }
    } finally {
      setSubmitting(false);
      captcha.reset();
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    // CV obligatoire : un fichier joint ou le CV du profil.
    if (!cvFile && !hasCvProfile) {
      setCvMissing(true);
      setError(t("apply.errorCvRequired"));
      return;
    }
    if (captcha.missing) {
      setError(t("captcha.required"));
      return;
    }
    await runWithPhone(submitApplication, { title: t("phoneRequirement.applyTitle"), message: t("phoneRequirement.applyMessage") });
  };

  /* file handler ──────────────────────────────────────────────────────────── */
  const selectCvFile = (file) => {
    if (!file) return;
    setCvFile(file);
    if (cvMissing) {
      setCvMissing(false);
      setError("");
    }
  };

  const handleFileChange = (e) => selectCvFile(e.target.files?.[0]);

  const handleFileDrop = (e) => {
    e.preventDefault();
    selectCvFile(e.dataTransfer.files?.[0]);
  };

  const handleCoverLetterDrop = (e) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) setCoverLetterFile(file);
  };

  /* char count color ──────────────────────────────────────────────────────── */
  /* derived ───────────────────────────────────────────────────────────────── */
  const offerLogo   = offer ? getLogoStyle(offer.companyName || "") : null;
  const profileName = profile?.name || user?.name || "";
  const skills      = (profile?.skills || user?.skills || []).slice(0, 6);
  const profileCvUrl = isOpenableFileUrl(profile?.cv?.fileUrl) ? profile.cv.fileUrl : "";

  /* ── Loading ─────────────────────────────────────────────────────────────── */
  if (isLoading) {
    return (
      <DashboardLayout title={t("apply.title")}>
        {phoneRequiredModal}
        <div className="ao-page">
          <div className="ao-skel ao-skel-back" />
          <div className="ao-layout">
            <SkeletonSidebar />
            <div className="ao-right">
              <div className="ao-card">
                {[60, 90, 100, 100, 80].map((w, i) => (
                  <div key={i} className="ao-skel" style={{ height: i < 2 ? 18 : 13, width: `${w}%`, marginBottom: 12 }} />
                ))}
              </div>
            </div>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  /* ── Already applied ─────────────────────────────────────────────────────── */
  if (alreadyApplied) {
    return (
      <DashboardLayout title={t("apply.title")}>
        <div className="ao-page">
          <button type="button" className="ao-back" onClick={() => navigate(-1)}>
            <FiArrowLeft size={16} /> {t("apply.back")}
          </button>
          <AlreadyApplied t={t} offerTitle={offer?.title} navigate={navigate} />
        </div>
      </DashboardLayout>
    );
  }

  /* ── Success ─────────────────────────────────────────────────────────────── */
  if (submitted) {
    return (
      <DashboardLayout title={t("apply.successTitle")}>
        <div className="ao-page">
          <SuccessScreen t={t} offer={offer} navigate={navigate} profileCvSaved={profileCvSaved} />
        </div>
      </DashboardLayout>
    );
  }

  /* ── Main form ───────────────────────────────────────────────────────────── */
  return (
    <DashboardLayout title={t("apply.title")}>
      {/* Saisie obligatoire du numéro (étudiant sans téléphone dans son profil) :
          doit être rendue ICI, c'est depuis ce formulaire qu'elle est déclenchée. */}
      {phoneRequiredModal}
      <div className="ao-page">

        {/* Back */}
        <button type="button" className="ao-back" onClick={() => navigate(-1)}>
          <FiArrowLeft size={16} /> {t("apply.back")}
        </button>

        <div className="ao-layout">

          {/* ════════ LEFT SIDEBAR ════════ */}
          <div className="ao-left">

            {/* Offer card */}
            {offer && (
              <div className="ao-card ao-offer-card">
                <p className="ao-card-label">{t("apply.offerCard")}</p>
                <div className="ao-offer-header">
                  <div className="ao-offer-logo" style={{ background: offerLogo.bg, color: offerLogo.color }}>
                    {(offer.companyName || "?")[0].toUpperCase()}
                  </div>
                  <div className="ao-offer-info">
                    <h3 className="ao-offer-title">{offer.title}</h3>
                    <span className="ao-offer-company">{offer.companyName}</span>
                  </div>
                </div>
                <div className="ao-offer-meta">
                  {offer.location && (
                    <span className="ao-offer-chip">
                      <FiMapPin size={11} /> {offer.location}
                    </span>
                  )}
                  {offer.type && (
                    <span className="ao-offer-chip">
                      <FiBriefcase size={11} /> {offerTypeLabel(offer.type, t)}
                    </span>
                  )}
                  {offer.duration && (
                    <span className="ao-offer-chip">
                      <FiClock size={11} /> {offer.duration}
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Profile card */}
            <div className="ao-card ao-profile-card">
              <p className="ao-card-label">{t("apply.yourProfile")}</p>

              {/* Avatar + name */}
              <div className="ao-profile-header">
                <div
                  className="ao-avatar"
                  style={{ background: getAvatarColor(profileName) }}
                >
                  {getInitials(profileName)}
                </div>
                <div className="ao-profile-name-block">
                  <div className="ao-profile-name">{profileName}</div>
                  {(profile?.specialty || user?.specialty) && (
                    <div className="ao-profile-spec">
                      {profile?.specialty || user?.specialty}
                    </div>
                  )}
                </div>
              </div>

              {/* Info rows */}
              <div className="ao-profile-rows">
                {(profile?.email || user?.email) && (
                  <div className="ao-profile-row">
                    <FiMail size={13} />
                    <span>{profile?.email || user?.email}</span>
                  </div>
                )}
                {(profile?.phone || user?.phone) && (
                  <div className="ao-profile-row">
                    <FiPhone size={13} />
                    <span>{profile?.phone || user?.phone}</span>
                  </div>
                )}
                {(profile?.university || user?.university) && (
                  <div className="ao-profile-row">
                    <FiBook size={13} />
                    <span>{profile?.university || user?.university}</span>
                  </div>
                )}
              </div>

              {/* Skills */}
              {skills.length > 0 && (
                <div className="ao-skills-section">
                  <div className="ao-skills-label">
                    <FiCode size={12} /> {t("apply.skills")}
                  </div>
                  <div className="ao-skills-list">
                    {skills.map((s) => (
                      <span key={s.name || s} className="ao-skill-chip">
                        {s.name || s}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

          </div>

          {/* ════════ RIGHT FORM ════════ */}
          <form className="ao-right" onSubmit={handleSubmit} noValidate>

            {/* CV section */}
            <div className="ao-card ao-cv-card">
              <h3 className="ao-section-title">
                <FiFileText size={16} /> {t("apply.cvSection")}
                <span className="ao-required" aria-hidden="true">*</span>
              </h3>

              {/* Profile CV display — utilisé tant qu'aucun autre CV n'est joint */}
              {hasCvProfile && (
                <div className={`ao-cv-profile${cvFile ? " ao-cv-profile--inactive" : ""}`}>
                  <div className="ao-cv-profile-icon">
                    <FiFileText size={18} />
                  </div>
                  <div className="ao-cv-profile-body">
                    <div className="ao-cv-profile-label">{t("apply.cvProfile")}</div>
                    {profileCvUrl ? (
                      <a
                        href={profileCvUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ao-cv-profile-name"
                      >
                        {profile.cv.fileName || "cv.pdf"}
                      </a>
                    ) : (
                      <div className="ao-cv-profile-name">{profile.cv.fileName || "cv.pdf"}</div>
                    )}
                    {!cvFile && <div className="ao-cv-profile-note">{t("apply.cvProfileUsed")}</div>}
                  </div>
                  {profileCvUrl && (
                    <a
                      href={profileCvUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ao-cv-open"
                      title={t("apply.viewCv")}
                    >
                      <FiExternalLink size={14} />
                      <span>{t("apply.viewCv")}</span>
                    </a>
                  )}
                </div>
              )}

              {/* File drop zone */}
              {cvFile ? (
                <div className="ao-cv-selected">
                  <FiFileText size={18} className="ao-cv-selected-icon" />
                  <div className="ao-cv-selected-body">
                    <div className="ao-cv-selected-label">{t("apply.cvSelected")}</div>
                    <div className="ao-cv-selected-name">{cvFile.name}</div>
                  </div>
                  <button
                    type="button"
                    className="ao-cv-remove"
                    onClick={() => { setCvFile(null); if (fileInputRef.current) fileInputRef.current.value = ""; }}
                    aria-label={t("fileUpload.removeFile")}
                  >
                    <FiX size={16} />
                  </button>
                </div>
              ) : (
                <div
                  className={`ao-cv-dropzone${cvMissing ? " ao-cv-dropzone--error" : ""}`}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleFileDrop}
                  onClick={() => fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  aria-invalid={cvMissing || undefined}
                  onKeyDown={(e) => e.key === "Enter" && fileInputRef.current?.click()}
                >
                  <FiUpload size={22} className="ao-cv-dropzone-icon" />
                  <span className="ao-cv-dropzone-text">
                    {hasCvProfile ? t("apply.cvReplace") : t("apply.cvAdd")}
                  </span>
                  <span className="ao-cv-dropzone-hint">{t("apply.cvDropHint")}</span>
                </div>
              )}
              {!hasCvProfile && (
                <p className="ao-cv-save-hint">{t("apply.cvWillBeSaved")}</p>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.doc,.docx"
                onChange={handleFileChange}
                hidden
              />
            </div>

            {/* Cover letter section */}
            <div className="ao-card ao-cl-card">
              <h3 className="ao-section-title">
                <FiFileText size={16} /> {t("apply.coverLetterLabel")}
              </h3>
              <p className="ao-cl-hint">{t("apply.coverLetterHint")} · {t("common.optional")}</p>
              {coverLetterFile ? (
                <div className="ao-cv-selected">
                  <FiFileText size={18} className="ao-cv-selected-icon" />
                  <div className="ao-cv-selected-body">
                    <div className="ao-cv-selected-label">{t("apply.coverLetterLabel")}</div>
                    <div className="ao-cv-selected-name">{coverLetterFile.name}</div>
                  </div>
                  <button type="button" className="ao-cv-remove"
                    onClick={() => { setCoverLetterFile(null); if (coverLetterInputRef.current) coverLetterInputRef.current.value = ""; }}
                    aria-label={t("fileUpload.removeFile")}><FiX size={16} /></button>
                </div>
              ) : (
                <div className="ao-cv-dropzone" role="button" tabIndex={0}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleCoverLetterDrop}
                  onClick={() => coverLetterInputRef.current?.click()}
                  onKeyDown={(e) => e.key === "Enter" && coverLetterInputRef.current?.click()}>
                  <FiUpload size={22} className="ao-cv-dropzone-icon" />
                  <span className="ao-cv-dropzone-text">{t("apply.coverLetterAdd")}</span>
                  <span className="ao-cv-dropzone-hint">{t("apply.cvDropHint")}</span>
                </div>
              )}
              <input ref={coverLetterInputRef} type="file" accept=".pdf,.doc,.docx" hidden
                onChange={(e) => setCoverLetterFile(e.target.files?.[0] || null)} />
            </div>

            {/* Submit section */}
            <div className="ao-submit-section">
              {captcha.widget}
              {error && (
                <div className="ao-error">
                  <FiAlertCircle size={16} />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                className="ao-btn-submit"
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <span className="ao-spinner" />
                    {t("apply.submitting")}
                  </>
                ) : (
                  <>
                    <FiSend size={16} />
                    {t("apply.submitBtn")}
                  </>
                )}
              </button>
            </div>

          </form>
        </div>
      </div>
    </DashboardLayout>
  );
}
