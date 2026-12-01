import { useEffect } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { initGA, trackPageView, trackPageVisit } from "./utils/analytics.js";
import { useAuth } from "./context/AuthContext.jsx";
import SiteFooter from "./components/common/SiteFooter.jsx";
import ScrollToTop from "./components/common/ScrollToTop.jsx";
import CookieBanner from "./components/common/CookieBanner.jsx";
import Loader from "./components/common/Loader.jsx";
import LandingPage from "./pages/LandingPage.jsx";
import Login    from "./pages/auth/Login.jsx";
import Register from "./pages/auth/Register.jsx";
import StudentDashboard from "./pages/dashboard/StudentDashboard.jsx";
import OffersList  from "./pages/offers/OffersList.jsx";
import OfferDetail from "./pages/offers/OfferDetail.jsx";
import ApplyOffer  from "./pages/offers/ApplyOffer.jsx";
import MyApplications from "./pages/applications/MyApplications.jsx";
import Interviews from "./pages/interviews/Interviews.jsx";
import Profile from "./pages/dashboard/Profile.jsx";
import VerifyEmail from "./pages/auth/VerifyEmail.jsx";
import ForgotPassword from "./pages/auth/ForgotPassword.jsx";
import ResetPassword from "./pages/auth/ResetPassword.jsx";
import AIAssistant        from "./pages/ai/AIAssistant.jsx";
import Settings           from "./pages/settings/Settings.jsx";
import NotificationsPage  from "./pages/notifications/NotificationsPage.jsx";
import MessagingPage      from "./pages/messages/MessagingPage.jsx";
import FormationsPage           from "./pages/FormationsPage";
import { StudentWorksListPage, StudentWorkDetailPage } from "./pages/StudentWorksPage.jsx";
import FormationDetail          from "./pages/FormationDetail";
import OffersPage               from "./pages/OffersPage";
import PublicOfferDetail        from "./pages/PublicOfferDetail";
import BlogPage                 from "./pages/BlogPage.jsx";
import NewsDetailPage           from "./pages/NewsDetailPage.jsx";
import PricingPage              from "./pages/PricingPage.jsx";
import PublicInfoPage           from "./pages/PublicInfoPages.jsx";
import PrivacyPolicy            from "./pages/legal/PrivacyPolicy.jsx";
import TermsOfUse               from "./pages/legal/TermsOfUse.jsx";
import LegalNotice              from "./pages/legal/LegalNotice.jsx";
import GuidesPage                from "./pages/legal/GuidesPage.jsx";
import HelpPage                 from "./pages/legal/HelpPage.jsx";
import NotFound                 from "./pages/NotFound.jsx";
import CeremonyPage             from "./pages/CeremonyPage.jsx";
import CeremonyProjectDetail    from "./pages/CeremonyProjectDetail.jsx";
import CeremonyArchives         from "./pages/CeremonyArchives.jsx";
import CeremonyArchiveDetail    from "./pages/CeremonyArchiveDetail.jsx";
import EventsPage               from "./pages/EventsPage.jsx";
import EventDetailPage          from "./pages/EventDetailPage.jsx";
import EventFeedbackPreviewPage from "./pages/EventFeedbackPreviewPage.jsx";
import EventSessionAccessPage   from "./pages/EventSessionAccessPage.jsx";
import NewsletterUnsubscribePage from "./pages/NewsletterUnsubscribePage.jsx";
import AdminNewsletter from "./pages/dashboard/AdminNewsletter.jsx";
import PfePackPage from "./pages/PfePackPage.jsx";
import AdminPfePack from "./pages/dashboard/AdminPfePack.jsx";
import AdminEvents              from "./pages/dashboard/AdminEvents.jsx";
import MyEvents                 from "./pages/dashboard/MyEvents.jsx";
import MyCeremonyProjects       from "./pages/dashboard/MyCeremonyProjects.jsx";
import DashboardFormations      from "./pages/dashboard/DashboardFormations.jsx";
import DashboardFormationDetail from "./pages/dashboard/DashboardFormationDetail.jsx";
import MesDemandes              from "./pages/dashboard/MesDemandes.jsx";
import AdminDashboard           from "./pages/dashboard/AdminDashboard.jsx";
import AdminFormations          from "./pages/dashboard/AdminFormations.jsx";
import AdminOffers              from "./pages/dashboard/AdminOffers.jsx";
import AdminNews                from "./pages/dashboard/AdminNews.jsx";
import AdminCeremony            from "./pages/dashboard/AdminCeremony.jsx";
import AdminFeedbacks           from "./pages/dashboard/AdminFeedbacks.jsx";
import AdminStudentWorks from "./pages/dashboard/AdminStudentWorks.jsx";
import AdminUsers               from "./pages/dashboard/AdminUsers.jsx";
import AdminUserDetail          from "./pages/dashboard/AdminUserDetail.jsx";
import AdminApplications        from "./pages/dashboard/AdminApplications.jsx";
import AdminCandidateDossier    from "./pages/dashboard/AdminCandidateDossier.jsx";
import AdminEnrollmentRequests  from "./pages/dashboard/AdminEnrollmentRequests.jsx";
import AdminEnrollments         from "./pages/dashboard/AdminEnrollments.jsx";
import AdminStatistics          from "./pages/dashboard/AdminStatistics.jsx";
import AdminProfile             from "./pages/dashboard/AdminProfile.jsx";
import AdminSettings            from "./pages/dashboard/AdminSettings.jsx";
import AdminParticipationRequests from "./pages/dashboard/AdminParticipationRequests.jsx";



function ProtectedRoute({ children, role }) {
  const location = useLocation();
  const { user, loading } = useAuth();
  if (loading) return <div style={{display:"flex",justifyContent:"center",alignItems:"center",height:"100vh"}}><Loader size="lg" /></div>;
  if (!user) return <Navigate to="/login" state={{ from: `${location.pathname}${location.search}` }} replace />;
  if (role && user.role !== role) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const location = useLocation();

  // Initialisation GA4 — une seule fois au montage
  useEffect(() => {
    initGA();
  }, []);

  // Tracking de page à chaque changement de route
  useEffect(() => {
    if (location.pathname.startsWith("/preview/")) return;
    trackPageView(location.pathname);
    trackPageVisit(location.pathname);
  }, [location.pathname]);

  return (
    <>
    <ScrollToTop />
    <CookieBanner />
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
      {/* Messages du site : formulaire de contact + demandes de participation. */}
      <Route path="/dashboard/admin/contact-messages" element={
        <ProtectedRoute role="admin"><AdminParticipationRequests/></ProtectedRoute>
      }/>
      {/* Ancienne adresse (liens des notifications déjà envoyées). */}
      <Route path="/dashboard/admin/demandes-participation" element={<Navigate to="/dashboard/admin/contact-messages" replace />} />
      <Route path="/dashboard/admin/pack-pfe" element={
        <ProtectedRoute role="admin"><AdminPfePack/></ProtectedRoute>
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
      <Route path="/presentations-pfe" element={<StudentWorksListPage kind="presentation" />} />
      <Route path="/presentations-pfe/:id" element={<StudentWorkDetailPage kind="presentation" />} />
      <Route path="/rapports-stage-pfe" element={<StudentWorksListPage kind="report" />} />
      <Route path="/rapports-stage-pfe/:id" element={<StudentWorkDetailPage kind="report" />} />
      <Route path="/pack-pfe"          element={<PfePackPage key="pfe-pack" program="pfe-pack" />} />
      <Route path="/summer-camp"       element={<PfePackPage key="summer-camp" program="summer-camp" />} />
      <Route path="/formations/:slug"  element={<FormationDetail />} />
      <Route path="/offers"            element={<OffersPage />} />
      <Route path="/offers/:id"        element={<PublicOfferDetail />} />
      <Route path="/events"            element={<EventsPage />} />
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
    </>
  );
}
