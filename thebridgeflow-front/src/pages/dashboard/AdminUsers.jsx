import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  FiUsers, FiAlertTriangle, FiDownload, FiTrash2,
  FiMoreVertical, FiChevronUp, FiChevronDown, FiChevronLeft, FiChevronRight,
  FiCheckCircle, FiUserPlus, FiCopy, FiEye, FiEyeOff,
} from "react-icons/fi";
import DashboardLayout from "../../components/layout/DashboardLayout.jsx";
import Modal from "../../components/common/Modal.jsx";
import DestructiveActionModal from "../../components/common/DestructiveActionModal.jsx";
import Loader from "../../components/common/Loader.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { adminService } from "../../services/admin.service.js";
import { exportUsersPDF } from "../../utils/exportUsersPDF.js";
import { pdfExportContext, resolveLocale } from "./candidatures/candidatesUtils.js";
import "./StudentDashboard.css";
import "./AdminFormations.css";
import "./AdminUsers.css";

const ASSIGNABLE_ROLES = ["étudiant", "admin"];

const ROLE_LABEL_KEY = {
  "étudiant": "adminUsers.roleStudent",
  "admin":    "adminUsers.roleAdmin",
};

const ROLE_BADGE = {
  "étudiant": "badge-primary",
  "admin":    "badge-danger",
};

const AVATAR_COLORS = ["#4F46E5", "#10B981", "#F59E0B", "#EF4444", "#8B5CF6", "#0EA5E9", "#EC4899"];
function avatarColor(name = "") {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

const PAGE_SIZES = [6, 10, 25, 50];

function formatDate(d, locale = "fr-FR") {
  if (!d) return "—";
  return new Date(d).toLocaleDateString(locale);
}
const isAccountActive = (user) => user?.isVerified === true && user?.isActive === true;

function extractErrorMessage(err, fallback) {
  return err?.response?.data?.message || fallback;
}

function csvEscape(value) {
  const s = String(value ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function exportUsersCSV(rows, t, emailsOnly = false, locale = "fr-FR") {
  const headers = emailsOnly ? [t("adminUsers.csvColEmail")] : [
    t("adminUsers.csvColUser"), t("adminUsers.csvColEmail"), t("adminUsers.csvColRole"),
    t("adminUsers.csvColStatus"), t("adminUsers.csvColJoined"),
  ];
  const lines = rows.map((u) => (emailsOnly ? [u.email] : [
    u.name, u.email, t(ROLE_LABEL_KEY[u.role] || u.role),
    !u.isVerified ? t("adminUsers.verifiedNo") : isAccountActive(u) ? t("adminUsers.statusActive") : t("adminUsers.statusInactive"),
    formatDate(u.createdAt, locale),
  ]).map(csvEscape).join(","));
  const csv = [headers.join(","), ...lines].join("\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${emailsOnly ? "emails" : "utilisateurs"}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function getPageNumbers(current, total) {
  const delta = 1;
  const range = [];
  for (let i = Math.max(1, current - delta); i <= Math.min(total, current + delta); i++) range.push(i);
  if (range[0] > 1) {
    if (range[0] > 2) range.unshift("…");
    range.unshift(1);
  }
  if (range[range.length - 1] < total) {
    if (range[range.length - 1] < total - 1) range.push("…");
    range.push(total);
  }
  return range;
}

/* ─── Icône de tri ────────────────────────────────────────────────────────── */
function SortIcon({ active, dir }) {
  return (
    <span className="af-sort-ico" aria-hidden="true">
      <FiChevronUp size={10} className={active && dir === "asc" ? "af-sort-ico--active" : ""} />
      <FiChevronDown size={10} className={active && dir === "desc" ? "af-sort-ico--active" : ""} />
    </span>
  );
}

/* ─── Menu d'actions par ligne ("•••") ────────────────────────────────────── */
function RowActionsMenu({ isSelf, isActive, statusUpdating, onViewDetail, onToggleStatus, onChangeRole, onDelete }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  return (
    <div className="af-row-menu" ref={ref}>
      <button type="button" className="af-icon-btn" onClick={() => setOpen((v) => !v)} aria-label={t("adminUsers.actionsAriaLabel")}>
        <FiMoreVertical size={16} />
      </button>
      {open && (
        <div className="af-row-menu-dropdown" role="menu">
          <button type="button" role="menuitem" onClick={() => { setOpen(false); onViewDetail(); }}>
            {t("adminUsers.viewDetailAction")}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={(isSelf && isActive) || statusUpdating}
            title={isSelf && isActive ? t("adminUsers.cannotDisableSelf") : undefined}
            onClick={() => { setOpen(false); onToggleStatus(); }}
          >
            {isActive ? t("adminUsers.deactivateAction") : t("adminUsers.activateAction")}
          </button>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); onChangeRole(); }}>
            {t("adminUsers.changeRoleAction")}
          </button>
          <button
            type="button"
            role="menuitem"
            className="af-row-menu-danger"
            disabled={isSelf}
            title={isSelf ? t("adminUsers.cannotDeleteSelf") : undefined}
            onClick={() => { setOpen(false); onDelete(); }}
          >
            {t("notifications.deleteLabel")}
          </button>
        </div>
      )}
    </div>
  );
}

/* ─── Formulaire "Nouvel utilisateur" ─────────────────────────────────────── */
function CreateUserForm({ onCancel, onCreated, t }) {
  const [name,         setName]         = useState("");
  const [email,        setEmail]        = useState("");
  const [role,         setRole]         = useState("étudiant");
  const [autoPassword, setAutoPassword] = useState(true);
  const [password,     setPassword]     = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting,   setSubmitting]   = useState(false);
  const [error,        setError]        = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      setError(t("adminUsers.errors.nameEmailRequired"));
      return;
    }
    if (!autoPassword && password.length < 6) {
      setError(t("adminUsers.errors.passwordTooShort"));
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const { data } = await adminService.createUser({
        name: name.trim(),
        email: email.trim(),
        role,
        password: autoPassword ? undefined : password,
      });
      onCreated(data);
    } catch (err) {
      setError(extractErrorMessage(err, t("adminUsers.errors.createFailed")));
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className="af-form-row">
        <label className="label" htmlFor="au-create-name">{t("adminUsers.createNameLabel")}</label>
        <input id="au-create-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </div>

      <div className="af-form-row">
        <label className="label" htmlFor="au-create-email">{t("adminUsers.createEmailLabel")}</label>
        <input id="au-create-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>

      <div className="af-form-row">
        <label className="label" htmlFor="au-create-role">{t("adminUsers.createRoleLabel")}</label>
        <select id="au-create-role" className="input" value={role} onChange={(e) => setRole(e.target.value)}>
          {ASSIGNABLE_ROLES.map((r) => (
            <option key={r} value={r}>{t(ROLE_LABEL_KEY[r])}</option>
          ))}
        </select>
      </div>

      <div className="af-form-row af-form-row--checkbox">
        <label className="af-checkbox-label" htmlFor="au-create-autopass">
          <input
            id="au-create-autopass"
            type="checkbox"
            checked={autoPassword}
            onChange={(e) => setAutoPassword(e.target.checked)}
          />
          {t("adminUsers.createAutoPasswordLabel")}
        </label>
      </div>

      {!autoPassword && (
        <div className="af-form-row">
          <label className="label" htmlFor="au-create-password">{t("adminUsers.createPasswordLabel")}</label>
          <div className="au-password-field">
            <input
              id="au-create-password"
              type={showPassword ? "text" : "password"}
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="au-password-toggle"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? t("adminUsers.hidePasswordLabel") : t("adminUsers.showPasswordLabel")}
            >
              {showPassword ? <FiEyeOff size={15} /> : <FiEye size={15} />}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="af-form-error">
          <FiAlertTriangle size={15} />
          <span>{error}</span>
        </div>
      )}

      <div className="modal-footer" style={{ padding: "16px 0 0", borderTop: "none" }}>
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={submitting}>
          {t("common.cancel")}
        </button>
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? t("adminUsers.createSubmitting") : t("adminUsers.createSubmit")}
        </button>
      </div>
    </form>
  );
}

/* ─── Écran de succès (mot de passe généré) ───────────────────────────────── */
function CreateUserSuccess({ result, onClose, t }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(result.generatedPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard indisponible — pas critique */ }
  };

  return (
    <div>
      <div className="au-detail-badges" style={{ marginBottom: 16 }}>
        <span className="badge badge-success">
          <FiCheckCircle size={12} /> {t("adminUsers.createSuccessTitle")}
        </span>
      </div>

      {result.generatedPassword && (
        <>
          <div className="af-form-row">
            <label className="label">{t("adminUsers.createSuccessGeneratedPassword")}</label>
            <div className="au-password-reveal">
              <code>{result.generatedPassword}</code>
              <button type="button" className="btn btn-ghost" onClick={handleCopy}>
                <FiCopy size={13} /> {copied ? t("adminUsers.copiedPassword") : t("adminUsers.copyPassword")}
              </button>
            </div>
          </div>
        </>
      )}

      <p className="au-user-email" style={{ marginTop: 8 }}>
        {result.emailSent
          ? t("adminUsers.createSuccessEmailSent", { email: result.user.email })
          : t("adminUsers.createSuccessEmailFailed")}
      </p>
      <p className="au-user-email">
        {result.verificationEmailSent
          ? t("adminUsers.verificationEmailSent", { email: result.user.email })
          : t("adminUsers.verificationEmailFailed")}
      </p>

      <div className="modal-footer" style={{ padding: "16px 0 0", borderTop: "none" }}>
        <button type="button" className="btn btn-primary" onClick={onClose}>
          {t("adminUsers.createSuccessClose")}
        </button>
      </div>
    </div>
  );
}

/* ─── Page ────────────────────────────────────────────────────────────────── */
export default function AdminUsers() {
  const { t, i18n } = useTranslation();
  const locale = resolveLocale(i18n.resolvedLanguage || i18n.language);
  const { user: currentUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [users,   setUsers]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(false);

  // Filtres
  const [search,       setSearch]       = useState("");
  const [roleFilter,   setRoleFilter]   = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Tri
  const [sortKey, setSortKey] = useState(null); // "name" | "role" | "status" | "createdAt" | null
  const [sortDir, setSortDir] = useState("asc");

  // Pagination
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);

  // Modale "Nouvel utilisateur" — ouverte aussi via l'action rapide de la
  // sidebar (?new=1), consommé une seule fois puis retiré de l'URL.
  const [showCreateModal, setShowCreateModal] = useState(() => searchParams.get("new") === "1");
  const [createResult,    setCreateResult]    = useState(null);

  useEffect(() => {
    if (searchParams.get("new") === "1") {
      setSearchParams((prev) => { prev.delete("new"); return prev; }, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Modale changement de rôle
  const [roleTarget,     setRoleTarget]     = useState(null);
  const [roleValue,      setRoleValue]      = useState("");
  const [roleSubmitting, setRoleSubmitting] = useState(false);
  const [roleError,      setRoleError]      = useState("");

  // Modale suppression
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting,     setDeleting]     = useState(false);
  const [deleteError,  setDeleteError]  = useState("");

  // Action inline (activer/désactiver)
  const [statusActionId, setStatusActionId] = useState(null);
  const [rowActionError, setRowActionError] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportScope, setExportScope] = useState("all");
  const [exportFrom, setExportFrom] = useState("");
  const [exportTo, setExportTo] = useState("");
  const [emailsOnly, setEmailsOnly] = useState(false);
  const [exportError, setExportError] = useState("");
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const loadUsers = useCallback(() => {
    adminService.getUsers()
      .then(({ data }) => { setUsers(data); setError(false); })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadUsers(); }, [loadUsers]);

  /* ── Créer un utilisateur ─────────────────────────────────────────────── */
  const handleUserCreated = (result) => {
    setUsers((prev) => [result.user, ...prev]);
    setCreateResult(result);
  };
  const closeCreateModal = () => { setShowCreateModal(false); setCreateResult(null); };

  const toggleSort = (key) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
    setPage(1);
  };

  const sortValue = (u, key) => {
    if (key === "name")      return u.name || "";
    if (key === "role")      return u.role || "";
    if (key === "status")    return isAccountActive(u) ? 1 : 0;
    if (key === "createdAt") return u.createdAt || "";
    return "";
  };

  const filteredSorted = useMemo(() => {
    let rows = users;

    const q = search.trim().toLowerCase();
    if (q) {
      rows = rows.filter((u) =>
        (u.name || "").toLowerCase().includes(q) || (u.email || "").toLowerCase().includes(q)
      );
    }
    if (roleFilter !== "all") rows = rows.filter((u) => u.role === roleFilter);
    if (statusFilter !== "all") {
      rows = rows.filter((u) => (statusFilter === "active" ? isAccountActive(u) : !isAccountActive(u)));
    }

    if (sortKey) {
      rows = [...rows].sort((a, b) => {
        const va = sortValue(a, sortKey);
        const vb = sortValue(b, sortKey);
        const cmp = typeof va === "number" && typeof vb === "number"
          ? va - vb
          : String(va).localeCompare(String(vb), "fr", { sensitivity: "base" });
        return sortDir === "asc" ? cmp : -cmp;
      });
    }
    return rows;
  }, [users, search, roleFilter, statusFilter, sortKey, sortDir]);

  const totalPages  = Math.max(1, Math.ceil(filteredSorted.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageItems   = filteredSorted.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const isSelf = (u) => String(u._id) === String(currentUser?._id);

  /* ── Activer / désactiver (action directe, sans confirmation) ───────────── */
  const handleToggleStatus = async (u) => {
    setRowActionError("");
    setStatusActionId(u._id);
    try {
      const { data } = await adminService.updateUserStatus(u._id, !isAccountActive(u));
      setUsers((prev) => prev.map((x) => (x._id === u._id ? data.user : x)));
    } catch (err) {
      setRowActionError(extractErrorMessage(err, t("adminUsers.errors.statusUpdateFailed")));
    } finally {
      setStatusActionId(null);
    }
  };

  const exportUsers = (format) => {
    let rows = exportScope === "selected"
      ? users.filter((u) => selectedIds.includes(String(u._id)))
      : users;

    if (exportScope === "active") rows = rows.filter(isAccountActive);
    if (exportScope === "date") {
      if (!exportFrom || !exportTo || new Date(exportFrom) > new Date(exportTo)) {
        setExportError(t("adminUsers.exportDateError"));
        return;
      }
      const start = new Date(`${exportFrom}T00:00:00`);
      const end = new Date(`${exportTo}T23:59:59.999`);
      rows = rows.filter((u) => {
        const joinedAt = new Date(u.createdAt);
        return joinedAt >= start && joinedAt <= end;
      });
    }

    if (exportScope === "selected" && rows.length === 0) {
      setExportError(t("adminUsers.selectUsersFirst"));
      return;
    }
    const pdf = pdfExportContext(i18n);
    if (emailsOnly && format === "pdf") exportUsersPDF(rows, pdf.t, true, pdf.locale);
    else if (emailsOnly) exportUsersCSV(rows, t, true, locale);
    else if (format === "pdf") exportUsersPDF(rows, pdf.t, false, pdf.locale);
    else exportUsersCSV(rows, t, false, locale);
    setShowExportModal(false);
  };

  const selectablePageItems = pageItems.filter((u) => !isSelf(u));
  const allPageSelected = selectablePageItems.length > 0
    && selectablePageItems.every((u) => selectedIds.includes(String(u._id)));
  const togglePageSelection = (checked) => {
    const pageIds = selectablePageItems.map((u) => String(u._id));
    setSelectedIds((current) => checked
      ? [...new Set([...current, ...pageIds])]
      : current.filter((id) => !pageIds.includes(id)));
  };
  const toggleUserSelection = (userId, checked) => {
    const id = String(userId);
    setSelectedIds((current) => checked
      ? [...new Set([...current, id])]
      : current.filter((selectedId) => selectedId !== id));
  };

  const handleBulkDelete = async () => {
    const ids = selectedIds.filter((id) => !isSelf(users.find((u) => String(u._id) === id)));
    if (!ids.length) return;
    setBulkDeleting(true);
    setRowActionError("");
    const results = await Promise.allSettled(ids.map((id) => adminService.deleteUser(id)));
    const deletedIds = ids.filter((_, index) => results[index].status === "fulfilled");
    const failedCount = ids.length - deletedIds.length;
    setUsers((current) => current.filter((u) => !deletedIds.includes(String(u._id))));
    setSelectedIds((current) => current.filter((id) => !deletedIds.includes(id)));
    if (failedCount) setRowActionError(t("adminUsers.bulkDeletePartial", { deleted: deletedIds.length, failed: failedCount }));
    setShowBulkDeleteModal(false);
    setBulkDeleting(false);
  };

  /* ── Changer le rôle ──────────────────────────────────────────────────── */
  const openRoleModal  = (u) => { setRoleError(""); setRoleValue(u.role); setRoleTarget(u); };
  const closeRoleModal = () => { if (!roleSubmitting) { setRoleTarget(null); setRoleError(""); } };

  const confirmRoleChange = async () => {
    setRoleSubmitting(true);
    setRoleError("");
    try {
      const { data } = await adminService.updateUserRole(roleTarget._id, roleValue);
      setUsers((prev) => prev.map((x) => (x._id === roleTarget._id ? data.user : x)));
      setRoleTarget(null);
    } catch (err) {
      setRoleError(extractErrorMessage(err, t("adminUsers.errors.roleUpdateFailed")));
    } finally {
      setRoleSubmitting(false);
    }
  };

  /* ── Suppression (avec garde-fou backend) ────────────────────────────────── */
  const openDelete  = (u) => { setDeleteError(""); setDeleteTarget(u); };
  const closeDelete = () => { if (!deleting) { setDeleteTarget(null); setDeleteError(""); } };

  const confirmDelete = async () => {
    setDeleting(true);
    setDeleteError("");
    try {
      await adminService.deleteUser(deleteTarget._id);
      setUsers((prev) => prev.filter((x) => x._id !== deleteTarget._id));
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(extractErrorMessage(err, t("adminUsers.errors.deleteFailed")));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <DashboardLayout title={t("sidebar.admin.users")} subtitle={t("adminUsers.pageSubtitle")}>
      <div className="sd-root">

        <div className="af-card">

          {/* ── Barre d'outils ─────────────────────────────────────────── */}
          <div className="af-toolbar au-toolbar">
            <h1 className="af-toolbar-title">{t("sidebar.admin.users")}</h1>
            <div className="af-toolbar-actions">
              <input
                type="search"
                className="input au-search"
                placeholder={t("adminUsers.searchPlaceholder")}
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              />

              <select
                className="af-select"
                value={roleFilter}
                onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}
                aria-label={t("adminUsers.filterRoleAll")}
              >
                <option value="all">{t("adminUsers.filterRoleAll")}</option>
                {ASSIGNABLE_ROLES.map((r) => (
                  <option key={r} value={r}>{t(ROLE_LABEL_KEY[r])}</option>
                ))}
              </select>

              <select
                className="af-select"
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                aria-label={t("adminUsers.filterStatusAll")}
              >
                <option value="all">{t("adminUsers.filterStatusAll")}</option>
                <option value="active">{t("adminUsers.statusActive")}</option>
                <option value="inactive">{t("adminUsers.statusInactive")}</option>
              </select>

              <div className="af-select-wrap">
                <label htmlFor="au-page-size">{t("adminFormations.display")}</label>
                <select
                  id="au-page-size"
                  className="af-select"
                  value={pageSize}
                  onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                >
                  {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>

              <button type="button" className="af-toolbar-btn" onClick={() => { setRowActionError(""); setExportError(""); setShowExportModal(true); }}>
                <FiDownload size={14} /> {t("adminFormations.export")}
              </button>

              <button type="button" className="btn btn-primary" onClick={() => setShowCreateModal(true)}>
                <FiUserPlus size={15} /> {t("adminUsers.newUserButton")}
              </button>
            </div>
          </div>

          {rowActionError && (
            <div className="af-form-error" style={{ margin: "0 20px 16px" }}>
              <FiAlertTriangle size={15} />
              <span>{rowActionError}</span>
            </div>
          )}
          {selectedIds.length > 0 && (
            <div className="au-selection-bar">
              <span>{t("adminUsers.selectedCount", { count: selectedIds.length })}</span>
              <button type="button" className="btn btn-ghost" onClick={() => { setExportScope("selected"); setExportError(""); setShowExportModal(true); }}>
                <FiDownload size={14} /> {t("adminUsers.exportSelected")}
              </button>
              <button type="button" className="btn au-delete-selected" onClick={() => setShowBulkDeleteModal(true)}>
                <FiTrash2 size={14} /> {t("adminUsers.deleteSelected")}
              </button>
            </div>
          )}

          {/* ── Tableau ────────────────────────────────────────────────── */}
          {loading ? (
            <div style={{ height: 240, margin: "0 20px 20px", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Loader size="lg" />
            </div>
          ) : error ? (
            <div className="sd-empty-box">
              <p>{t("adminUsers.errors.generic")}</p>
            </div>
          ) : filteredSorted.length === 0 ? (
            <div className="sd-empty-box">
              <FiUsers size={28} style={{ opacity: .3 }} />
              <p>{t("adminUsers.emptyState")}</p>
            </div>
          ) : (
            <>
              <div className="af-table-wrap">
                <table className="af-table au-users-table">
                  <thead>
                    <tr>
                      <th>
                        <input
                          type="checkbox"
                          aria-label={t("adminUsers.selectPage")}
                          checked={allPageSelected}
                          onChange={(event) => togglePageSelection(event.target.checked)}
                        />
                      </th>
                      <th className="af-th-sortable" onClick={() => toggleSort("name")}>
                        {t("adminUsers.colUser")} <SortIcon active={sortKey === "name"} dir={sortDir} />
                      </th>
                      <th className="af-th-sortable" onClick={() => toggleSort("role")}>
                        {t("adminUsers.colRole")} <SortIcon active={sortKey === "role"} dir={sortDir} />
                      </th>
                      <th className="af-th-sortable" onClick={() => toggleSort("status")}>
                        {t("adminUsers.colStatus")} <SortIcon active={sortKey === "status"} dir={sortDir} />
                      </th>
                      <th className="af-th-sortable" onClick={() => toggleSort("createdAt")}>
                        {t("adminUsers.colJoined")} <SortIcon active={sortKey === "createdAt"} dir={sortDir} />
                      </th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageItems.map((u) => (
                      <tr key={u._id}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={t("adminUsers.selectUser", { name: u.name })}
                            checked={selectedIds.includes(String(u._id))}
                            disabled={isSelf(u)}
                            onChange={(event) => toggleUserSelection(u._id, event.target.checked)}
                          />
                        </td>
                        <td className="af-cell-title">
                          <div className="af-formation-cell">
                            {u.avatarUrl
                              ? <img src={u.avatarUrl} alt="" className="af-avatar" />
                              : (
                                <div className="af-avatar af-avatar--placeholder" style={{ background: avatarColor(u.name) }}>
                                  {u.name?.[0]?.toUpperCase() || "?"}
                                </div>
                              )}
                            <div className="au-user-cell">
                              <button
                                type="button"
                                className="au-user-link af-formation-title-text"
                                onClick={() => navigate(`/dashboard/admin/users/${u._id}`)}
                              >
                                {u.name}
                              </button>
                              <span className="au-user-email">{u.email}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className={`badge ${ROLE_BADGE[u.role] || "badge-primary"}`}>
                            {t(ROLE_LABEL_KEY[u.role] || u.role)}
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${!u.isVerified ? "badge-warning" : isAccountActive(u) ? "badge-success" : "badge-danger"}`}>
                            {!u.isVerified ? t("adminUsers.verifiedNo") : isAccountActive(u) ? t("adminUsers.statusActive") : t("adminUsers.statusInactive")}
                          </span>
                        </td>
                        <td>{formatDate(u.createdAt, locale)}</td>
                        <td>
                          <RowActionsMenu
                            isSelf={isSelf(u)}
                            isActive={isAccountActive(u)}
                            statusUpdating={statusActionId === u._id}
                            onViewDetail={() => navigate(`/dashboard/admin/users/${u._id}`)}
                            onToggleStatus={() => handleToggleStatus(u)}
                            onChangeRole={() => openRoleModal(u)}
                            onDelete={() => openDelete(u)}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* ── Pagination ─────────────────────────────────────────── */}
              <div className="af-pagination">
                <button
                  type="button"
                  className="af-page-nav"
                  disabled={currentPage === 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <FiChevronLeft size={14} /> {t("offers.previous")}
                </button>

                <div className="af-page-numbers">
                  {getPageNumbers(currentPage, totalPages).map((n, i) =>
                    n === "…"
                      ? <span key={`e${i}`} className="af-page-ellipsis">…</span>
                      : (
                        <button
                          key={n}
                          type="button"
                          className={`af-page-btn ${n === currentPage ? "af-page-btn--active" : ""}`}
                          onClick={() => setPage(n)}
                        >
                          {String(n).padStart(2, "0")}
                        </button>
                      )
                  )}
                </div>

                <button
                  type="button"
                  className="af-page-nav"
                  disabled={currentPage === totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  {t("offers.next")} <FiChevronRight size={14} />
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* ── Modale changement de rôle ────────────────────────────────────── */}
      {roleTarget && (
        <Modal
          title={t("adminUsers.changeRoleModalTitle")}
          onClose={closeRoleModal}
          maxWidth={420}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={closeRoleModal} disabled={roleSubmitting}>
                {t("common.cancel")}
              </button>
              <button type="button" className="btn btn-primary" onClick={confirmRoleChange} disabled={roleSubmitting}>
                {roleSubmitting ? t("adminFormations.inProgress") : t("common.save")}
              </button>
            </>
          }
        >
          {roleError && (
            <div className="af-form-error">
              <FiAlertTriangle size={15} />
              <span>{roleError}</span>
            </div>
          )}
          <p className="au-detail-name" style={{ marginBottom: 12 }}>{roleTarget.name}</p>
          <div className="af-form-row">
            <label className="label" htmlFor="au-role-select">{t("adminUsers.changeRoleLabel")}</label>
            <select id="au-role-select" className="input" value={roleValue} onChange={(e) => setRoleValue(e.target.value)}>
              {ASSIGNABLE_ROLES.map((r) => (
                <option key={r} value={r}>{t(ROLE_LABEL_KEY[r])}</option>
              ))}
            </select>
          </div>
        </Modal>
      )}

      {/* ── Modale suppression ──────────────────────────────────────────── */}
      {deleteTarget && (
        <DestructiveActionModal
          title={t("adminUsers.deleteUserModalTitle")}
          description={t("adminDestructive.genericPrompt")}
          itemName={deleteTarget.name}
          consequence={t("adminUsers.deleteWarning")}
          error={deleteError}
          isLoading={deleting}
          cancelLabel={t("adminDestructive.return")}
          confirmLabel={t("adminDestructive.confirmDelete")}
          loadingLabel={t("adminDestructive.processing")}
          onCancel={closeDelete}
          onConfirm={confirmDelete}
        />
      )}

      {showExportModal && (
        <Modal
          title={t("adminUsers.exportTitle")}
          onClose={() => setShowExportModal(false)}
          maxWidth={480}
          footer={(
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setShowExportModal(false)}>{t("common.cancel")}</button>
              <button type="button" className="btn btn-ghost" onClick={() => exportUsers("pdf")}>{t("adminFormations.exportPdf")}</button>
              <button type="button" className="btn btn-primary" onClick={() => exportUsers("csv")}>{emailsOnly ? t("adminUsers.exportEmails") : t("adminFormations.exportCsv")}</button>
            </>
          )}
        >
          {exportError && <p className="af-form-error" role="alert">{exportError}</p>}
          <div className="af-form-row">
            <label className="label" htmlFor="au-export-scope">{t("adminUsers.exportScope")}</label>
            <select id="au-export-scope" className="input" value={exportScope} onChange={(event) => setExportScope(event.target.value)}>
              <option value="all">{t("adminUsers.exportAll")}</option>
              <option value="date">{t("adminUsers.exportDateRange")}</option>
              <option value="active">{t("adminUsers.exportActive")}</option>
              <option value="selected">{t("adminUsers.exportSelected")}</option>
            </select>
          </div>
          {exportScope === "date" && (
            <div className="au-export-dates">
              <label className="af-form-row"><span className="label">{t("adminUsers.exportFrom")}</span><input className="input" type="date" value={exportFrom} onChange={(event) => setExportFrom(event.target.value)} /></label>
              <label className="af-form-row"><span className="label">{t("adminUsers.exportTo")}</span><input className="input" type="date" value={exportTo} onChange={(event) => setExportTo(event.target.value)} /></label>
            </div>
          )}
          <label className="au-export-emails">
            <input type="checkbox" checked={emailsOnly} onChange={(event) => setEmailsOnly(event.target.checked)} />
            <span>{t("adminUsers.exportEmailsOnly")}</span>
          </label>
        </Modal>
      )}

      {showBulkDeleteModal && (
        <Modal
          title={t("adminUsers.deleteSelected")}
          onClose={() => { if (!bulkDeleting) setShowBulkDeleteModal(false); }}
          maxWidth={440}
          footer={(
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setShowBulkDeleteModal(false)} disabled={bulkDeleting}>{t("common.cancel")}</button>
              <button type="button" className="btn au-delete-selected" onClick={handleBulkDelete} disabled={bulkDeleting}>
                {bulkDeleting ? t("adminDestructive.processing") : t("adminDestructive.confirmDelete")}
              </button>
            </>
          )}
        >
          <p>{t("adminUsers.confirmDeleteSelected", { count: selectedIds.length })}</p>
        </Modal>
      )}

      {/* ── Modale "Nouvel utilisateur" ───────────────────────────────────── */}
      {showCreateModal && (
        <Modal title={t("adminUsers.createModalTitle")} onClose={closeCreateModal} maxWidth={460}>
          {createResult ? (
            <CreateUserSuccess result={createResult} onClose={closeCreateModal} t={t} />
          ) : (
            <CreateUserForm onCancel={closeCreateModal} onCreated={handleUserCreated} t={t} />
          )}
        </Modal>
      )}
    </DashboardLayout>
  );
}
