import { useEffect, lazy, Suspense } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { initGA, trackPageView, trackPageVisit } from "./utils/analytics.js";
import { getConsent, onConsentChange } from "./utils/consent.js";
import { useAuth } from "./context/AuthContext.jsx";
import SiteFooter from "./components/common/SiteFooter.jsx";
import ScrollToTop from "./components/common/ScrollToTop.jsx";
import CookieBanner from "./components/common/CookieBanner.jsx";
import WhatsAppOptInPrompt from "./components/common/WhatsAppOptInPrompt.jsx";
import Loader from "./components/common/Loader.jsx";
import ErrorBoundary from "./components/common/ErrorBoundary.jsx";
import { shouldShowWhatsAppOptInPrompt } from "./utils/whatsappConsentPrompt.js";

// Chaque page est un chunk séparé, téléchargé à la première visite de sa
// route : un visiteur de l'accueil ne charge ni le tableau de bord ni
// l'administration. Si un chunk manque après un déploiement, main.jsx
// recharge la page et l'import se résout sans module : on reste alors sur le
// loader jusqu'au rechargement au lieu d'afficher une erreur.
const lazyPage = (load) => lazy(() => load().then((mod) => mod ?? new Promise(() => {})));

const LandingPage = lazyPage(() => import("./pages/LandingPage.jsx"));
const Login    = lazyPage(() => import("./pages/auth/Login.jsx"));
const Register = lazyPage(() => import("./pages/auth/Register.jsx"));
const StudentDashboard = lazyPage(() => import("./pages/dashboard/StudentDashboard.jsx"));
const OffersList  = lazyPage(() => import("./pages/offers/OffersList.jsx"));
const OfferDetail = lazyPage(() => import("./pages/offers/OfferDetail.jsx"));
const ApplyOffer  = lazyPage(() => import("./pages/offers/ApplyOffer.jsx"));
const MyApplications = lazyPage(() => import("./pages/applications/MyApplications.jsx"));
const Interviews = lazyPage(() => import("./pages/interviews/Interviews.jsx"));
const Profile = lazyPage(() => import("./pages/dashboard/Profile.jsx"));
const VerifyEmail = lazyPage(() => import("./pages/auth/VerifyEmail.jsx"));
const ForgotPassword = lazyPage(() => import("./pages/auth/ForgotPassword.jsx"));
const ResetPassword = lazyPage(() => import("./pages/auth/ResetPassword.jsx"));
const AIAssistant        = lazyPage(() => import("./pages/ai/AIAssistant.jsx"));
const Settings           = lazyPage(() => import("./pages/settings/Settings.jsx"));
const NotificationsPage  = lazyPage(() => import("./pages/notifications/NotificationsPage.jsx"));
const MessagingPage      = lazyPage(() => import("./pages/messages/MessagingPage.jsx"));
const FormationsPage           = lazyPage(() => import("./pages/FormationsPage"));
const StudentWorksListPage    = lazyPage(() => import("./pages/StudentWorksPage.jsx").then((module) => ({ default: module.StudentWorksListPage })));
const StudentWorkDetailPage   = lazyPage(() => import("./pages/StudentWorksPage.jsx").then((module) => ({ default: module.StudentWorkDetailPage })));
const FormationDetail          = lazyPage(() => import("./pages/FormationDetail"));
const OffersPage               = lazyPage(() => import("./pages/OffersPage"));
const PublicOfferDetail        = lazyPage(() => import("./pages/PublicOfferDetail"));
const BlogPage                 = lazyPage(() => import("./pages/BlogPage.jsx"));
const NewsDetailPage           = lazyPage(() => import("./pages/NewsDetailPage.jsx"));
const PricingPage              = lazyPage(() => import("./pages/PricingPage.jsx"));
const PublicInfoPage           = lazyPage(() => import("./pages/PublicInfoPages.jsx"));
const PrivacyPolicy            = lazyPage(() => import("./pages/legal/PrivacyPolicy.jsx"));
const TermsOfUse               = lazyPage(() => import("./pages/legal/TermsOfUse.jsx"));
const LegalNotice              = lazyPage(() => import("./pages/legal/LegalNotice.jsx"));
const GuidesPage                = lazyPage(() => import("./pages/legal/GuidesPage.jsx"));
const HelpPage                 = lazyPage(() => import("./pages/legal/HelpPage.jsx"));
const NotFound                 = lazyPage(() => import("./pages/NotFound.jsx"));
const CeremonyPage             = lazyPage(() => import("./pages/CeremonyPage.jsx"));
const CeremonyProjectDetail    = lazyPage(() => import("./pages/CeremonyProjectDetail.jsx"));
const CeremonyArchives         = lazyPage(() => import("./pages/CeremonyArchives.jsx"));
const CeremonyArchiveDetail    = lazyPage(() => import("./pages/CeremonyArchiveDetail.jsx"));
const EventsPage               = lazyPage(() => import("./pages/EventsPage.jsx"));
const EventDetailPage          = lazyPage(() => import("./pages/EventDetailPage.jsx"));
const EventRegistrationPage    = lazyPage(() => import("./pages/EventRegistrationPage.jsx"));
const EventFeedbackPreviewPage = lazyPage(() => import("./pages/EventFeedbackPreviewPage.jsx"));
const EventSessionAccessPage   = lazyPage(() => import("./pages/EventSessionAccessPage.jsx"));
const NewsletterUnsubscribePage = lazyPage(() => import("./pages/NewsletterUnsubscribePage.jsx"));
const AdminNewsletter = lazyPage(() => import("./pages/dashboard/AdminNewsletter.jsx"));
const AdminWhatsApp = lazyPage(() => import("./pages/dashboard/AdminWhatsApp.jsx"));
const WhatsAppCampaignRedirect = lazyPage(() => import("./pages/dashboard/whatsappPanels/CampaignRedirect.jsx"));
const PfePackPage = lazyPage(() => import("./pages/PfePackPage.jsx"));
const AdminPfePack = lazyPage(() => import("./pages/dashboard/AdminPfePack.jsx"));
const AdminHackathon = lazyPage(() => import("./pages/dashboard/AdminHackathon.jsx"));
const AdminPfeStaff = lazyPage(() => import("./pages/dashboard/AdminPfeStaff.jsx"));
const HackathonRegister = lazyPage(() => import("./pages/HackathonRegister.jsx"));
const AdminEvents              = lazyPage(() => import("./pages/dashboard/AdminEvents.jsx"));
const MyEvents                 = lazyPage(() => import("./pages/dashboard/MyEvents.jsx"));
const MyCeremonyProjects       = lazyPage(() => import("./pages/dashboard/MyCeremonyProjects.jsx"));
const DashboardFormations      = lazyPage(() => import("./pages/dashboard/DashboardFormations.jsx"));
const DashboardFormationDetail = lazyPage(() => import("./pages/dashboard/DashboardFormationDetail.jsx"));
const MesDemandes              = lazyPage(() => import("./pages/dashboard/MesDemandes.jsx"));
const AdminDashboard           = lazyPage(() => import("./pages/dashboard/AdminDashboard.jsx"));
const AdminFormations          = lazyPage(() => import("./pages/dashboard/AdminFormations.jsx"));
const AdminOffers              = lazyPage(() => import("./pages/dashboard/AdminOffers.jsx"));
const AdminNews                = lazyPage(() => import("./pages/dashboard/AdminNews.jsx"));
const AdminCeremony            = lazyPage(() => import("./pages/dashboard/AdminCeremony.jsx"));
const AdminFeedbacks           = lazyPage(() => import("./pages/dashboard/AdminFeedbacks.jsx"));
const AdminStudentWorks        = lazyPage(() => import("./pages/dashboard/AdminStudentWorks.jsx"));
const AdminUsers               = lazyPage(() => import("./pages/dashboard/AdminUsers.jsx"));
const AdminUserDetail          = lazyPage(() => import("./pages/dashboard/AdminUserDetail.jsx"));
const AdminApplications        = lazyPage(() => import("./pages/dashboard/AdminApplications.jsx"));
const AdminCandidateDossier    = lazyPage(() => import("./pages/dashboard/AdminCandidateDossier.jsx"));
const AdminEnrollmentRequests  = lazyPage(() => import("./pages/dashboard/AdminEnrollmentRequests.jsx"));
const AdminEnrollments         = lazyPage(() => import("./pages/dashboard/AdminEnrollments.jsx"));
const AdminStatistics          = lazyPage(() => import("./pages/dashboard/AdminStatistics.jsx"));
const AdminProfile             = lazyPage(() => import("./pages/dashboard/AdminProfile.jsx"));
const AdminSettings            = lazyPage(() => import("./pages/dashboard/AdminSettings.jsx"));
const AdminParticipationRequests = lazyPage(() => import("./pages/dashboard/AdminParticipationRequests.jsx"));

// Affiché pendant le téléchargement du chunk d'une page (accès direct ou
// rechargement ; une navigation interne garde l'ancienne page à l'écran).
const pageFallback = (
  <div style={{display:"flex",justifyContent:"center",alignItems:"center",minHeight:"100vh"}}>
    <Loader size="lg" />
  </div>
);

// Lien d'évitement : focus sur le contenu principal de la page. Repli sur le
// premier <main> si une page n'a pas encore d'id="main-content".
function skipToContent(event) {
  const target = document.getElementById("main-content") || document.querySelector("main");
  if (!target) return;
  event.preventDefault();
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.focus();
}

function ProtectedRoute({ children, role }) {
  const location = useLocation();
  const { user, loading } = useAuth();
  if (loading) return <div style={{display:"flex",justifyContent:"center",alignItems:"center",height:"100vh"}}><Loader size="lg" /></div>;
  if (!user) return <Navigate to="/login" state={{ from: `${location.pathname}${location.search}` }} replace />;
  if (user.role === "pfe-staff" && location.pathname !== "/dashboard/admin/pack-pfe") {
    return <Navigate to="/dashboard/admin/pack-pfe" replace />;
  }
  if (role && !(Array.isArray(role) ? role.includes(user.role) : user.role === role)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const location = useLocation();
  const { t } = useTranslation();
  const { user } = useAuth();

  // GA4 seulement avec le consentement : au démarrage si « Accepter » a déjà
  // été choisi, sinon dès le clic (avec la page vue en cours). Déclaré avant
  // l'effet de suivi des pages : l'initialisation passe en premier.
  useEffect(() => {
    if (getConsent() === "accepted") initGA();
    return onConsentChange((value) => {
      if (value !== "accepted") return;
      initGA();
      const { pathname } = window.location;
      if (!pathname.startsWith("/preview/")) trackPageView(pathname);
    });
  }, []);

  // Tracking de page à chaque changement de route (GA4 ignoré sans consentement)
  useEffect(() => {
    if (location.pathname.startsWith("/preview/")) return;
    trackPageView(location.pathname);
    trackPageVisit(location.pathname);
  }, [location.pathname]);

  return (
    <>
    <a href="#main-content" className="skip-link" onClick={skipToContent}>{t("common.skipToContent")}</a>
    <ScrollToTop />
    <CookieBanner />
    {shouldShowWhatsAppOptInPrompt(user) && (
      <WhatsAppOptInPrompt key={user._id || user.id || user.email} user={user} />
    )}
    <ErrorBoundary resetKey={location.pathname}>
    <Suspense fallback={pageFallback}>
    <Routes>
      <Route path="/"         element={<LandingPage />} />
      <Route path="/login"    element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password/:token" element={<ResetPassword />} />

      <Route path="/dashboard/student" element={
        <ProtectedRoute><StudentDashboard/></ProtectedRoute>
      }/>
      <Route path="/dashboard/student/offers" element={
        <ProtectedRoute><OffersList/></ProtectedRoute>
      }/>
      <Route path="/dashboard/student/offers/:id" element={
        <ProtectedRoute><OfferDetail/></ProtectedRoute>
      }/>
      <Route path="/dashboard/student/offers/:id/apply" element={
        <ProtectedRoute><ApplyOffer/></ProtectedRoute>
      }/>
      <Route path="/dashboard/student/applications" element={
        <ProtectedRoute><MyApplications/></ProtectedRoute>
      }/>
      <Route path="/dashboard/student/interviews" element={
        <ProtectedRoute><Interviews/></ProtectedRoute>
      }/>
      <Route path="/dashboard/student/profile" element={
        <ProtectedRoute><Profile/></ProtectedRoute>
      }/>
      <Route path="/verify-email" element={<VerifyEmail/>}/>
<Route path="/verify-email/:email" element={<VerifyEmail/>}/>
      <Route path="/dashboard/student/ai-assistant" element={
        <ProtectedRoute><AIAssistant/></ProtectedRoute>
      }/>
      <Route path="/dashboard/student/notifications" element={
        <ProtectedRoute><NotificationsPage/></ProtectedRoute>
      }/>
      <Route path="/dashboard/student/messages" element={
        <ProtectedRoute><MessagingPage/></ProtectedRoute>
      }/>
      <Route path="/dashboard/student/settings" element={
        <ProtectedRoute><Settings/></ProtectedRoute>
      }/>
      <Route path="/dashboard/student/formations" element={
        <ProtectedRoute><DashboardFormations/></ProtectedRoute>
      }/>
      <Route path="/dashboard/student/formations/:slug" element={
        <ProtectedRoute role="étudiant"><DashboardFormationDetail/></ProtectedRoute>
      }/>
      <Route path="/dashboard/student/demandes" element={
        <ProtectedRoute><MesDemandes/></ProtectedRoute>
      }/>
      <Route path="/dashboard/student/ceremonie" element={
        <ProtectedRoute><MyCeremonyProjects/></ProtectedRoute>
      }/>
      <Route path="/dashboard/student/events" element={
        <ProtectedRoute><MyEvents/></ProtectedRoute>
      }/>

      <Route path="/dashboard/admin" element={
        <ProtectedRoute role="admin"><AdminDashboard/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/users" element={
        <ProtectedRoute role="admin"><AdminUsers/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/users/:userId" element={
        <ProtectedRoute role="admin"><AdminUserDetail/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/formations" element={
        <ProtectedRoute role="admin"><AdminFormations/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/offers" element={
        <ProtectedRoute role="admin"><AdminOffers/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/news" element={
        <ProtectedRoute role="admin"><AdminNews/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/newsletter" element={
        <ProtectedRoute role="admin"><AdminNewsletter/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/whatsapp" element={
        <ProtectedRoute role="admin"><AdminWhatsApp/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/whatsapp/campaigns/:newsId" element={
        <ProtectedRoute role="admin"><WhatsAppCampaignRedirect/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/events" element={
        <ProtectedRoute role="admin"><AdminEvents/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/ceremonie" element={
        <ProtectedRoute role="admin"><AdminCeremony/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/feedbacks" element={
        <ProtectedRoute role="admin"><AdminFeedbacks/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/travaux" element={
        <ProtectedRoute role="admin"><AdminStudentWorks/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/messages" element={
        <ProtectedRoute role="admin"><MessagingPage/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/opendoor-inscriptions" element={
        <ProtectedRoute role="admin"><AdminParticipationRequests key="opendoor" initialEventFilter="opendoor" /></ProtectedRoute>
      }/>
      {/* Messages du site : formulaire de contact + demandes de participation. */}
      <Route path="/dashboard/admin/contact-messages" element={
        <ProtectedRoute role="admin"><AdminParticipationRequests/></ProtectedRoute>
      }/>
      {/* Ancienne adresse (liens des notifications déjà envoyées). */}
      <Route path="/dashboard/admin/demandes-participation" element={<Navigate to="/dashboard/admin/contact-messages" replace />} />
      <Route path="/dashboard/admin/pack-pfe" element={
        <ProtectedRoute role={["admin", "pfe-staff"]}><AdminPfePack/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/hackathon" element={
        <ProtectedRoute role="admin"><AdminHackathon/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/pfe-staff" element={
        <ProtectedRoute role="admin"><AdminPfeStaff/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/notifications" element={
        <ProtectedRoute role="admin"><NotificationsPage/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/candidatures" element={
        <ProtectedRoute role="admin"><AdminApplications/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/candidatures/etudiants/:studentId" element={
        <ProtectedRoute role="admin"><AdminCandidateDossier/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/demandes" element={
        <ProtectedRoute role="admin"><AdminEnrollmentRequests/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/inscriptions" element={
        <ProtectedRoute role="admin"><AdminEnrollments/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/stats" element={
        <ProtectedRoute role="admin"><AdminStatistics/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/settings" element={
        <ProtectedRoute role="admin"><AdminSettings/></ProtectedRoute>
      }/>
      <Route path="/dashboard/admin/profile" element={
        <ProtectedRoute role="admin"><AdminProfile/></ProtectedRoute>
      }/>

      <Route path="/formations"        element={<FormationsPage />} />
      <Route path="/presentations-pfe" element={<StudentWorksListPage key="presentation" kind="presentation" />} />
      <Route path="/presentations-pfe/:id" element={<StudentWorkDetailPage kind="presentation" />} />
      <Route path="/rapports-stage-pfe" element={<StudentWorksListPage key="report" kind="report" />} />
      <Route path="/rapports-stage-pfe/:id" element={<StudentWorkDetailPage kind="report" />} />
      <Route path="/pack-pfe"          element={<PfePackPage key="pfe-pack" program="pfe-pack" />} />
      <Route path="/summer-camp"       element={<PfePackPage key="summer-camp" program="summer-camp" />} />
      <Route path="/formations/:slug"  element={<FormationDetail />} />
      <Route path="/offres"            element={<OffersPage />} />
      <Route path="/offers"            element={<OffersPage />} />
      <Route path="/offers/:id"        element={<PublicOfferDetail />} />
      <Route path="/events"            element={<EventsPage />} />
      <Route path="/opendoor" element={<EventRegistrationPage alias="opendoor" />} />
      <Route path="/formulaire-event" element={<EventRegistrationPage />} />
      <Route path="/formulaire-event/:id" element={<EventRegistrationPage />} />
      <Route path="/hackathon" element={<HackathonRegister />} />
      <Route path="/hackathon/register" element={<HackathonRegister />} />
      <Route path="/preview/event-feedback" element={<EventFeedbackPreviewPage />} />
      <Route path="/events/:id/session" element={<ProtectedRoute><EventSessionAccessPage /></ProtectedRoute>} />
      <Route path="/events/:id"        element={<EventDetailPage />} />

      <Route path="/ceremonie"                    element={<CeremonyPage />} />
      <Route path="/ceremonie/archives"           element={<CeremonyArchives />} />
      <Route path="/ceremonie/archives/:edition"  element={<CeremonyArchiveDetail />} />
      <Route path="/ceremonie/:id"     element={<CeremonyProjectDetail />} />

      <Route path="/blog"                 element={<BlogPage />} />
      <Route path="/blog/:id"             element={<NewsDetailPage />} />
      <Route path="/newsletter/unsubscribe/:token" element={<NewsletterUnsubscribePage />} />
      <Route path="/tarifs"               element={<PricingPage />} />
      <Route path="/about"                element={<PublicInfoPage type="about" />} />
      <Route path="/testimonials"         element={<PublicInfoPage type="testimonials" />} />
      <Route path="/contact"              element={<PublicInfoPage type="contact" />} />
      <Route path="/guides"               element={<GuidesPage />} />
      <Route path="/aide"                 element={<HelpPage />} />
      <Route path="/mentions-legales"     element={<LegalNotice />} />
      <Route path="/confidentialite"      element={<PrivacyPolicy />} />
      {/* Une seule adresse pour les CGU : /conditions (anciens liens,
          inscription) redirige vers /cgu au lieu de dupliquer la page */}
      <Route path="/cgu"                  element={<TermsOfUse />} />
      <Route path="/conditions"           element={<Navigate to="/cgu" replace />} />

      {/* FAQ retirée des routes internes : le lien footer pointe désormais
          directement vers le post Instagram dédié (voir LandingPage.jsx) */}
      <Route path="/faq" element={<Navigate to="/" replace />} />

      {/* Route non définie */}
      <Route path="*" element={<NotFound />} />

    </Routes>
    {location.pathname !== "/" && !location.pathname.startsWith("/dashboard/") && !location.pathname.startsWith("/preview/") && (
      <SiteFooter />
    )}
    </Suspense>
    </ErrorBoundary>
    </>
  );
}
