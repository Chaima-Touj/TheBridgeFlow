import { Navigate, useParams, useSearchParams } from "react-router-dom";
import { campaignPath } from "./panelUtils.js";

/** Ancienne page « détail d'une campagne » : les liens enregistrés ouvrent la section « Campagnes ». */
export default function CampaignRedirect() {
  const { newsId } = useParams();
  const [searchParams] = useSearchParams();
  return <Navigate to={campaignPath(newsId, searchParams.get("status"))} replace />;
}
