import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../context/AuthContext.jsx";
import {
  Building2, CalendarClock, CircleAlert, CircleCheck, Code2, Download, FileUp, Inbox, Laptop, Layers, LoaderCircle, Mail, MapPin,
  MapPinned, Pencil, Phone, RefreshCw, School, Search, SearchX, Sun, Trash2, UserPlus, UserRound, X,
} from "lucide-react";
import DashboardLayout from "../../components/layout/DashboardLayout.jsx";
import BreakableEmail from "../../components/common/BreakableEmail.jsx";
import Modal from "../../components/common/Modal.jsx";
import { RequestStatusBadge, RequestStatusFilter, RequestStatusPicker } from "../../components/common/RequestStatus.jsx";
import { pfePackService } from "../../services/pfePack.service.js";
import { buildPfePackEmailsPdf } from "../../utils/exportPfePackEmails.js";
import { extractPdfText } from "../../utils/pdfText.js";
import { getPfePackContactPdfProblems, parsePfePackContactPages } from "../../utils/pfePackContactPdf.js";
import {
  applyStatusUpdate, countByProgram, countByStatus, filterRegistrations, groupTechnologies, initials, mailtoHref,
  normalizeProgramFilter, programOf, registrationName, registrationStatus, telHref,
} from "../../utils/pfePackAdmin.js";
import { getZonedDateTimeInputs, zonedDateTimeToDate } from "../../utils/zonedDateTime.js";
import { pdfExportContext } from "./candidatures/candidatesUtils.js";
import "./AdminPfePack.css";

const LOCALES = { fr: "fr-FR", en: "en-GB", ar: "ar-TN" };
const CALLBACK_TIME_ZONE = "Africa/Tunis";
const CALLBACK_QUICK_DELAYS = [15, 30, 60, 24 * 60, 48 * 60];
const IMPORT_PDF_MAX_SIZE = 15 * 1024 * 1024;
const IMPORT_CONTACT_LIMIT = 500;
// Même seuil que le CSS : au-delà, liste et détail côte à côte.
const WIDE_LAYOUT = "(min-width: 1101px)";
const matches = (query) => typeof window !== "undefined" && Boolean(window.matchMedia?.(query)?.matches);
const FEEDBACK_DELAY_MS = 3500;
const PFE_PACK_STATUSES = ["new", "contacted", "confirmed", "callback"];
/* Filtre par programme (même formulaire public, même collection), gardé dans
   l'adresse (?program=pfe-pack | summer-camp ; absent = tous) pour qu'un lien
   ouvre la bonne vue. Libellés : adminPfePack.programs.*. */
const PROGRAM_PARAM = "program";
const PROGRAM_FILTERS = [
  { id: "all", Icon: Layers, labelKey: "all" },
  { id: "pfe-pack", Icon: Code2, labelKey: "pfePack" },
  { id: "summer-camp", Icon: Sun, labelKey: "summerCamp" },
];
const PROGRAM_META = Object.fromEntries(PROGRAM_FILTERS.map((item) => [item.id, item]));

export default function AdminPfePack() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const isPfeStaff = user?.role === "pfe-staff";
  const editableStatuses = isPfeStaff ? ["new", "contacted", "confirmed"] : PFE_PACK_STATUSES;
  const ta = (key, options) => t(`adminPfePack.${key}`, options);
  const locale = LOCALES[(i18n.resolvedLanguage || i18n.language || "fr").slice(0, 2)] || "fr-FR";
  const formatDate = (value, withTime = false) => (value
    ? new Date(value).toLocaleString(locale, withTime
      ? { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }
      : { day: "2-digit", month: "short", year: "numeric" })
    : "");
  const formatAppointment = (value, timeZone) => (value
    ? new Date(value).toLocaleString(locale, {
      day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
      ...(timeZone ? { timeZone, timeZoneName: "short" } : {}),
    })
    : "");
  const formatCallbackDate = (value) => (value
    ? new Date(value).toLocaleString(locale, {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: CALLBACK_TIME_ZONE,
    })
    : "");

  const [searchParams, setSearchParams] = useSearchParams();
  const programParam = searchParams.get(PROGRAM_PARAM);
  const program = normalizeProgramFilter(programParam);
  const programLabel = (id) => ta(`programs.${PROGRAM_META[id].labelKey}`);
  const displayRegistrationName = (registration) => (
    registrationName(registration) || registration?.email || registration?.phone || ta("unnamedStudent")
  );
  const [registrations, setRegistrations] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [activeId, setActiveId] = useState("");
  const [details, setDetails] = useState(null);
  const [detailError, setDetailError] = useState(null);
  const [detailReloadKey, setDetailReloadKey] = useState(0);
  // Changement de statut en cours : { id, status }.
  const [statusBusy, setStatusBusy] = useState(null);
  // Retour après un changement de statut : { id, type, message }.
  const [feedback, setFeedback] = useState(null);
  const [contactDialog, setContactDialog] = useState(null);
  const [contactNote, setContactNote] = useState("");
  const [contactError, setContactError] = useState("");
  const [callbackDialog, setCallbackDialog] = useState(null);
  const [callbackDate, setCallbackDate] = useState("");
  const [callbackTime, setCallbackTime] = useState("");
  const [callbackQuickDelay, setCallbackQuickDelay] = useState(null);
  const [callbackNote, setCallbackNote] = useState("");
  const [callbackError, setCallbackError] = useState("");
  const [importContacts, setImportContacts] = useState([]);
  const [importModal, setImportModal] = useState(false);
  const [importBusy, setImportBusy] = useState("");
  const [importError, setImportError] = useState("");
  const [importResult, setImportResult] = useState("");
  const [importFileName, setImportFileName] = useState("");
  const [importProgram, setImportProgram] = useState("pfe-pack");
  const [manualDialog, setManualDialog] = useState(false);
  const [manualForm, setManualForm] = useState({ firstName: "", lastName: "", email: "", phone: "", university: "", city: "", program: "pfe-pack" });
  const [manualError, setManualError] = useState("");
  const [manualBusy, setManualBusy] = useState(false);
  const [editDialog, setEditDialog] = useState(false);
  const [editForm, setEditForm] = useState({ fullName: "", email: "", phone: "", university: "", city: "", program: "pfe-pack" });
  const [editError, setEditError] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const callbackToday = getZonedDateTimeInputs(new Date(), CALLBACK_TIME_ZONE);
  const callbackMaxDate = getZonedDateTimeInputs(new Date(Date.now() + 48 * 60 * 60_000), CALLBACK_TIME_ZONE).date;
  const listRef = useRef(null);
  const detailRef = useRef(null);
  const contactDialogRef = useRef(null);
  const contactNoteRef = useRef(null);
  const callbackDialogRef = useRef(null);
  const callbackDateRef = useRef(null);
  const importFileRef = useRef(null);
  const importRowIdRef = useRef(0);
  const statusDialogReturnFocus = useRef(null);
  const sectionId = useId();

  // ?program= inconnu (ou « all ») : retiré de l'adresse, la vue « Tous » s'affiche.
  useEffect(() => {
    if (programParam === null || programParam === program) return;
    setSearchParams((params) => { params.delete(PROGRAM_PARAM); return params; }, { replace: true });
  }, [programParam, program, setSearchParams]);

  // Grand écran : la première demande de la liste affichée (programme et
  // filtres en cours) est sélectionnée par défaut.
  const defaultActiveId = useEffectEvent((entries) => (
    (matches(WIDE_LAYOUT) && filterRegistrations(entries, { program, status, search })[0]?._id) || ""
  ));

  useEffect(() => {
    let active = true;
    pfePackService.getRegistrations()
      .then(({ data }) => {
        if (!active) return;
        const entries = Array.isArray(data) ? data : [];
        const fallbackId = defaultActiveId(entries);
        setRegistrations(entries);
        setLoaded(true);
        setActiveId((current) => (entries.some((entry) => entry._id === current) ? current : fallbackId));
        setError("");
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || t("adminPfePack.loadError"));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reloadKey, t]);

  // Détail complet (sujet, auteur du dernier changement de statut). Une réponse
  // arrivée après un changement de sélection est ignorée.
  useEffect(() => {
    if (!activeId) return undefined;
    let active = true;
    pfePackService.getRegistration(activeId)
      .then(({ data }) => {
        if (!active) return;
        setDetails(data);
        setDetailError(null);
      })
      .catch((requestError) => {
        if (active) setDetailError({
          id: activeId,
          message: requestError.response?.data?.message || t("adminPfePack.detailError"),
        });
      });
    return () => { active = false; };
  }, [activeId, reloadKey, detailReloadKey, t]);

  useEffect(() => {
    if (!feedback) return undefined;
    const timer = setTimeout(() => setFeedback(null), FEEDBACK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    if (!contactDialog && !callbackDialog) return undefined;
    const isCallbackDialog = Boolean(callbackDialog);
    const dialogRef = isCallbackDialog ? callbackDialogRef : contactDialogRef;
    const returnFocus = () => requestAnimationFrame(() => statusDialogReturnFocus.current?.focus());
    (isCallbackDialog ? callbackDateRef : contactNoteRef).current?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !statusBusy) {
        if (isCallbackDialog) {
          setCallbackDialog(null);
          setCallbackError("");
        } else {
          setContactDialog(null);
          setContactError("");
        }
        returnFocus();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll(
        'button:not(:disabled), input:not(:disabled), textarea:not(:disabled)',
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [contactDialog, callbackDialog, statusBusy]);

  // Compteurs : par programme (toutes les demandes), par statut (dans le programme choisi).
  const programCounts = useMemo(() => countByProgram(registrations), [registrations]);
  const programTotal = programCounts[program];
  const counts = useMemo(() => countByStatus(registrations, { program }), [registrations, program]);
  const filtered = useMemo(
    () => filterRegistrations(registrations, { program, status, search }),
    [registrations, program, status, search],
  );
  const hasFilters = status !== "all" || search.trim() !== "";

  /* La ligne de la liste contient déjà l'essentiel : le détail s'affiche tout
     de suite, le sujet arrive avec GET /:id. Le statut de la liste (mis à jour
     après un changement) l'emporte sur une réponse de détail plus ancienne. */
  const summary = registrations.find((registration) => registration._id === activeId) || null;
  const detail = details?._id === activeId ? details : null;
  const selected = summary || detail ? { ...detail, ...summary } : null;
  const detailLoading = Boolean(selected && !detail && detailError?.id !== activeId);
  const detailFailed = Boolean(selected && !detail && detailError?.id === activeId);

  const refreshRegistrations = () => {
    setLoading(true);
    setReloadKey((current) => current + 1);
  };
  const retryDetail = () => {
    setDetailError(null);
    setDetailReloadKey((current) => current + 1);
  };
  const resetFilters = () => {
    setStatus("all");
    setSearch("");
  };
  // E-mails des demandes du programme choisi (tous les programmes pour « Tous »).
  const exportEmails = () => {
    const { doc, filename } = buildPfePackEmailsPdf(registrations, { program, t: pdfExportContext(i18n).t });
    doc.save(filename);
  };

  const formatImportProblems = (problems) => {
    const fieldKeys = {
      fullName: "importName",
      email: "importEmail",
      phone: "importPhone",
      university: "importUniversity",
    };
    const fields = [...new Set(problems.flatMap((problem) => problem.missing))]
      .map((field) => ta(fieldKeys[field]))
      .join(", ");
    return ta("importUnstructured", { rows: problems.length, fields });
  };

  const chooseImportPdf = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setImportError("");
    setImportResult("");
    setImportFileName(file.name);
    if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) {
      setImportError(ta("importInvalidFile"));
      return;
    }
    if (file.size > IMPORT_PDF_MAX_SIZE) {
      setImportError(ta("importFileTooLarge"));
      return;
    }
    const defaultProgram = program === "summer-camp" ? "summer-camp" : "pfe-pack";
    setImportProgram(defaultProgram);

    setImportBusy("reading");
    try {
      const extracted = await extractPdfText(file, { firstPages: 50, lastPages: 0 });
      if (!extracted) {
        setImportError(ta("importReadError"));
        return;
      }
      if (extracted.numPages > 50) {
        setImportError(ta("importTooManyPages"));
        return;
      }
      const contacts = parsePfePackContactPages(extracted.pages);
      if (!contacts.length) {
        setImportError(ta("importNoContacts"));
        return;
      }
      const problems = getPfePackContactPdfProblems(contacts);
      if (problems.length) {
        setImportError(formatImportProblems(problems));
        return;
      }
      if (contacts.length > IMPORT_CONTACT_LIMIT) {
        setImportError(ta("importTooManyContacts", { count: IMPORT_CONTACT_LIMIT }));
        return;
      }
      setImportContacts(contacts.map((contact) => ({
        ...contact,
        program: contact.program || defaultProgram,
        programDetected: Boolean(contact.program),
        rowId: importRowIdRef.current++,
      })));
      setImportModal(true);
    } catch {
      setImportError(ta("importReadError"));
    } finally {
      setImportBusy("");
    }
  };

  const closeImportModal = () => {
    if (importBusy === "saving") return;
    setImportModal(false);
    setImportError("");
  };

  const updateImportContact = (index, field, value) => {
    setImportContacts((contacts) => contacts.map((contact, row) => (
      row === index
        ? { ...contact, [field]: value, ...(field === "program" ? { programDetected: true } : {}) }
        : contact
    )));
    setImportError("");
  };

  const addImportContact = () => {
    const rowId = importRowIdRef.current++;
    setImportContacts((contacts) => [...contacts, {
      rowId,
      fullName: "",
      email: "",
      phone: "",
      university: "",
      program: importProgram,
      programDetected: false,
    }]);
  };

  const removeImportContact = (index) => {
    setImportContacts((contacts) => contacts.filter((_, row) => row !== index));
  };

  const saveImportedContacts = async () => {
    const contacts = importContacts.filter((contact) => (
      contact.fullName.trim() || contact.email.trim() || contact.phone.trim()
    )).map(({ fullName, email, phone, university, program: contactProgram }) => ({
      fullName,
      email,
      phone,
      university,
      program: contactProgram || importProgram,
    }));
    if (!contacts.length) {
      setImportError(ta("importNoValidContacts"));
      return;
    }
    const incompleteRows = getPfePackContactPdfProblems(contacts);
    if (incompleteRows.length) {
      setImportError(formatImportProblems(incompleteRows));
      return;
    }

    setImportBusy("saving");
    setImportError("");
    try {
      const { data } = await pfePackService.importContacts(contacts, importProgram);
      if (!Array.isArray(data?.registrations) || !Number.isInteger(data.importedCount) || !Number.isInteger(data.duplicateCount)) {
        throw new Error("Invalid import response");
      }
      setRegistrations((current) => [...data.registrations, ...current]);
      const importedPrograms = new Set(contacts.map((contact) => contact.program || importProgram));
      const selectedProgram = importedPrograms.size === 1 ? [...importedPrograms][0] : "all";
      setSearchParams((params) => {
        if (selectedProgram === "all") params.delete(PROGRAM_PARAM);
        else params.set(PROGRAM_PARAM, selectedProgram);
        return params;
      }, { replace: true });
      setStatus("all");
      setSearch("");
      setActiveId(data.registrations[0]?._id || "");
      setDetails(null);
      setDetailError(null);
      setImportResult(ta("importComplete", {
        imported: data.importedCount,
        duplicates: data.duplicateCount,
      }));
      setImportContacts([]);
      setImportModal(false);
    } catch (requestError) {
      setImportError(requestError.response?.data?.message || ta("importSaveError"));
    } finally {
      setImportBusy("");
    }
  };

  const validImportCount = importContacts.filter((contact) => (
    contact.fullName.trim() || contact.email.trim() || contact.phone.trim()
  )).length;

  const openManualDialog = () => {
    setManualForm({
      firstName: "",
      lastName: "",
      email: "",
      phone: "",
      university: "",
      city: "",
      program: program === "summer-camp" ? "summer-camp" : "pfe-pack",
    });
    setManualError("");
    setImportError("");
    setImportResult("");
    setManualDialog(true);
  };

  const closeManualDialog = () => {
    if (manualBusy) return;
    setManualDialog(false);
    setManualError("");
  };

  const saveManualRegistration = async (event) => {
    event.preventDefault();
    if (manualBusy) return;
    setManualBusy(true);
    setManualError("");
    try {
      const { data } = await pfePackService.addManualRegistration({
        ...manualForm,
        firstName: manualForm.firstName.trim(),
        lastName: manualForm.lastName.trim(),
        email: manualForm.email.trim(),
        phone: manualForm.phone.trim(),
        university: manualForm.university.trim(),
        city: manualForm.city.trim(),
      });
      if (!data?.registration?._id) throw new Error("Invalid manual registration response");
      setRegistrations((current) => [data.registration, ...current]);
      setSearchParams((params) => {
        params.set(PROGRAM_PARAM, manualForm.program);
        return params;
      }, { replace: true });
      setStatus("all");
      setSearch("");
      setActiveId(data.registration._id);
      setDetails(null);
      setDetailError(null);
      setImportResult(ta("manualComplete"));
      setManualDialog(false);
    } catch (requestError) {
      setManualError(requestError.response?.data?.message || ta("manualSaveError"));
    } finally {
      setManualBusy(false);
    }
  };

  const openEditDialog = (registration) => {
    setEditForm({
      fullName: registration.fullName || [registration.firstName, registration.lastName].filter(Boolean).join(" "),
      email: registration.email || "",
      phone: registration.phone || "",
      university: registration.university || "",
      city: registration.city || "",
      program: programOf(registration),
    });
    setEditError("");
    setEditDialog(true);
  };

  const closeEditDialog = () => {
    if (editBusy) return;
    setEditDialog(false);
    setEditError("");
  };

  const saveEditedRegistration = async (event) => {
    event.preventDefault();
    if (editBusy || !selected?._id) return;
    setEditBusy(true);
    setEditError("");
    try {
      const { data } = await pfePackService.updateAdminRegistration(selected._id, {
        ...editForm,
        fullName: editForm.fullName.trim(),
        email: editForm.email.trim(),
        phone: editForm.phone.trim(),
        university: editForm.university.trim(),
        city: editForm.city.trim(),
      });
      if (!data?.registration?._id) throw new Error("Invalid edit registration response");
      setRegistrations((current) => current.map((registration) => (
        registration._id === data.registration._id ? data.registration : registration
      )));
      setDetails((current) => (
        current?._id === data.registration._id ? { ...current, ...data.registration } : current
      ));
      setImportResult(ta("editComplete"));
      setEditDialog(false);
    } catch (requestError) {
      setEditError(requestError.response?.status === 409
        ? ta("editDuplicateError")
        : requestError.response?.data?.message || ta("editSaveError"));
    } finally {
      setEditBusy(false);
    }
  };

  const changeProgram = (next) => {
    if (next === program) return;
    setSearchParams((params) => {
      if (next === "all") params.delete(PROGRAM_PARAM);
      else params.set(PROGRAM_PARAM, next);
      return params;
    }, { replace: true });
    // La demande affichée n'appartient pas au programme choisi : grand écran →
    // la première demande de la nouvelle liste, petit écran → aucune.
    const current = registrations.find((registration) => registration._id === activeId);
    if (current && next !== "all" && programOf(current) !== next) {
      const first = filterRegistrations(registrations, { program: next, status, search })[0];
      setActiveId((matches(WIDE_LAYOUT) && first?._id) || "");
    }
  };

  // Le bouton disparaît avec l'état vide : le focus passe sur la liste.
  const showAllPrograms = () => {
    changeProgram("all");
    requestAnimationFrame(() => listRef.current?.focus());
  };

  // Étiquette discrète du programme d'une demande (liste et en-tête du détail).
  const programTag = (registration) => {
    const id = programOf(registration);
    const { Icon } = PROGRAM_META[id];
    return (
      <span className={`appfe-program-tag appfe-program-tone--${id}`}>
        <Icon size={12} aria-hidden="true" />
        {programLabel(id)}
      </span>
    );
  };

  const selectRegistration = (registration) => {
    setActiveId(registration._id);
    // Petit écran : le détail s'affiche sous la liste, on l'amène à l'écran.
    requestAnimationFrame(() => {
      if (matches(WIDE_LAYOUT) || !detailRef.current) return;
      detailRef.current.scrollIntoView({ behavior: matches("(prefers-reduced-motion: reduce)") ? "auto" : "smooth", block: "start" });
      detailRef.current.focus({ preventScroll: true });
    });
  };

  // Fermer le détail ramène le focus sur la ligne correspondante.
  const closeDetail = () => {
    const id = activeId;
    setActiveId("");
    requestAnimationFrame(() => {
      const selector = `[data-registration-id="${window.CSS?.escape ? window.CSS.escape(id) : id}"]`;
      const row = listRef.current?.querySelector(selector);
      (row || listRef.current)?.focus();
    });
  };

  const closeCallbackDialog = () => {
    if (statusBusy) return;
    setCallbackDialog(null);
    setCallbackError("");
    requestAnimationFrame(() => statusDialogReturnFocus.current?.focus());
  };

  const openCallbackDialog = (registration) => {
    statusDialogReturnFocus.current = document.activeElement;
    setCallbackDate("");
    setCallbackTime("");
    setCallbackQuickDelay(null);
    setCallbackNote("");
    setCallbackError("");
    setCallbackDialog(registration);
  };

  const closeContactDialog = () => {
    if (statusBusy) return;
    setContactDialog(null);
    setContactError("");
    requestAnimationFrame(() => statusDialogReturnFocus.current?.focus());
  };

  const openContactDialog = (registration) => {
    statusDialogReturnFocus.current = document.activeElement;
    setContactNote(registration.contactNote || "");
    setContactError("");
    setContactDialog(registration);
  };

  const changeStatus = async (registration, nextStatus) => {
    if (nextStatus === "callback") {
      openCallbackDialog(registration);
      return;
    }
    if (nextStatus === "contacted") {
      openContactDialog(registration);
      return;
    }
    if (statusBusy) return;
    setStatusBusy({ id: registration._id, status: nextStatus });
    try {
      const { data } = await pfePackService.updateStatus(registration._id, nextStatus);
      const updated = data?.registration;
      if (!updated?._id) throw new Error("Invalid response");
      // Liste et compteurs mis à jour localement, sans recharger la page.
      setRegistrations((list) => applyStatusUpdate(list, updated));
      setDetails((current) => (current?._id === updated._id ? { ...current, ...updated } : current));
      // Détail pas encore reçu : une réponse partie avant le changement serait
      // périmée (auteur du statut) ; elle est ignorée et le détail rechargé.
      if (details?._id !== updated._id) setDetailReloadKey((current) => current + 1);
      setFeedback({
        id: updated._id,
        type: "success",
        message: t("requestStatus.updated", { status: t(`requestStatus.${registrationStatus(updated)}`) }),
      });
    } catch {
      setFeedback({ id: registration._id, type: "error", message: t("requestStatus.updateError") });
    } finally {
      setStatusBusy(null);
    }
  };

  const saveContact = async (event) => {
    event.preventDefault();
    if (!contactDialog || statusBusy) return;
    setStatusBusy({ id: contactDialog._id, status: "contacted" });
    try {
      const { data } = await pfePackService.updateStatus(contactDialog._id, "contacted", contactNote.trim());
      const updated = data?.registration;
      if (!updated?._id) throw new Error("Invalid response");
      setRegistrations((list) => applyStatusUpdate(list, updated));
      setDetails((current) => (current?._id === updated._id ? { ...current, ...updated } : current));
      if (details?._id !== updated._id) setDetailReloadKey((current) => current + 1);
      setFeedback({
        id: updated._id,
        type: "success",
        message: t("requestStatus.updated", { status: t(`requestStatus.${registrationStatus(updated)}`) }),
      });
      setContactDialog(null);
      setContactError("");
      requestAnimationFrame(() => statusDialogReturnFocus.current?.focus());
    } catch {
      setContactError(t("requestStatus.updateError"));
    } finally {
      setStatusBusy(null);
    }
  };

  const scheduleCallback = async (event) => {
    event.preventDefault();
    if (!callbackDialog || statusBusy) return;
    const now = new Date();
    let callbackAt;
    try {
      callbackAt = zonedDateTimeToDate(callbackDate, callbackTime, CALLBACK_TIME_ZONE);
    } catch {
      setCallbackError(ta("callbackPast"));
      return;
    }
    if (callbackAt <= now || callbackAt.getTime() - now.getTime() > 48 * 60 * 60_000) {
      setCallbackError(ta("callbackPast"));
      return;
    }
    if (!callbackNote.trim()) {
      setCallbackError(ta("callbackNoteRequired"));
      return;
    }

    setStatusBusy({ id: callbackDialog._id, status: "callback" });
    try {
      const { data } = await pfePackService.scheduleCallback(callbackDialog._id, callbackAt.toISOString(), callbackNote.trim());
      const updated = data?.registration;
      if (!updated?._id) throw new Error("Invalid response");
      setRegistrations((list) => applyStatusUpdate(list, updated));
      setDetails((current) => (current?._id === updated._id ? { ...current, ...updated } : current));
      if (details?._id !== updated._id) setDetailReloadKey((current) => current + 1);
      setFeedback({
        id: updated._id,
        type: "success",
        message: ta("callbackScheduled", { date: formatCallbackDate(updated.callbackAt) }),
      });
      setCallbackDialog(null);
      requestAnimationFrame(() => statusDialogReturnFocus.current?.focus());
    } catch (requestError) {
      setCallbackError(requestError.response?.status === 400 ? ta("callbackPast") : t("requestStatus.updateError"));
    } finally {
      setStatusBusy(null);
    }
  };

  const setQuickCallbackDelay = (delayMinutes) => {
    const target = new Date(Math.floor((Date.now() + delayMinutes * 60_000) / 60_000) * 60_000);
    const { date, time } = getZonedDateTimeInputs(target, CALLBACK_TIME_ZONE);
    setCallbackDate(date);
    setCallbackTime(time);
    setCallbackQuickDelay(delayMinutes);
    setCallbackError("");
  };

  const renderList = () => {
    if (!loaded && loading) {
      return (
        <div className="appfe-state" role="status">
          <LoaderCircle className="appfe-spin" size={22} aria-hidden="true" />
          <span>{ta("loading")}</span>
        </div>
      );
    }
    if (!loaded && error) {
      return (
        <div className="appfe-state appfe-state--error" role="alert">
          <span className="appfe-state__icon"><CircleAlert size={22} aria-hidden="true" /></span>
          <span>{error}</span>
          <button type="button" className="btn btn-primary" onClick={refreshRegistrations}>{ta("retry")}</button>
        </div>
      );
    }
    if (!registrations.length) {
      return (
        <div className="appfe-state">
          <span className="appfe-state__icon"><Inbox size={24} aria-hidden="true" /></span>
          <strong>{ta("emptyTitle")}</strong>
          <span>{ta("emptyText")}</span>
        </div>
      );
    }
    if (!programTotal) {
      return (
        <div className="appfe-state">
          <span className="appfe-state__icon"><Inbox size={24} aria-hidden="true" /></span>
          <strong>{ta("emptyProgramTitle", { program: programLabel(program) })}</strong>
          <span>{ta("emptyProgramText", { program: programLabel(program) })}</span>
          <button type="button" className="btn btn-ghost appfe-btn" onClick={showAllPrograms}>{ta("showAllPrograms")}</button>
        </div>
      );
    }
    if (!filtered.length) {
      return (
        <div className="appfe-state">
          <span className="appfe-state__icon"><SearchX size={24} aria-hidden="true" /></span>
          <strong>{ta("noResultsTitle")}</strong>
          <span>{ta("noResultsText")}</span>
          <button type="button" className="btn btn-ghost appfe-btn" onClick={resetFilters}>{ta("resetFilters")}</button>
        </div>
      );
    }
    return (
      <ul className="appfe-list">
        {filtered.map((registration) => {
          const isActive = registration._id === activeId;
          const place = [registration.university, registration.city].filter(Boolean).join(" · ");
          return (
            <li key={registration._id}>
              <button
                type="button"
                className={`appfe-row${isActive ? " appfe-row--active" : ""}`}
                data-registration-id={registration._id}
                aria-pressed={isActive}
                onClick={() => selectRegistration(registration)}
              >
                <span className="appfe-avatar" aria-hidden="true">
                  {initials(registration.fullName || registration.firstName, registration.lastName) || <UserRound size={16} />}
                </span>
                <span className="appfe-row__main">
                  <span className="appfe-row__name">
                    <strong>{displayRegistrationName(registration)}</strong>
                    {programTag(registration)}
                  </span>
                  {registration.email && <small className="appfe-row__email" dir="ltr">{registration.email}</small>}
                  {place && <small className="appfe-row__place">{place}</small>}
                </span>
                <span className="appfe-row__side">
                  <time dateTime={registration.createdAt}>{formatDate(registration.createdAt)}</time>
                  <RequestStatusBadge status={registration.status} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  };

  // Valeur absente : « Non renseigné ».
  const fact = (Icon, label, value, props = {}) => (
    <div>
      <dt><Icon size={14} aria-hidden="true" />{label}</dt>
      {value ? <dd {...props}>{value}</dd> : <dd className="appfe-facts__empty">{ta("notProvided")}</dd>}
    </div>
  );

  const renderDetail = () => {
    if (!selected) {
      return (
        <div className="appfe-state appfe-state--compact">
          <span className="appfe-state__icon"><UserRound size={22} aria-hidden="true" /></span>
          <span>{ta("selectHint")}</span>
        </div>
      );
    }
    const onsite = selected.locationMode === "onsite";
    const busy = statusBusy?.id === selected._id ? statusBusy.status : "";
    const shownFeedback = feedback?.id === selected._id ? feedback : null;
    const updatedMeta = selected.statusUpdatedAt && (detail || selected.statusUpdatedBy)
      ? t("requestStatus.updatedBy", { name: selected.statusUpdatedBy?.name || "—", date: formatDate(selected.statusUpdatedAt, true) })
      : null;
    const technologyGroups = groupTechnologies(selected.technologies);
    const section = (key, title, children) => (
      <section className="appfe-section" aria-labelledby={`${sectionId}-${key}`}>
        <h3 className="appfe-section__title" id={`${sectionId}-${key}`}>{title}</h3>
        {children}
      </section>
    );

    return (
      <>
        <header className="appfe-detail__head">
          <span className="appfe-avatar appfe-avatar--lg" aria-hidden="true">
            {initials(selected.fullName || selected.firstName, selected.lastName) || <UserRound size={20} />}
          </span>
          <div className="appfe-detail__title">
            <h2>{displayRegistrationName(selected)}</h2>
            <div className="appfe-detail__meta">
              {programTag(selected)}
              {selected.source === "pdf-import" && <span className="appfe-imported-tag">{ta("pdfImported")}</span>}
              {selected.source === "admin-entry" && <span className="appfe-imported-tag">{ta("manualSource")}</span>}
              <RequestStatusBadge status={selected.status} />
              <span className="appfe-detail__received">
                <CalendarClock size={14} aria-hidden="true" />
                {ta("receivedAt", { date: formatDate(selected.createdAt, true) })}
              </span>
            </div>
          </div>
          <button type="button" className="appfe-detail__close" onClick={closeDetail} aria-label={ta("closeDetail")}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="appfe-detail__actions">
          {!isPfeStaff && ["pdf-import", "admin-entry"].includes(selected.source) && (
            <button type="button" className="btn btn-ghost appfe-btn" onClick={() => openEditDialog(selected)}>
              <Pencil size={16} aria-hidden="true" />
              {ta("editStudent")}
            </button>
          )}
          {selected.email && (
            <a className="btn btn-ghost appfe-btn" href={mailtoHref(selected.email)}><Mail size={16} aria-hidden="true" />{ta("sendEmail")}</a>
          )}
          {selected.phone && (
            <a className="btn btn-ghost appfe-btn" href={telHref(selected.phone)}><Phone size={16} aria-hidden="true" />{ta("call")}</a>
          )}
        </div>

        {section("contact", ta("sectionContact"), (
          <dl className="appfe-facts">
            {fact(Mail, ta("email"), selected.email && <BreakableEmail email={selected.email} />, { dir: "ltr" })}
            {fact(Phone, ta("phone"), selected.phone, { dir: "ltr" })}
          </dl>
        ))}

        {selected.appointmentAt && section("appointment", ta("sectionAppointment"), (
          <>
            <dl className="appfe-facts">
              {fact(CalendarClock, ta("appointmentDateTime"), formatAppointment(selected.appointmentAt, selected.appointmentTimeZone), { dir: "auto" })}
            </dl>
            <p className="appfe-appointment-pending"><CircleAlert size={15} aria-hidden="true" />{ta("appointmentPending")}</p>
          </>
        ))}

        {selected.status === "callback" && selected.callbackAt && section("callbackInfo", ta("callbackAt"), (
          <div className="appfe-callback-info">
            <p>{ta("callbackAtLabel", { date: formatCallbackDate(selected.callbackAt) })}</p>
            {selected.callbackNote && (
              <p><strong>{ta("callbackNoteLabel")}:</strong> {selected.callbackNote}</p>
            )}
          </div>
        ))}

        {section("profile", ta("sectionProfile"), (
          <dl className="appfe-facts">
            {fact(School, ta("university"), selected.university)}
            {fact(MapPin, ta("city"), selected.city)}
          </dl>
        ))}

        {section("internship", ta("sectionInternship"), (
          <dl className="appfe-facts">
            {fact(onsite ? Building2 : Laptop, ta("locationMode"), selected.locationMode ? ta(onsite ? "onsite" : "remote") : "")}
            {onsite && fact(MapPinned, ta("preferredLocation"), selected.preferredLocation)}
          </dl>
        ))}

        {section("technologies", ta("technologiesCount", { count: selected.technologies?.length || 0 }), (
          technologyGroups.length ? (
            <ul className="appfe-techs">
              {technologyGroups.map((group) => (
                <li className="appfe-tech" key={group.name}>
                  <span className="appfe-tech__name">{group.name}</span>
                  {group.details.length > 0 && (
                    <span className="appfe-tech__details">
                      {group.details.map((item) => <span className="appfe-tech__detail" key={item}>{item}</span>)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : <p className="appfe-facts__empty">{ta("notProvided")}</p>
        ))}

        {detail?.contactNote && section("contactNote", ta("contactNoteSaved"), <p className="appfe-subject">{detail.contactNote}</p>)}
        {detail?.subject && section("subject", ta("subject"), <p className="appfe-subject">{detail.subject}</p>)}
        {detailLoading && (
          <p className="appfe-detail__loading" role="status">
            <LoaderCircle className="appfe-spin" size={15} aria-hidden="true" />{ta("loadingDetails")}
          </p>
        )}
        {detailFailed && (
          <div className="appfe-feedback appfe-feedback--error" role="alert">
            <CircleAlert size={16} aria-hidden="true" />
            <span>{detailError.message}</span>
            <button type="button" className="appfe-feedback__action" onClick={retryDetail}>{ta("retry")}</button>
          </div>
        )}

        <div className="appfe-status">
          <RequestStatusPicker
            value={selected.status}
            busyStatus={busy}
            onChange={(nextStatus) => changeStatus(selected, nextStatus)}
            meta={updatedMeta}
            statuses={editableStatuses}
            rescheduleStatus="callback"
          />
          <div className="appfe-status__live" aria-live="polite">
            {shownFeedback && (
              <p className={`appfe-feedback appfe-feedback--${shownFeedback.type}`} role={shownFeedback.type === "error" ? "alert" : undefined}>
                {shownFeedback.type === "error" ? <CircleAlert size={16} aria-hidden="true" /> : <CircleCheck size={16} aria-hidden="true" />}
                <span>{shownFeedback.message}</span>
              </p>
            )}
          </div>
        </div>
      </>
    );
  };

  // Aucune demande dans le programme choisi : pas de panneau de détail vide.
  const showDetailPanel = loaded && programTotal > 0;

  return (
    <DashboardLayout title={ta("title")} subtitle={ta("subtitle")}>
      <div className="appfe-page">
        <section className="appfe-toolbar" aria-label={ta("toolbarLabel")}>
          <div className="appfe-toolbar__row">
            <div className="appfe-programs" role="group" aria-label={ta("programFilterLabel")}>
              {PROGRAM_FILTERS.map(({ id, Icon }) => (
                <button
                  key={id}
                  type="button"
                  className={`appfe-program appfe-program-tone--${id}`}
                  aria-pressed={program === id}
                  onClick={() => changeProgram(id)}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span className="appfe-program__label">{programLabel(id)}</span>
                  <span className="appfe-program__count">{programCounts[id]}</span>
                </button>
              ))}
            </div>
            <div className="appfe-toolbar__actions">
              {!isPfeStaff && <>
                <button type="button" className="btn btn-ghost appfe-btn" onClick={openManualDialog} disabled={loading}>
                  <UserPlus size={16} aria-hidden="true" />
                  {ta("manualAdd")}
                </button>
                <input
                  ref={importFileRef}
                  className="appfe-sr-only"
                  type="file"
                  accept="application/pdf,.pdf"
                  aria-label={ta("importPdf")}
                  tabIndex={-1}
                  onChange={chooseImportPdf}
                />
                <button
                  type="button"
                  className="btn btn-ghost appfe-btn"
                  onClick={() => importFileRef.current?.click()}
                  disabled={Boolean(importBusy) || loading}
                >
                  {importBusy === "reading"
                    ? <LoaderCircle className="appfe-spin" size={16} aria-hidden="true" />
                    : <FileUp size={16} aria-hidden="true" />}
                  {importBusy === "reading" ? ta("importReading") : ta("importPdf")}
                </button>
              </>}
              <button type="button" className="btn btn-ghost appfe-btn" onClick={refreshRegistrations} disabled={loading}>
                <RefreshCw size={16} className={loading && loaded ? "appfe-spin" : ""} aria-hidden="true" />
                {ta("refresh")}
              </button>
              {!isPfeStaff && (
                <button type="button" className="btn btn-primary appfe-btn" onClick={exportEmails} disabled={!programTotal}>
                  <Download size={16} aria-hidden="true" />
                  {ta("export")}
                </button>
              )}
            </div>
          </div>
          <RequestStatusFilter value={status} counts={counts} onChange={setStatus} statuses={PFE_PACK_STATUSES} />
          <label className="appfe-search">
            <span className="appfe-sr-only">{ta("searchLabel")}</span>
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={search}
              maxLength={100}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={ta("searchPlaceholder")}
            />
            {search && (
              <button type="button" onClick={() => setSearch("")} aria-label={t("common.clearSearch")}>
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </label>
        </section>

        {importResult && (
          <div className="appfe-feedback appfe-feedback--success" role="status">
            <CircleCheck size={16} aria-hidden="true" />
            <span>{importResult}</span>
          </div>
        )}
        {importError && !importModal && (
          <div className="appfe-feedback appfe-feedback--error" role="alert">
            <CircleAlert size={16} aria-hidden="true" />
            <span>{importError}</span>
          </div>
        )}

        {loaded && error && (
          <div className="appfe-feedback appfe-feedback--error" role="alert">
            <CircleAlert size={16} aria-hidden="true" />
            <span>{error}</span>
            <button type="button" className="appfe-feedback__action" onClick={refreshRegistrations} disabled={loading}>{ta("retry")}</button>
          </div>
        )}

        <div className={`appfe-layout${showDetailPanel ? "" : " appfe-layout--single"}`}>
          <section className="appfe-panel appfe-list-panel" aria-busy={loading} ref={listRef} tabIndex={-1} aria-label={ta("listLabel")}>
            {showDetailPanel && (
              <div className="appfe-list__head" aria-live="polite">
                {hasFilters
                  ? ta("filteredCount", { shown: filtered.length, total: programTotal })
                  : ta("count", { count: programTotal })}
              </div>
            )}
            {renderList()}
          </section>

          {showDetailPanel && (
            <aside
              className={`appfe-panel appfe-detail${selected ? "" : " appfe-detail--empty"}`}
              ref={detailRef}
              tabIndex={-1}
              aria-label={ta("detailLabel")}
            >
              {renderDetail()}
            </aside>
          )}
        </div>

        {contactDialog && (
          <div className="appfe-modal-backdrop">
            <section
              className="appfe-callback-modal appfe-contact-modal"
              ref={contactDialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${sectionId}-contact-title`}
            >
              <div className="appfe-contact-modal__head">
                <h2 id={`${sectionId}-contact-title`}>{ta("contactDialogTitle")}</h2>
                <button
                  type="button"
                  className="appfe-contact-modal__close"
                  onClick={closeContactDialog}
                  disabled={Boolean(statusBusy)}
                  aria-label={ta("closeContactDialog")}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
              <p className="appfe-callback-modal__student">{displayRegistrationName(contactDialog)}</p>
              <form onSubmit={saveContact}>
                <label className="appfe-callback-modal__field">
                  <span>{ta("contactNoteLabel")} ({ta("contactNoteOptional")})</span>
                  <textarea
                    ref={contactNoteRef}
                    value={contactNote}
                    maxLength={500}
                    rows={4}
                    placeholder={ta("contactNotePlaceholder")}
                    onChange={(event) => { setContactNote(event.target.value); setContactError(""); }}
                  />
                </label>
                {contactError && <p className="appfe-feedback appfe-feedback--error" role="alert">{contactError}</p>}
                <div className="appfe-callback-modal__actions">
                  <button type="submit" className="btn btn-primary appfe-btn" disabled={Boolean(statusBusy)}>
                    {statusBusy
                      ? <LoaderCircle className="appfe-spin" size={16} aria-hidden="true" />
                      : <CircleCheck size={16} aria-hidden="true" />}
                    {ta("contactSave")}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}

        {callbackDialog && (
          <div className="appfe-modal-backdrop">
            <section
              className="appfe-callback-modal"
              ref={callbackDialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${sectionId}-callback-title`}
            >
              <h2 id={`${sectionId}-callback-title`}>{ta("scheduleCallback")}</h2>
              <p className="appfe-callback-modal__student">{displayRegistrationName(callbackDialog)}</p>
              <form onSubmit={scheduleCallback}>
                <div className="appfe-callback-modal__field">
                  <span>{ta("callbackQuickLabel")}</span>
                  <div className="appfe-callback-modal__quick" role="group" aria-label={ta("callbackQuickLabel")}>
                    {CALLBACK_QUICK_DELAYS.map((delay) => (
                      <button
                        key={delay}
                        type="button"
                        className={`appfe-callback-modal__quick-button${callbackQuickDelay === delay ? " is-selected" : ""}`}
                        onClick={() => setQuickCallbackDelay(delay)}
                        disabled={Boolean(statusBusy)}
                      >
                        {ta(`callbackQuick.${delay}`)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="appfe-callback-modal__date-time">
                  <label className="appfe-callback-modal__field">
                    <span>{ta("callbackDate")}</span>
                    <input
                      ref={callbackDateRef}
                      type="date"
                      value={callbackDate}
                      min={callbackToday.date}
                      max={callbackMaxDate}
                      required
                      onChange={(event) => { setCallbackDate(event.target.value); setCallbackQuickDelay(null); setCallbackError(""); }}
                    />
                  </label>
                  <label className="appfe-callback-modal__field">
                    <span>{ta("callbackAt")}</span>
                    <input
                      type="time"
                      value={callbackTime}
                      min={callbackDate === callbackToday.date ? callbackToday.time : undefined}
                      required
                      onChange={(event) => { setCallbackTime(event.target.value); setCallbackQuickDelay(null); setCallbackError(""); }}
                    />
                  </label>
                </div>
                <small className="appfe-callback-modal__timezone">{ta("callbackTimeHelp")}</small>
                <label className="appfe-callback-modal__field">
                  <span>{ta("callbackNote")} <span aria-hidden="true">*</span></span>
                  <textarea
                    value={callbackNote}
                    maxLength={500}
                    required
                    rows={3}
                    placeholder={ta("callbackNotePlaceholder")}
                    onChange={(event) => { setCallbackNote(event.target.value); setCallbackError(""); }}
                  />
                </label>
                {callbackError && <p className="appfe-feedback appfe-feedback--error" role="alert">{callbackError}</p>}
                <div className="appfe-callback-modal__actions">
                  <button type="button" className="btn btn-ghost appfe-btn" onClick={closeCallbackDialog} disabled={Boolean(statusBusy)}>
                    {ta("callbackCancel")}
                  </button>
                  <button type="submit" className="btn btn-primary appfe-btn" disabled={Boolean(statusBusy)}>
                    {statusBusy ? <LoaderCircle className="appfe-spin" size={16} aria-hidden="true" /> : <CalendarClock size={16} aria-hidden="true" />}
                    {ta("callbackSave")}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}

        {importModal && (
          <Modal
            title={ta("importTitle")}
            titleIcon={<FileUp size={18} aria-hidden="true" />}
            onClose={closeImportModal}
            maxWidth={1120}
            className="appfe-import-modal"
          >
            <p className="appfe-import-modal__help">{ta("importHelp")}</p>
            <p className="appfe-import-modal__filename" dir="auto">{importFileName}</p>
            <label className="appfe-import-program">
              <span>{ta("defaultImportProgram")}</span>
              <select
                value={importProgram}
                onChange={(event) => {
                  const nextProgram = event.target.value;
                  setImportProgram(nextProgram);
                  setImportContacts((contacts) => contacts.map((contact) => (
                    contact.programDetected ? contact : { ...contact, program: nextProgram }
                  )));
                }}
              >
                {PROGRAM_FILTERS.filter(({ id }) => id !== "all").map(({ id }) => (
                  <option key={id} value={id}>{programLabel(id)}</option>
                ))}
              </select>
            </label>
            <p className="appfe-import-modal__count" aria-live="polite">
              {ta("importCount", { count: validImportCount })}
            </p>
            <div className="appfe-import-table-wrap">
              <table className="appfe-import-table">
                <thead>
                  <tr>
                    <th scope="col">{ta("importName")}</th>
                    <th scope="col">{ta("importEmail")}</th>
                    <th scope="col">{ta("importPhone")}</th>
                    <th scope="col">{ta("importUniversity")}</th>
                    <th scope="col">{ta("destinationProgram")}</th>
                    <th scope="col"><span className="appfe-sr-only">{ta("importActions")}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {importContacts.map((contact, index) => (
                    <tr key={contact.rowId}>
                      <td><input aria-label={`${ta("importName")} ${index + 1}`} maxLength={161} value={contact.fullName} onChange={(event) => updateImportContact(index, "fullName", event.target.value)} /></td>
                      <td><input aria-label={`${ta("importEmail")} ${index + 1}`} type="email" maxLength={254} dir="ltr" value={contact.email} onChange={(event) => updateImportContact(index, "email", event.target.value)} /></td>
                      <td><input aria-label={`${ta("importPhone")} ${index + 1}`} type="tel" maxLength={32} dir="ltr" value={contact.phone} onChange={(event) => updateImportContact(index, "phone", event.target.value)} /></td>
                      <td><input aria-label={`${ta("importUniversity")} ${index + 1}`} maxLength={160} value={contact.university} onChange={(event) => updateImportContact(index, "university", event.target.value)} /></td>
                      <td>
                        <select
                          aria-label={`${ta("destinationProgram")} ${index + 1}`}
                          value={contact.program || importProgram}
                          onChange={(event) => updateImportContact(index, "program", event.target.value)}
                        >
                          {PROGRAM_FILTERS.filter(({ id }) => id !== "all").map(({ id }) => (
                            <option key={id} value={id}>{programLabel(id)}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="appfe-import-table__remove"
                          onClick={() => removeImportContact(index)}
                          aria-label={`${ta("importRemove")} ${index + 1}`}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {importError && (
              <p className="appfe-feedback appfe-feedback--error" role="alert">
                <CircleAlert size={16} aria-hidden="true" />
                <span>{importError}</span>
              </p>
            )}
            <div className="appfe-import-modal__footer">
              <button
                type="button"
                className="btn btn-ghost appfe-btn"
                onClick={addImportContact}
                disabled={Boolean(importBusy) || importContacts.length >= IMPORT_CONTACT_LIMIT}
              >
                {ta("importAddRow")}
              </button>
              <button type="button" className="btn btn-ghost appfe-btn" onClick={closeImportModal} disabled={Boolean(importBusy)}>
                {ta("callbackCancel")}
              </button>
              <button type="button" className="btn btn-primary appfe-btn" onClick={saveImportedContacts} disabled={!validImportCount || Boolean(importBusy)}>
                {importBusy === "saving"
                  ? <LoaderCircle className="appfe-spin" size={16} aria-hidden="true" />
                  : <CircleCheck size={16} aria-hidden="true" />}
                {importBusy === "saving" ? ta("importSaving") : ta("importSave", { count: validImportCount })}
              </button>
            </div>
          </Modal>
        )}

        {manualDialog && (
          <Modal
            title={ta("manualTitle")}
            titleIcon={<UserPlus size={18} aria-hidden="true" />}
            onClose={closeManualDialog}
            maxWidth={620}
            className="appfe-manual-modal"
          >
            <p className="appfe-manual-modal__help">{ta("manualHelp")}</p>
            <form onSubmit={saveManualRegistration} className="appfe-manual-form">
              <label>
                <span>{ta("manualFirstName")}</span>
                <input
                  type="text"
                  autoComplete="given-name"
                  maxLength={80}
                  value={manualForm.firstName}
                  onChange={(event) => { setManualForm((form) => ({ ...form, firstName: event.target.value })); setManualError(""); }}
                />
              </label>
              <label>
                <span>{ta("manualLastName")}</span>
                <input
                  type="text"
                  autoComplete="family-name"
                  maxLength={80}
                  value={manualForm.lastName}
                  onChange={(event) => { setManualForm((form) => ({ ...form, lastName: event.target.value })); setManualError(""); }}
                />
              </label>
              <label>
                <span>{ta("importEmail")}</span>
                <input
                  type="email"
                  autoComplete="email"
                  dir="ltr"
                  maxLength={254}
                  value={manualForm.email}
                  onChange={(event) => { setManualForm((form) => ({ ...form, email: event.target.value })); setManualError(""); }}
                />
              </label>
              <label>
                <span>{ta("importPhone")}</span>
                <input
                  type="tel"
                  autoComplete="tel"
                  dir="ltr"
                  maxLength={32}
                  value={manualForm.phone}
                  onChange={(event) => { setManualForm((form) => ({ ...form, phone: event.target.value })); setManualError(""); }}
                />
              </label>
              <label>
                <span>{ta("importUniversity")}</span>
                <input
                  type="text"
                  autoComplete="organization"
                  maxLength={160}
                  value={manualForm.university}
                  onChange={(event) => { setManualForm((form) => ({ ...form, university: event.target.value })); setManualError(""); }}
                />
              </label>
              <label>
                <span>{ta("destinationProgram")}</span>
                <select
                  value={manualForm.program}
                  onChange={(event) => { setManualForm((form) => ({ ...form, program: event.target.value })); setManualError(""); }}
                >
                  {PROGRAM_FILTERS.filter(({ id }) => id !== "all").map(({ id }) => (
                    <option key={id} value={id}>{programLabel(id)}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>{ta("city")}</span>
                <input
                  type="text"
                  maxLength={100}
                  value={manualForm.city}
                  onChange={(event) => { setManualForm((form) => ({ ...form, city: event.target.value })); setManualError(""); }}
                />
              </label>
              <p className="appfe-manual-modal__notice">{ta("manualConsentNotice")}</p>
              {manualError && (
                <p className="appfe-feedback appfe-feedback--error" role="alert">
                  <CircleAlert size={16} aria-hidden="true" />
                  <span>{manualError}</span>
                </p>
              )}
              <div className="appfe-import-modal__footer">
                <button type="button" className="btn btn-ghost appfe-btn" onClick={closeManualDialog} disabled={manualBusy}>
                  {ta("callbackCancel")}
                </button>
                <button type="submit" className="btn btn-primary appfe-btn" disabled={manualBusy}>
                  {manualBusy
                    ? <LoaderCircle className="appfe-spin" size={16} aria-hidden="true" />
                    : <CircleCheck size={16} aria-hidden="true" />}
                  {manualBusy ? ta("manualSaving") : ta("manualSave")}
                </button>
              </div>
            </form>
          </Modal>
        )}

        {editDialog && (
          <Modal
            title={ta("editTitle")}
            titleIcon={<Pencil size={18} aria-hidden="true" />}
            onClose={closeEditDialog}
            maxWidth={620}
            className="appfe-manual-modal"
          >
            <p className="appfe-manual-modal__help">{ta("editHelp")}</p>
            <form onSubmit={saveEditedRegistration} className="appfe-manual-form">
              <label>
                <span>{ta("importName")}</span>
                <input
                  type="text"
                  autoComplete="name"
                  maxLength={161}
                  value={editForm.fullName}
                  onChange={(event) => { setEditForm((form) => ({ ...form, fullName: event.target.value })); setEditError(""); }}
                />
              </label>
              <label>
                <span>{ta("importEmail")}</span>
                <input
                  type="email"
                  autoComplete="email"
                  dir="ltr"
                  maxLength={254}
                  value={editForm.email}
                  onChange={(event) => { setEditForm((form) => ({ ...form, email: event.target.value })); setEditError(""); }}
                />
              </label>
              <label>
                <span>{ta("importPhone")}</span>
                <input
                  type="tel"
                  autoComplete="tel"
                  dir="ltr"
                  maxLength={32}
                  value={editForm.phone}
                  onChange={(event) => { setEditForm((form) => ({ ...form, phone: event.target.value })); setEditError(""); }}
                />
              </label>
              <label>
                <span>{ta("importUniversity")}</span>
                <input
                  type="text"
                  autoComplete="organization"
                  maxLength={160}
                  value={editForm.university}
                  onChange={(event) => { setEditForm((form) => ({ ...form, university: event.target.value })); setEditError(""); }}
                />
              </label>
              <label>
                <span>{ta("destinationProgram")}</span>
                <select
                  value={editForm.program}
                  onChange={(event) => { setEditForm((form) => ({ ...form, program: event.target.value })); setEditError(""); }}
                >
                  {PROGRAM_FILTERS.filter(({ id }) => id !== "all").map(({ id }) => (
                    <option key={id} value={id}>{programLabel(id)}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>{ta("city")}</span>
                <input
                  type="text"
                  maxLength={100}
                  value={editForm.city}
                  onChange={(event) => { setEditForm((form) => ({ ...form, city: event.target.value })); setEditError(""); }}
                />
              </label>
              {editError && (
                <p className="appfe-feedback appfe-feedback--error" role="alert">
                  <CircleAlert size={16} aria-hidden="true" />
                  <span>{editError}</span>
                </p>
              )}
              <div className="appfe-import-modal__footer">
                <button type="button" className="btn btn-ghost appfe-btn" onClick={closeEditDialog} disabled={editBusy}>
                  {ta("callbackCancel")}
                </button>
                <button type="submit" className="btn btn-primary appfe-btn" disabled={editBusy}>
                  {editBusy
                    ? <LoaderCircle className="appfe-spin" size={16} aria-hidden="true" />
                    : <CircleCheck size={16} aria-hidden="true" />}
                  {editBusy ? ta("editSaving") : ta("editSave")}
                </button>
              </div>
            </form>
          </Modal>
        )}
      </div>
    </DashboardLayout>
  );
}
