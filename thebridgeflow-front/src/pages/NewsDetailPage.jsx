import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, CalendarDays, ImageOff, UserRound } from "lucide-react";
import SiteNavbar from "../components/common/SiteNavbar.jsx";
import Loader from "../components/common/Loader.jsx";
import NewsArticleBody from "../components/common/NewsArticleBody.jsx";
import { newsService } from "../services/news.service.js";
import { useDocumentMeta, truncateForSEO, NOINDEX_FOLLOW } from "../hooks/useDocumentMeta.js";
import { brandedTitle } from "../utils/seoMeta.js";
import { resolveDriveThumbnailProxyUrl, resolveDriveUrl } from "../constants/videoUrls.js";
import { isSafeContentUrl } from "../utils/safeContentUrl.js";
import { resolveMediaUrl } from "../utils/testimonialMedia.js";
import { contentLangProps } from "../utils/contentLang.js";
import { BRAND_NAME } from "../constants/brand.js";
import "./NewsDetailPage.css";

function formatDate(value, language) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const locale = language.startsWith("ar") ? "ar-TN" : language.startsWith("en") ? "en-US" : "fr-FR";
  return new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(date);
}

// Image d'illustration : même texte que le titre h1 juste en dessous → alt vide.
function NewsArticleImage({ article }) {
  const [failed, setFailed] = useState(false);
  // Drive : proxy de l'API ; image enregistrée en base : /api/images/… ; sinon inchangée.
  const imageUrl = resolveDriveThumbnailProxyUrl(article.image) || resolveMediaUrl(resolveDriveUrl(article.image, "image"));

  return article.image && !failed
    ? <img
        className="news-detail__image"
        src={imageUrl}
        alt=""
        onError={() => setFailed(true)}
      />
    : <div className="news-detail__image-fallback" aria-hidden="true">
        <ImageOff size={42} />
      </div>;
}

export default function NewsDetailPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const [article, setArticle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadedId, setLoadedId] = useState(null);
  const [errorKey, setErrorKey] = useState("");
  const isLoading = loading || loadedId !== id;
  // Article saisi en français : langue indiquée hors interface FR.
  const articleLang = contentLangProps(i18n.language);

  // Article affiché seulement (pas le précédent pendant un chargement).
  // Actualité introuvable ou erreur : page non indexée.
  const seoArticle = !isLoading && !errorKey ? article : null;
  const articleMissing = !isLoading && errorKey === "news.notFound";
  useDocumentMeta({
    title: seoArticle
      ? `${seoArticle.metaTitle || seoArticle.title} — ${t("news.title")} | ${BRAND_NAME}`
      : articleMissing ? brandedTitle(t("news.notFoundTitle"), BRAND_NAME) : t("news.seoTitle"),
    description: seoArticle
      ? truncateForSEO(seoArticle.metaDescription || seoArticle.excerpt || seoArticle.content || seoArticle.title)
      : t("news.seoDescription"),
    robots: !isLoading && errorKey ? NOINDEX_FOLLOW : undefined,
  });

  useEffect(() => {
    let active = true;
    newsService.getOne(id)
      .then(({ data }) => {
        if (!active) return;
        setArticle(data);
        setErrorKey("");
      })
      .catch((err) => {
        if (!active) return;
        setArticle(null);
        setErrorKey(err.response?.status === 404 ? "news.notFound" : "news.loadError");
      })
      .finally(() => {
        if (!active) return;
        setLoadedId(id);
        setLoading(false);
      });
    return () => { active = false; };
  }, [id]);

  return (
    <div className="news-detail-page">
      <SiteNavbar />
      <main id="main-content" tabIndex={-1} className="news-detail-main">
        {isLoading ? (
          <div className="news-detail__state" role="status">
            <Loader size="lg" label={t("news.loading")} />
          </div>
        ) : errorKey ? (
          <section className="news-detail__state news-detail__state--message" role="alert">
            <p>{t(errorKey)}</p>
            <Link to="/blog" className="news-detail__back">
              <ArrowLeft size={17} aria-hidden="true" />{t("news.back")}
            </Link>
          </section>
        ) : article && (
          <article className="news-detail">
            <NewsArticleImage key={article._id} article={article} />
            <div className="news-detail__content">
              <Link to="/blog" className="news-detail__back">
                <ArrowLeft size={17} aria-hidden="true" />{t("news.back")}
              </Link>
              <span className="news-detail__category" {...articleLang}>{article.category}</span>
              <h1 {...articleLang}>{article.title}</h1>
              <div className="news-detail__meta">
                <span><CalendarDays size={17} aria-hidden="true" />
                  <time dateTime={article.publishedAt}>{formatDate(article.publishedAt, i18n.language)}</time>
                </span>
                <span><UserRound size={17} aria-hidden="true" />{t("landing.newsByAuthor", { author: article.author })}</span>
              </div>
              {article.excerpt && <p className="news-detail__excerpt" {...articleLang}>{article.excerpt}</p>}
              {article.content && <NewsArticleBody content={article.content} className="news-detail__body" {...articleLang} />}
              {article.conclusion && (
                <section className="news-detail__section">
                  <h2>{t("news.conclusion")}</h2>
                  <NewsArticleBody content={article.conclusion} {...articleLang} />
                </section>
              )}
              {article.ctaLabel && isSafeContentUrl(article.ctaUrl) && (
                <a className="btn btn-primary news-detail__cta" href={article.ctaUrl} {...articleLang}>
                  {article.ctaLabel}
                </a>
              )}
              {Array.isArray(article.faq) && article.faq.some(({ question, answer }) => question && answer) && (
                <section className="news-detail__faq">
                  <h2>{t("news.faq")}</h2>
                  {article.faq.filter(({ question, answer }) => question && answer).map(({ _id, question, answer }, index) => (
                    <details key={_id || `${question}-${index}`} {...articleLang}>
                      <summary>{question}</summary>
                      <NewsArticleBody content={answer} />
                    </details>
                  ))}
                </section>
              )}
            </div>
          </article>
        )}
      </main>
    </div>
  );
}
