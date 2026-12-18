/* Textes français et données publiques du site pour le rendu serveur (en-tête
   SEO de chaque page, document lu par les robots, llms.txt). Ce sont des COPIES
   EXACTES des sources du front, vérifiées par tests/seoContent.test.js quand
   le dépôt du front est présent (le backend est aussi déployé seul) :
   - FR_TEXTS : thebridgeflow-front/src/i18n/locales/fr.json (clé = chemin) ;
   - PAGE_TEXTS : textes écrits directement dans les pages (useDocumentMeta…) ;
   - FORMATION_IMAGE_SLUGS : src/constants/formationImages.js ;
   - TECH_LABELS : src/constants/techLogos.js ;
   - SITE : coordonnées du pied de page (SiteFooter.jsx, phoneDisplay.jsx) ;
   - DEFAULT_HEAD : balises par défaut d'index.html.
   Une modification côté front doit être recopiée ici (le test l'indique). */

export const BRAND_NAME = "9antra.tn";

function deepFreeze(value) {
  if (value && typeof value === "object") {
    for (const item of Object.values(value)) deepFreeze(item);
    Object.freeze(value);
  }
  return value;
}

// Valeurs de fr.json, clé = chemin « espace.clé » (comme t("espace.clé")).
export const FR_TEXTS = deepFreeze({
  // landing.*
  "landing.seoTitle": "9antra.tn | Formations, Stages et Encadrement PFE",
  "landing.seoDescription": "Formations pratiques, offres de stage et de PFE en Tunisie et accompagnement personnalisé : 9antra.tn vous aide à développer vos compétences.",
  "landing.heroBadge": "Formation · Stage · Encadrement PFE",
  "landing.heroTitle1": "Développez vos compétences",
  "landing.heroTitle2": "et réussissez votre projet professionnel avec 9antra.tn",
  "landing.heroDesc": "Découvrez des formations adaptées à vos objectifs, bénéficiez d’un accompagnement personnalisé pour votre projet de fin d’études (PFE) et accédez à des offres de stage pour préparer votre avenir professionnel.",
  "landing.ctaFormations": "Découvrir les formations",
  "landing.ctaStart": "Explorer les offres",
  "landing.techMarqueeTitle": "Les technologies que vous allez maîtriser",
  "landing.techMarqueeSub": "Un large éventail d'outils et de langages couvrant le développement, la data et le design.",
  "landing.popularTitle": "Formations populaires",
  "landing.popularSub": "Découvrez nos formations les plus demandées, développez des compétences pratiques et préparez votre évolution professionnelle.",
  "landing.viewDetails": "Voir les détails",
  "landing.viewAllFormations": "Voir toutes les formations →",
  "landing.testiFormationTitle": "Feedbacks Summer Camp",
  "landing.testiFormationSub": "Ce que nos étudiants disent de nos formations.",
  "landing.testiSummerCampTitle": "Dans l'ambiance de nos formations",
  "landing.testiSummerCampSub": "L'ambiance et l'expérience de nos summer camps, vues par nos participants.",
  "landing.testiPfeTitle": "Expériences PFE",
  "landing.testiPfeSub": "Ils ont décroché leur stage de fin d'études grâce à 9antra.tn.",
  "landing.screenshotTestiTitle": "Ce que dit notre communauté",
  "landing.screenshotTestiSub": "Des retours authentiques de nos étudiants, semaine après semaine.",
  "landing.whyTitle": "Une expérience d'apprentissage exceptionnelle",
  "landing.whySub": "Tout ce dont vous avez besoin pour réussir votre carrière dans le numérique.",
  "landing.why3Title": "Accompagnement pro",
  "landing.why3Desc": "Aide à la recherche de stage, préparation du CV et des lettres de motivation.",
  "landing.why6Title": "Certificat reconnu",
  "landing.why6Desc": "Un certificat valorisé par les employeurs à la fin de votre formation.",
  "landing.why9Title": "Suivi post-formation",
  "landing.why9Desc": "Notre réseau d'alumni et de partenaires reste actif bien après la fin du cours.",
  "landing.contactBadge": "Nous contacter",
  "landing.contactTitle": "Parlons de votre projet",
  "landing.contactSub": "Nous sommes disponibles pour répondre à toutes vos questions. N'hésitez pas à nous écrire.",
  "landing.contactPhone": "Téléphone",
  "landing.contactSend": "Envoyer le message",
  "landing.mapTitle": "Nos localisations",
  "landing.newsletterTitle": "Restez informé des nouveautés",
  "landing.newsletterSub": "Inscrivez-vous à notre newsletter et ne manquez rien !",
  "landing.newsViewMore": "Voir plus",
  "landing.aboutTitle": "Votre partenaire pour construire votre parcours professionnel",
  "landing.aboutSub": "9antra.tn accompagne les étudiants et jeunes professionnels dans leur parcours, de la recherche d’un stage ou d’un PFE au développement de leurs compétences grâce à des formations adaptées aux besoins du marché.",
  "landing.missionLabel": "Notre Mission",
  "landing.missionText": "Faciliter l’accès aux opportunités professionnelles et aux compétences recherchées en connectant étudiants, candidats, entreprises et organismes de formation.",
  "landing.visionLabel": "Notre Vision",
  "landing.visionText": "Construire un écosystème professionnel de référence en Tunisie, où les talents peuvent développer leurs compétences, trouver des opportunités et créer des connexions durables avec les entreprises.",
  "landing.aboutCard1Title": "Formateurs Experts",
  "landing.aboutCard1Desc": "Des professionnels certifiés avec des années d'expérience terrain dans les grandes entreprises.",
  "landing.aboutCard2Title": "Accompagnement Personnalisé",
  "landing.aboutCard2Desc": "Un suivi individuel adapté au rythme et aux besoins de chaque étudiant, du premier jour à l'insertion.",
  "landing.aboutCard3Title": "Certifications Reconnues",
  "landing.aboutCard3Desc": "Des diplômes et certificats valorisés par les recruteurs et les grandes entreprises du secteur.",
  "landing.aboutCard4Title": "Projets Réels",
  "landing.aboutCard4Desc": "Une pédagogie par projets concrets issus du monde professionnel pour une employabilité immédiate.",
  "landing.aboutSeoDescription": "Découvrez 9antra.tn : formations pratiques, offres de stage et accompagnement PFE pour aider les étudiants à construire leur parcours professionnel.",
  "landing.contactSeoDescription": "Une question sur une formation, un stage ou le Pack PFE ? Contactez l'équipe 9antra.tn par formulaire, e-mail ou téléphone, à Tunis ou à Sousse.",
  "landing.footerTagline": "9antra.tn accompagne les étudiants et jeunes professionnels grâce à des formations, des offres de stage et de PFE, ainsi qu’un suivi personnalisé des projets de fin d’études.",
  "landing.footerNav": "Navigation",
  "landing.footerResources": "Ressources",
  "landing.footerLegal": "Légal",
  "landing.footerHome": "Accueil",
  "landing.footerAbout": "À propos",
  "landing.footerContact": "Contact",
  "landing.footerPricing": "Tarifs",
  "landing.footerFAQ": "FAQ",
  "landing.footerNews": "Actualités",
  "landing.footerPresentations": "Présentations PFE",
  "landing.footerReports": "Rapports de stage & PFE",
  "landing.footerGuides": "Guides",
  "landing.footerHelp": "Aide",
  "landing.footerMentions": "Mentions légales",
  "landing.footerPrivacy": "Politique de confidentialité",
  "landing.footerCGU": "CGU",
  "landing.copyright": "Tous droits réservés",
  "landing.unsubscribeTitle": "Désabonnement à la newsletter",
  "landing.unsubscribeDescription": "Confirmez votre désabonnement de la newsletter 9antra.tn.",
  // nav.*
  "nav.home": "Accueil",
  "nav.offers": "Stages",
  "nav.events": "Événements",
  "nav.formations": "Formations",
  "nav.pfePack": "Pack PFE",
  "nav.ceremony": "Cérémonie",
  "nav.pricing": "Tarifs",
  "nav.testimonials": "Témoignages",
  "nav.news": "Actualités",
  "nav.contact": "Contact",
  "nav.signIn": "Se connecter",
  "nav.signUp": "S'inscrire",
  "nav.summerCamp": "Summer Camp",
  // profile.*
  "profile.email": "Email",
  // formations.*
  "formations.seoTitle": "Développez vos compétences avec nos formations | 9antra.tn",
  "formations.seoDescription": "Découvrez nos formations en Tunisie et développez des compétences pratiques adaptées au marché. Choisissez votre parcours et préparez votre avenir.",
  "formations.pageTitle": "Nos formations",
  "formations.subtitle": "Découvrez des formations conçues pour développer des compétences pratiques et répondre aux besoins du marché. Explorez nos parcours et choisissez celui qui correspond à vos objectifs professionnels.",
  "formations.tagline": "Devenez un professionnel recherché avec nos programmes intensifs et pratiques.",
  "formations.onsite": "Présentiel",
  "formations.online": "En ligne",
  "formations.viewDetails": "Voir les détails",
  "formations.viewProgram": "Voir le programme",
  "formations.week": "Sem.",
  "formations.supervision": "Encadrement",
  "formations.empty": "Aucune formation disponible pour le moment.",
  // formationDetail.*
  "formationDetail.notFound": "Formation introuvable.",
  "formationDetail.level": "Niveau",
  "formationDetail.certificate": "Certificat",
  "formationDetail.certificateYes": "Inclus",
  "formationDetail.priceOnsite": "Présentiel",
  "formationDetail.priceOnline": "En ligne",
  "formationDetail.priceRecordings": "Enregistrements",
  "formationDetail.whatYouWillLearn": "Ce que vous apprendrez",
  "formationDetail.technologiesTitle": "Technologies couvertes",
  "formationDetail.formationIncludes": "Cette formation comprend",
  "formationDetail.includeVideoSessions": "Sessions vidéo par semaine",
  "formationDetail.includeMobileDesktop": "Accès mobile et desktop",
  "formationDetail.includeCertificate": "Certificat de fin de formation",
  "formationDetail.includeCoaching": "Coaching personnalisé",
  "formationDetail.curriculum": "Programme complet",
  "formationDetail.curriculumSubtitle": "Un parcours structuré semaine par semaine pour une progression optimale.",
  "formationDetail.supervision": "Encadrement",
  "formationDetail.supervisionSubtitle": "Séances d'encadrement hebdomadaires pour consolider votre progression.",
  "formationDetail.accompaniment": "Accompagnement & Suivi",
  "formationDetail.accompanimentSubtitle": "Un accompagnement personnalisé à chaque étape de votre apprentissage.",
  "formationDetail.feat_experts": "Formateurs experts certifiés",
  "formationDetail.feat_coaching": "Coaching personnalisé",
  "formationDetail.feat_followup": "Suivi après chaque séance",
  "formationDetail.feat_qa": "Réponses aux questions en temps réel",
  "formationDetail.feat_exercises": "Exercices pratiques corrigés",
  "formationDetail.feat_eval": "Évaluations régulières",
  "formationDetail.feat_support": "Assistance continue post-formation",
  "formationDetail.faq": "Questions fréquentes",
  "formationDetail.faqSubtitle": "Tout ce que vous devez savoir avant de vous inscrire.",
  "formationDetail.week": "Sem.",
  "formationDetail.monthFallback": "Mois {{n}}",
  // offers.*
  "offers.seoTitle": "Trouvez votre offre de stage en Tunisie | 9antra.tn",
  "offers.seoDescription": "Découvrez les offres de stage en Tunisie sur 9antra.tn et trouvez une opportunité adaptée à votre profil. Consultez les annonces et postulez.",
  "offers.hero_title": "Nos offres de stage",
  "offers.hero_subtitle": "Découvrez les offres de stage disponibles en Tunisie et trouvez une opportunité correspondant à votre domaine d’études, votre profil et vos objectifs professionnels.",
  "offers.available": "{{count}} offres disponibles",
  "offers.offerNotFound": "Offre introuvable.",
  "offers.aboutJob": "À propos du poste",
  "offers.skills": "Compétences requises",
  "offers.stageInfo": "Informations du stage",
  "offers.typeLabel": "Type",
  "offers.durationLabel": "Durée",
  "offers.domainLabel": "Domaine",
  "offers.internsLabel": "Stagiaires",
  "offers.viewDetails": "Voir les détails",
  "offers.backToOffers": "Retour aux offres",
  "offers.cityPlaceholder": "Ville...",
  // events.*
  "events.title": "Événements",
  "events.seoDescription": "Découvrez les événements de la communauté 9antra.tn : ateliers, sessions en ligne et rencontres. Consultez le programme et inscrivez-vous en ligne.",
  "events.badge": "Événements 9antra.tn",
  "events.description": "Retrouvez ici les événements de la communauté 9antra.tn.",
  "events.empty": "Aucun événement dans cette période.",
  "events.notFound": "Événement introuvable.",
  "events.details": "Voir les détails",
  "events.dateLabel": "Date",
  "events.timeLabel": "Heure",
  "events.locationLabel": "Lieu",
  "events.descriptionLabel": "À propos de l'événement",
  "events.mapTitle": "Lieu et accès",
  "events.modeLabel": "Format",
  "events.cancelledMessage": "Cet événement a été annulé.",
  "events.back": "Retour aux événements",
  "events.modes": {"onsite":"Présentiel","online":"En ligne","hybrid":"Hybride"},
  "events.period": {"upcoming":"À venir","past":"Passés"},
  // hackathon.*
  "hackathon.formKicker": "Célébrons vos réussites",
  "hackathon.formTitle": "Partage ta participation au hackathon",
  "hackathon.formHelp": "Renseigne tes coordonnées et, si tu le souhaites, les informations sur l’événement et le prix remporté.",
  // eventRegistration.*
  "eventRegistration.openDoorSeoTitle": "Inscription à la journée portes ouvertes Open Door",
  "eventRegistration.openDoorSeoDescription": "Inscrivez-vous à la journée portes ouvertes 9antra.tn à Tunis ou à Sousse.",
  // news.*
  "news.title": "Nos Dernières Actualités",
  "news.seoTitle": "Actualités 9antra.tn — Nos dernières nouvelles",
  "news.seoDescription": "Suivez les actualités de 9antra.tn : annonces, nouvelles formations, événements et temps forts de la communauté étudiante, publiés par notre équipe.",
  "news.badge": "Actualités",
  "news.description": "Suivez les actualités, annonces et temps forts de 9antra.tn.",
  "news.empty": "Aucune actualité n'est disponible pour le moment.",
  "news.notFoundTitle": "Actualité introuvable",
  "news.conclusion": "Conclusion",
  "news.faq": "Questions fréquentes",
  "news.readArticle": "Lire l’actualité",
  "news.back": "Retour aux actualités",
  // pfePack.*
  "pfePack.seoTitle": "Pack PFE : accompagnement de projet de fin d'études | 9antra.tn",
  "pfePack.seoDescription": "Pack PFE 9antra.tn : un accompagnement adapté à ton sujet et à tes technologies pour structurer ton projet de fin d'études et préparer ta soutenance.",
  "pfePack.eyebrow": "Pack PFE · 9antra.tn",
  "pfePack.heroTitle": "Ton projet de fin d’études mérite un vrai accompagnement.",
  "pfePack.heroDescription": "Passe de l’idée à un projet concret avec un accompagnement adapté à ton sujet, tes objectifs et les technologies que tu souhaites utiliser.",
  "pfePack.register": "Postuler maintenant",
  "pfePack.independentNotice": "Une demande d’information, sans création de compte sur la plateforme.",
  "pfePack.aboutTitle": "Un cadre pour avancer avec confiance",
  "pfePack.aboutDescription": "Le Pack PFE s’adresse aux étudiants qui souhaitent structurer leur projet, approfondir leurs choix techniques et préparer sereinement leur soutenance.",
  "pfePack.stepOneTitle": "Clarifier ton idée",
  "pfePack.stepOneDescription": "Présente ton besoin, tes objectifs et les technologies que tu envisages pour ton projet.",
  "pfePack.stepTwoTitle": "Construire ton projet",
  "pfePack.stepTwoDescription": "Avance étape par étape avec des conseils adaptés à ton sujet et à ton parcours.",
  "pfePack.stepThreeTitle": "Préparer la suite",
  "pfePack.stepThreeDescription": "Structure ton travail et prépare une présentation claire de ta démarche et de tes résultats.",
  "pfePack.testimonialsTitle": "Feedbacks et soutenances PFE",
  "pfePack.testimonialsDescription": "Découvre les vidéos feedback PFE et les soutenances partagées par la communauté.",
  "pfePack.trainingsTitle": "Formations disponibles",
  "pfePack.trainingsDescription": "Explore les formations disponibles et identifie les compétences utiles pour ton projet.",
  "pfePack.trainingsEmpty": "Les formations seront affichées ici dès qu’elles seront disponibles.",
  "pfePack.discoverTraining": "Découvrir",
  "pfePack.ctaTitle": "Parlons de ton projet.",
  "pfePack.ctaDescription": "Partage les grandes lignes de ton sujet : l’équipe pourra découvrir ton besoin et tes objectifs.",
  "pfePack.moreTestimonials": "Tous les témoignages",
  // summerCamp.*
  "summerCamp.seoTitle": "Summer Camp : ton stage d'été accompagné | 9antra.tn",
  "summerCamp.seoDescription": "Summer Camp 9antra.tn : profite de l’été pour te former, pratiquer et développer tes compétences techniques avec un accompagnement adapté à tes objectifs.",
  "summerCamp.eyebrow": "Summer Camp · 9antra.tn",
  "summerCamp.heroTitle": "Ton stage d’été mérite un vrai accompagnement.",
  "summerCamp.heroDescription": "Profite de l’été pour passer de l’idée à un projet concret, avec un accompagnement adapté à tes objectifs et aux technologies que tu souhaites utiliser.",
  "summerCamp.aboutTitle": "Un cadre pour progresser pendant l’été",
  "summerCamp.aboutDescription": "Le Summer Camp s’adresse aux étudiants qui souhaitent profiter de l’été pour se former, mettre en pratique leurs connaissances et développer leurs compétences techniques.",
  "summerCamp.stepOneTitle": "Choisir ton parcours",
  "summerCamp.stepOneDescription": "Présente tes objectifs et les technologies que tu souhaites découvrir ou approfondir cet été.",
  "summerCamp.stepTwoTitle": "Apprendre en pratiquant",
  "summerCamp.stepTwoDescription": "Avance étape par étape avec des conseils adaptés à ton niveau et à ton parcours.",
  "summerCamp.stepThreeTitle": "Préparer la suite",
  "summerCamp.stepThreeDescription": "Valorise ton expérience et prépare la prochaine étape de ton parcours.",
  "summerCamp.trainingsDescription": "Explore les formations disponibles et identifie les compétences que tu souhaites développer pendant le Summer Camp.",
  "summerCamp.ctaTitle": "Parlons de ton Summer Camp.",
  "summerCamp.ctaDescription": "Partage tes objectifs et les technologies qui t’intéressent : l’équipe pourra découvrir ton besoin.",
  // tarifs.*
  "tarifs.badge": "Tarifs",
  "tarifs.title": "Des formules simples et transparentes",
  "tarifs.subtitle": "Maîtrisez les compétences tech et digitales les plus recherchées en 2 mois (6 h/semaine) — formation, encadrement et stage, en ligne via Google Meet ou en présentiel dans nos 3 centres en Tunisie.",
  "tarifs.popularBadge": "Le plus populaire",
  "tarifs.cta": "Choisir cette formule",
  "tarifs.currency": "DT",
  "tarifs.perMonth": "/Mois",
  "tarifs.perTwoMonths": "/2 mois",
  "tarifs.savingsPrefix": "Économisez",
  "tarifs.savingsMonthlySuffix": "par mois",
  "tarifs.savingsPackSuffix": "au total",
  "tarifs.billing.monthly": "Tarif mensuel",
  "tarifs.billing.pack": "Pack de 2 mois",
  "tarifs.price.standard": "Tarif standard",
  "tarifs.curriculum.title": "Un programme complet pour chaque parcours",
  "tarifs.curriculum.description": "Choisissez une formation pour découvrir son programme réel sur deux mois.",
  "tarifs.curriculum.month": "Mois {{number}}",
  "tarifs.curriculum.monthWithPhase": "Mois {{number}} — {{phase}}",
  "tarifs.curriculum.fullProgram": "Voir le programme complet",
  "tarifs.curriculum.empty": "Aucune formation n'est disponible pour le moment.",
  "tarifs.curriculum.noWeeks": "Le programme détaillé n'est pas encore disponible.",
  "tarifs.curriculum.contentUnavailable": "Contenu non renseigné",
  "tarifs.online": {
    "name": "En ligne",
    "desc": "Suivez votre formation en direct à distance via Google Meet, avec un encadrement hebdomadaire complet et un accompagnement vers le stage.",
    "features": [
      "Accès complet à la plateforme 9antra.tn",
      "Suivi personnalisé de la progression semaine par semaine",
      "Encadrement par un mentor dédié",
      "Support via messagerie et assistant IA SAGE",
      "Préparation aux entretiens",
      "Certificat de formation à l'issue du programme"
    ],
    "tag": "En ligne (Google Meet)",
    "discount": "-35 % PROMO",
    "factOneLabel": "Durée",
    "factOne": "2 mois (48 h)",
    "factTwoLabel": "Rythme hebdomadaire",
    "factTwo": "4 h de cours + 2 h d'encadrement",
    "feature1": "4 h/semaine de formation en direct en ligne",
    "feature2": "2 h/semaine d'encadrement en ligne",
    "feature3": "Accès complet à la plateforme 9antra.tn et suivi semaine par semaine",
    "feature4": "Mentor dédié, assistant SAGE et assistance par messagerie",
    "feature5": "Projet concret, accompagnement vers le stage et préparation aux entretiens",
    "feature6": "Certificat de formation reconnu à la fin du programme",
    "cta": "Choisir la formule en ligne"
  },
  "tarifs.onsite": {
    "name": "Présentiel",
    "desc": "Apprenez en face à face dans nos espaces de coworking partenaires, avec un mentorat en présentiel et des échanges avec votre promotion.",
    "features": [
      "Tout ce qui est inclus dans la formule En ligne",
      "Accès à nos espaces de travail (Tunis & Sousse)",
      "Sessions d'encadrement en présentiel",
      "Networking avec les autres promotions",
      "Accompagnement renforcé pour les candidatures et entretiens",
      "Certificat de formation à l'issue du programme"
    ],
    "tag": "En présentiel",
    "discount": "-18 % PROMO",
    "factOneLabel": "Durée",
    "factOne": "2 mois (48 h)",
    "factTwoLabel": "Centres",
    "factTwo": "Ariana • Tunis • Sousse",
    "feature1": "Tout ce qui est inclus dans la formule En ligne (48 h au total)",
    "feature2": "4 h/semaine de cours en présentiel + 2 h d'encadrement en ligne",
    "feature3": "Espaces de travail : Technopole El Ghazela (Ariana), Lac 1 (Tunis) et Sahloul (Sousse)",
    "feature4": "Mentorat en présentiel et revues de code en direct",
    "feature5": "Échanges avec les autres promotions et préparation renforcée à la carrière et aux entretiens",
    "feature6": "Certificat de formation et parcours vers un stage à la fin du programme",
    "cta": "Choisir la formule en présentiel"
  },
  "tarifs.recordings": {
    "name": "Enregistrements",
    "desc": "Accédez aux enregistrements Full HD de la formation complète et des sessions d'encadrement, à votre rythme.",
    "features": [
      "Accès aux enregistrements vidéo de la formation complète",
      "Accès aux enregistrements des sessions d'encadrement",
      "Visionnage à volonté, sans limite de temps",
      "Support via messagerie"
    ],
    "tag": "Enregistrements",
    "discount": "À VOTRE RYTHME",
    "replayTitle": "Accès aux replays Full HD",
    "factOneLabel": "Accès",
    "factOne": "Illimité, 24 h/24",
    "factTwoLabel": "Format",
    "factTwo": "Replays complets + messagerie",
    "feature1": "Enregistrements Full HD de chaque session de formation",
    "feature2": "Accès aux sessions d'encadrement et de revue de code enregistrées",
    "feature3": "Visionnage à la demande, sans limite de durée ni de lieu",
    "feature4": "Assistance directe par messagerie sur la plateforme",
    "cta": "Choisir les enregistrements"
  },
  // guides.*
  "guides.badge": "Guides",
  "guides.title": "Guides & tutoriels",
  "guides.subtitle": "Des explications courtes et pratiques pour tirer le meilleur parti de 9antra.tn.",
  "guides.guide1": {"title":"Créer son compte étudiant","steps":["Cliquez sur « Commencer maintenant » depuis la page d'accueil","Renseignez vos informations (nom, e-mail, mot de passe)","Confirmez votre adresse e-mail via le lien reçu","Complétez votre profil depuis votre tableau de bord"]},
  "guides.guide2": {"title":"Postuler à une offre de stage","steps":["Parcourez les offres disponibles depuis votre tableau de bord","Ouvrez le détail de l'offre qui vous intéresse","Cliquez sur « Postuler » et complétez votre candidature","Suivez la confirmation d'envoi dans vos notifications"]},
  "guides.guide3": {"title":"Suivre l'état de sa candidature","steps":["Rendez-vous dans la section « Mes candidatures »","Consultez le statut mis à jour en temps réel","Recevez une notification à chaque changement de statut"]},
  "guides.guide4": {"title":"Planifier un entretien","steps":["Une fois votre candidature acceptée, un entretien vous est proposé","Confirmez le créneau proposé depuis « Mes entretiens »","Rejoignez la visio directement depuis la plateforme le jour J"]},
  "guides.guide5": {"title":"Suivre sa progression de formation","steps":["Accédez à votre formation depuis « Mes formations »","Cochez chaque semaine complétée pour mettre à jour votre progression","Consultez votre avancement global depuis le tableau de bord"]},
  // aide.*
  "aide.badge": "Aide",
  "aide.title": "Centre d'aide",
  "aide.subtitle": "Les réponses aux questions les plus fréquentes.",
  "aide.faq1": {"q":"Comment créer un compte sur 9antra.tn ?","a":"Cliquez sur « Commencer maintenant » depuis la page d'accueil, renseignez vos informations puis confirmez votre e-mail via le lien reçu."},
  "aide.faq2": {"q":"Comment postuler à une offre de stage ?","a":"Depuis votre tableau de bord, ouvrez l'offre qui vous intéresse et cliquez sur « Postuler ». Vous pourrez suivre l'état de votre candidature dans « Mes candidatures »."},
  "aide.faq3": {"q":"Comment s'inscrire à une formation ?","a":"Parcourez le catalogue de formations, choisissez la formule En ligne ou Présentiel, puis suivez les instructions d'inscription depuis votre tableau de bord."},
  "aide.faq4": {"q":"Comment contacter l'équipe 9antra.tn ?","a":"Par e-mail à contact@9antra.tn, par WhatsApp au +216 58 840 064, ou via le formulaire de contact en bas de la page d'accueil."},
  "aide.contactTitle": "Besoin d'aide supplémentaire ?",
  "aide.contactSub": "Notre équipe vous répond rapidement.",
  "aide.whatsapp": "WhatsApp",
  // mentionsLegales.*
  "mentionsLegales.title": "Mentions légales",
  "mentionsLegales.editorTitle": "Éditeur du site",
  "mentionsLegales.editorIntro": "La plateforme 9antra.tn est éditée par 9antra.tn — The Bridge, dont le siège social est situé à Lac 1, Tunis (Level 1), avec un second espace à Sahloul, Sousse (Rockets).",
  "mentionsLegales.addressLabel": "Adresse :",
  "mentionsLegales.phoneLabel": "Téléphone :",
  "mentionsLegales.emailLabel": "E-mail :",
  "mentionsLegales.hostingTitle": "Hébergement",
  "mentionsLegales.hostingText": "Les informations relatives à l'hébergement du site peuvent être obtenues sur simple demande auprès de contact@9antra.tn, conformément à la réglementation en vigueur.",
  "mentionsLegales.ipTitle": "Propriété intellectuelle",
  "mentionsLegales.ipText": "L'ensemble des contenus présents sur 9antra.tn (textes, logos, visuels, vidéos, structure du site) est protégé par le droit de la propriété intellectuelle. Toute reproduction ou représentation, totale ou partielle, sans autorisation préalable, est interdite.",
  "mentionsLegales.contactTitle": "Contact",
  "mentionsLegales.contactText": "Pour toute question relative au site ou à son contenu, vous pouvez nous contacter à l'adresse contact@9antra.tn ou au +216 58 840 064.",
  "mentionsLegales.seoDescription": "Mentions légales de 9antra.tn : éditeur de la plateforme, coordonnées, hébergement, propriété intellectuelle et moyens de contacter notre équipe.",
  // confidentialite.*
  "confidentialite.title": "Politique de confidentialité",
  "confidentialite.intro": "Bienvenue sur 9antra.tn ! Nous accordons une grande importance à votre vie privée et nous engageons à protéger vos informations personnelles. Cette politique de confidentialité décrit comment nous collectons, utilisons et protégeons vos données lorsque vous visitez notre site web.",
  "confidentialite.collectTitle": "Informations que nous collectons",
  "confidentialite.personalTitle": "Informations personnelles",
  "confidentialite.personalText": "Lorsque vous vous inscrivez sur notre site, souscrivez à notre newsletter ou remplissez un formulaire, nous pouvons collecter des informations personnelles telles que votre nom, votre adresse e-mail, votre numéro de téléphone et d'autres détails que vous fournissez.",
  "confidentialite.nonPersonalTitle": "Informations non personnelles",
  "confidentialite.nonPersonalText": "Nous pouvons collecter des informations non personnelles sur les visiteurs lorsqu'ils interagissent avec notre site. Cela peut inclure le nom du navigateur, le type d'ordinateur et des informations techniques sur les moyens de connexion utilisés pour accéder à notre site, comme le système d'exploitation et les fournisseurs d'accès Internet.",
  "confidentialite.cookiesTitle": "Cookies et technologies de suivi",
  "confidentialite.cookiesText": "Notre site utilise des cookies et des technologies de stockage local pour plusieurs finalités : mesure d'audience via Google Analytics (statistiques de visite anonymisées), connexion via un compte Google ou Facebook (« Se connecter avec... »), ainsi que la mémorisation de vos préférences (thème, langue, session de connexion). Vous pouvez configurer votre navigateur pour refuser les cookies, mais certaines fonctionnalités du site (connexion sociale, statistiques) pourraient alors ne plus fonctionner correctement.",
  "confidentialite.useTitle": "Comment nous utilisons les informations collectées",
  "confidentialite.useIntro": "9antra.tn peut collecter et utiliser les informations personnelles des utilisateurs aux fins suivantes :",
  "confidentialite.useItems": [{"label":"Améliorer le service client :","text":"les informations que vous fournissez nous aident à répondre plus efficacement à vos demandes de support et à vos besoins."},{"label":"Personnaliser l'expérience utilisateur :","text":"nous pouvons utiliser des informations agrégées pour comprendre comment nos utilisateurs, en tant que groupe, utilisent les services et ressources fournis sur notre site."},{"label":"Améliorer notre site :","text":"nous pouvons utiliser les retours que vous fournissez pour améliorer nos produits et services."},{"label":"Traiter les paiements :","text":"nous pouvons utiliser les informations fournies par les utilisateurs au moment de passer une commande uniquement pour fournir le service lié à cette commande. Nous ne partageons ces informations avec des tiers que dans la mesure nécessaire à la fourniture du service."},{"label":"Envoyer des e-mails périodiques :","text":"nous pouvons utiliser l'adresse e-mail pour envoyer aux utilisateurs des informations et des mises à jour concernant leur commande. Elle peut également être utilisée pour répondre à leurs questions et/ou autres demandes."}],
  "confidentialite.protectTitle": "Comment nous protégeons vos informations",
  "confidentialite.protectText": "Nous adoptons des pratiques de collecte, de stockage et de traitement des données appropriées, ainsi que des mesures de sécurité pour protéger contre tout accès non autorisé, altération, divulgation ou destruction de vos informations personnelles, nom d'utilisateur, mot de passe, informations de transaction et données stockées sur notre site.",
  "confidentialite.seoDescription": "Politique de confidentialité de 9antra.tn : données personnelles collectées, cookies, utilisation de vos informations et mesures prises pour les protéger.",
  // cgu.*
  "cgu.title": "Conditions générales d'utilisation",
  "cgu.intro1": "Veuillez lire attentivement ces Conditions Générales. Votre accès et votre utilisation du Service sont conditionnés par votre acceptation et votre respect de ces Conditions. Ces Conditions s'appliquent à tous les visiteurs, utilisateurs et autres personnes qui accèdent ou utilisent le Service.",
  "cgu.intro2": "En accédant ou en utilisant le Service, vous acceptez d'être lié par ces Conditions. Si vous n'êtes pas d'accord avec une partie quelconque de ces termes, vous ne devez pas accéder au Service.",
  "cgu.accountsTitle": "Comptes",
  "cgu.accountsText1": "Lorsque vous créez un compte chez nous, vous devez fournir des informations exactes, complètes et à jour à tout moment. Le non-respect de cette obligation constitue une violation des Conditions, ce qui peut entraîner la résiliation immédiate de votre compte sur notre Service.",
  "cgu.accountsText2": "Vous êtes responsable de la sécurité du mot de passe que vous utilisez pour accéder au Service et de toute activité ou action effectuée avec votre mot de passe, que ce soit sur notre Service ou un service tiers.",
  "cgu.accountsText3": "Vous acceptez de ne pas divulguer votre mot de passe à un tiers. Vous devez nous informer immédiatement dès que vous prenez connaissance d'une violation de la sécurité ou d'une utilisation non autorisée de votre compte.",
  "cgu.linksTitle": "Liens vers d'autres sites web",
  "cgu.linksText1": "Notre Service peut contenir des liens vers des sites web ou des services tiers qui ne sont pas détenus ou contrôlés par 9antra.tn.",
  "cgu.linksText2": "9antra.tn n'a aucun contrôle sur, et n'assume aucune responsabilité quant au contenu, aux politiques de confidentialité ou aux pratiques de tout site web ou service tiers. Vous reconnaissez et acceptez également que 9antra.tn ne sera pas responsable, directement ou indirectement, de tout dommage ou perte causé ou supposé être causé par ou en relation avec l'utilisation ou la dépendance à tout contenu, bien ou service disponible sur ou via ces sites web ou services.",
  "cgu.linksText3": "Nous vous conseillons fortement de lire les conditions générales et les politiques de confidentialité de tout site web ou service tiers que vous visitez.",
  "cgu.terminationTitle": "Résiliation",
  "cgu.terminationText1": "Nous pouvons suspendre ou résilier l'accès à notre Service immédiatement, sans préavis ni responsabilité, pour quelque raison que ce soit, y compris, sans s'y limiter, si vous violez les Conditions.",
  "cgu.terminationText2": "Toutes les dispositions des Conditions qui, par leur nature, devraient survivre à la résiliation, survivront à la résiliation, y compris, sans s'y limiter, les dispositions relatives à la propriété, les exclusions de garantie, les indemnisations et les limitations de responsabilité.",
  "cgu.terminationText3": "Nous pouvons suspendre ou résilier votre compte immédiatement, sans préavis ni responsabilité, pour quelque raison que ce soit, y compris, sans s'y limiter, si vous violez les Conditions.",
  "cgu.terminationText4": "Après la résiliation, votre droit d'utiliser le Service cessera immédiatement. Si vous souhaitez résilier votre compte, vous pouvez simplement cesser d'utiliser le Service.",
  "cgu.seoDescription": "Conditions générales d'utilisation de 9antra.tn : règles d'usage de la plateforme, comptes utilisateurs, liens externes et fin de l'accès au service.",
  // legal.*
  "legal.badge": "Légal",
  "legal.updated": "Dernière mise à jour : 2026.",
  // notFound.*
  "notFound.title": "Page introuvable",
  "notFound.subtitle": "La page que vous cherchez n'existe pas ou a été déplacée.",
  "notFound.backHome": "Retour à l'accueil",
  // testimonials.*
  "testimonials.seoDescription": "Vidéos et retours d'étudiants passés par 9antra.tn : formations, Summer Camp et Pack PFE racontés par celles et ceux qui les ont suivis.",
  // ceremony.*
  "ceremony.seoTitle": "Projets étudiants : votez pour vos favoris | 9antra.tn",
  "ceremony.seoDescription": "Découvrez les projets des étudiants et votez pour vos 3 favoris lors de la cérémonie 9antra.tn. Soutenez les projets qui vous inspirent.",
  "ceremony.badge": "Cérémonie",
  "ceremony.title": "Votez pour vos projets étudiants préférés",
  "ceremony.subtitle": "Découvrez les projets présentés par les étudiants et votez pour vos 3 projets favoris. Explorez leurs réalisations et soutenez les initiatives qui vous inspirent.",
  "ceremony.leaderboardTitle": "Classement en direct",
  "ceremony.projectsTitle": "Tous les projets",
  "ceremony.projectsEmpty": "Aucun projet soumis pour le moment.",
  "ceremony.viewArchives": "Voir les projets précédents",
  "ceremony.viewDetail": "Voir détail",
  "ceremony.archivesBadge": "Archives",
  "ceremony.archivesTitle": "Archives de la Cérémonie",
  "ceremony.archivesSubtitle": "Revivez les éditions précédentes et leurs projets primés.",
  "ceremony.archivesEmpty": "Aucune édition passée pour le moment.",
  "ceremony.archiveDetailSubtitle": "Tous les projets soumis lors de cette édition, en lecture seule.",
  "ceremony.editionLabel": "Cérémonie {{edition}}",
  "ceremony.backToCeremony": "← Retour à la Cérémonie",
  "ceremony.backToArchives": "← Retour aux archives",
  "ceremony.backToList": "Retour aux projets",
  "ceremony.projectNotFound": "Projet introuvable.",
  "ceremony.archiveProjectCount_one": "{{count}} projet",
  "ceremony.archiveProjectCount_other": "{{count}} projets",
  // studentWorks.*
  "studentWorks.presentationsSeoTitle": "Présentations PFE — 9antra.tn",
  "studentWorks.presentationsTitle": "Présentations PFE de nos étudiants",
  "studentWorks.presentationsDescription": "Découvrez les présentations de soutenance réalisées par les étudiants accompagnés par 9antra.tn.",
  "studentWorks.presentationBadge": "Présentation PFE",
  "studentWorks.presentationsEmpty": "Les présentations publiées par l’équipe apparaîtront ici.",
  "studentWorks.reportsSeoTitle": "Rapports de stage et PFE — 9antra.tn",
  "studentWorks.reportsTitle": "Rapports de stage et de PFE",
  "studentWorks.reportsDescription": "Consultez les rapports de stage et de projets de fin d’études publiés par l’équipe 9antra.tn.",
  "studentWorks.reportsEmpty": "Les rapports publiés par l’équipe apparaîtront ici.",
  "studentWorks.ourWork": "Travaux étudiants",
  "studentWorks.metaUnavailable": "Informations non renseignées",
  "studentWorks.technologies": "Technologies utilisées",
  "studentWorks.readMore": "Voir le document",
  "studentWorks.internshipReport": "Rapport de stage",
  "studentWorks.pfeReport": "Rapport PFE",
  "studentWorks.noPublished": "Aucun document publié pour le moment",
  "studentWorks.downloadTitle": "Télécharger une copie du rapport",
  "studentWorks.downloadHelp": "La lecture en ligne est accessible à tous. La connexion est nécessaire pour télécharger.",
  "studentWorks.home": "Accueil",
  "studentWorks.backToList": "Retour à la liste",
  "studentWorks.notFoundTitle": "Document introuvable",
  "studentWorks.notFoundDescription": "Ce document n’existe pas ou n’est plus publié.",
  "studentWorks.breadcrumb": "Fil d’Ariane",
  // register.*
  "register.title": "Créer un compte",
  // forgotPassword.*
  "forgotPassword.title": "Mot de passe oublié",
  // resetPassword.*
  "resetPassword.title": "Nouveau mot de passe",
  // verifyEmail.*
  "verifyEmail.title": "Vérifiez votre email",
});

/* Équivalent de t(clé, variables) d'i18next pour ces textes : interpolation
   {{variable}}. Une clé absente est une erreur de programmation (exception). */
export function fr(key, vars = {}) {
  if (!Object.hasOwn(FR_TEXTS, key)) throw new Error(`Texte SEO inconnu : ${key}`);
  const value = FR_TEXTS[key];
  if (typeof value !== "string") return value;
  return value.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name) => (vars[name] === undefined ? match : String(vars[name])));
}

/* Textes écrits directement dans les pages React (hors fr.json), recopiés
   à l'identique : titres et descriptions de useDocumentMeta, tarifs. */
export const PAGE_TEXTS = deepFreeze({
  // PricingPage.jsx
  pricingTitle: `Tarifs — ${BRAND_NAME}`,
  pricingDescription: "Découvrez nos formules de formation : présentiel, en ligne ou accès aux enregistrements. Choisissez celle qui vous correspond.",
  pricingPlans: [
    { key: "online", featureCount: 6, monthly: 390, pack: 780, standardMonthly: 600, standardPack: 1200, savingMonthly: 210, savingPack: 420, highlight: false },
    { key: "onsite", featureCount: 6, monthly: 490, pack: 980, standardMonthly: 600, standardPack: 1200, savingMonthly: 110, savingPack: 220, highlight: true },
    { key: "recordings", featureCount: 4, monthly: 150, pack: 300, standardMonthly: null, standardPack: null, savingMonthly: null, savingPack: null, highlight: false },
  ],
  // legal/GuidesPage.jsx, legal/HelpPage.jsx
  guidesTitle: `Guides & tutoriels — ${BRAND_NAME}`,
  guidesDescription: `Des guides pratiques pour bien démarrer sur ${BRAND_NAME} : créer son compte, postuler à une offre, suivre une formation.`,
  helpTitle: `Aide & FAQ — ${BRAND_NAME}`,
  helpDescription: `Besoin d'aide ? Retrouvez les réponses aux questions fréquentes sur ${BRAND_NAME} ou contactez notre équipe.`,
  // CeremonyArchives.jsx
  ceremonyArchivesTitle: `Archives Cérémonie | ${BRAND_NAME}`,
  ceremonyArchivesDescription: `Consultez les éditions précédentes de la Cérémonie ${BRAND_NAME} et leurs projets primés.`,
  // EventFeedbackPreviewPage.jsx
  eventFeedbackPreviewTitle: `Aperçu feedback événement — ${BRAND_NAME}`,
  // FormationDetail.jsx / FormationsPage.jsx : intitulé affiché de la formation IA.
  aiFormationLabel: "(AI Chatbot / Système de recommandation)",
});

// CeremonyArchiveDetail.jsx (édition = paramètre de l'URL, tel quel).
export const ceremonyEditionTitle = (edition) => `Cérémonie ${edition} — Archives | ${BRAND_NAME}`;
export const ceremonyEditionDescription = (edition) => `Découvrez les projets de la Cérémonie ${edition} chez ${BRAND_NAME}.`;

// Intitulé affiché d'une formation (h1 et cartes) : la formation IA précise son contenu.
export function displayedFormationTitle(title) {
  const text = String(title ?? "");
  return /artificial intelligence/i.test(text) ? text.replace(/\([^)]*\)/, PAGE_TEXTS.aiFormationLabel) : text;
}

// Illustrations public/images/formations/<slug>.webp (800×500), comme getFormationImage.
export const FORMATION_IMAGE_SLUGS = Object.freeze([
  "mobile-flutter",
  "fullstack-spring-angular",
  "digital-marketing",
  "bi",
  "ai",
  "iot",
  "devops",
  "mern-stack",
  "cyber-security",
]);
export const FORMATION_IMAGE_SIZE = Object.freeze({ width: 800, height: 500 });

// Libellés des technologies affichées sur la page d'une formation (TECH_LOGOS[slug].label).
export const TECH_LABELS = deepFreeze({
  react: "React", nextjs: "Next.js", nodejs: "Node.js", mongodb: "MongoDB", javascript: "JavaScript",
  typescript: "TypeScript", python: "Python", docker: "Docker", html: "HTML5", vue: "Vue.js",
  angular: "Angular", php: "PHP", express: "Express", sql: "SQL", css3: "CSS3", wordpress: "WordPress",
  googleads: "Google Ads", flutter: "Flutter", springboot: "Spring Boot", dart: "Dart", arduino: "Arduino",
  espressif: "ESP32", mqtt: "MQTT", postman: "Postman", talend: "Talend", powerbi: "Power BI",
  metaads: "Meta Ads", canva: "Canva", kubernetes: "Kubernetes", jenkins: "Jenkins",
  githubactions: "GitHub Actions", ansible: "Ansible", terraform: "Terraform", argocd: "ArgoCD",
  kalilinux: "Kali Linux", owasp: "OWASP", openai: "OpenAI", tensorflow: "TensorFlow", flask: "Flask",
});

/* Coordonnées et profils publiés dans le pied de page (SiteFooter.jsx), la
   page Contact et les mentions légales. Aucune autre donnée d'organisation
   n'existe (ni forme juridique, ni identifiant, ni date de création). */
export const SITE = deepFreeze({
  name: BRAND_NAME,
  // Noms alternatifs présents dans les textes du site (mentions légales).
  alternateNames: ["9antra", "9antra.tn — The Bridge"],
  phone: "+216 58 840 064",
  phoneHref: "tel:+21658840064",
  whatsappUrl: "https://wa.me/21658840064",
  email: "contact@9antra.tn",
  socials: [
    { name: "Facebook", url: "https://www.facebook.com/9antra.tn" },
    { name: "LinkedIn", url: "https://www.linkedin.com/company/9antra-tn-the-bridge/" },
    { name: "Instagram", url: "https://www.instagram.com/9antra.tn_the_bridge/" },
    { name: "YouTube", url: "https://www.youtube.com/@9antra.tn_the_bridge" },
  ],
  // Lien « FAQ » du pied de page (publication Instagram dédiée).
  faqUrl: "https://www.instagram.com/p/DZZuwmXggHz/?img_index=1&igsh=MWs3Y3pxcnpsZ3IzOQ%3D%3D",
  // Les 3 lieux du pied de page, adresse telle qu'elle y est écrite.
  locations: [
    {
      name: "FIQR Coworking Space",
      text: "FIQR Coworking Space — 24 Rue Mendes France, Ariana 2036",
      mapUrl: "https://maps.app.goo.gl/R4JBunHzfqFemjNX9",
      address: { streetAddress: "24 Rue Mendes France", postalCode: "2036", addressLocality: "Ariana" },
    },
    {
      name: "Level 1",
      text: "Lac 1, Tunis — Level 1",
      mapUrl: "https://maps.app.goo.gl/fapcW6wn8dZgZaFX9",
      address: { addressLocality: "Lac 1, Tunis" },
    },
    {
      name: "Rockets",
      text: "Sahloul, Sousse — Rockets",
      mapUrl: "https://maps.app.goo.gl/YJY6vKBw1RJJ9XEo7",
      address: { addressLocality: "Sahloul, Sousse" },
    },
  ],
  // Siège social des mentions légales (« Adresse : Lac 1, Tunis — Level 1 »).
  headOffice: { text: "Lac 1, Tunis — Level 1", streetAddress: "Level 1", addressLocality: "Lac 1, Tunis" },
  country: "TN",
  copyright: `© 2026 ${BRAND_NAME}.`,
  logo: { path: "/pwa-512x512.png", width: 512, height: 512 },
  favicon: "/favicon.png",
  appleTouchIcon: "/pwa-192x192.png",
  ogImage: { path: "/og-default.png", width: 1200, height: 630 },
});

// Balises par défaut d'index.html (page servie sans en-tête propre).
export const DEFAULT_HEAD = deepFreeze({
  title: "9antra.tn | Formations, Stages et Encadrement PFE",
  description: "9antra.tn : formations pratiques, offres de stage et de PFE, et accompagnement personnalisé pour réussir votre projet de fin d’études.",
  imageAlt: "Logo The Bridge et 9antra.tn : formations, stages et encadrement PFE",
});
