import { useEffect, useState } from "react";
import { startVisiblePolling } from "../utils/visiblePolling.js";

/** Heure actuelle (ms), rafraîchie régulièrement tant que la page est visible. */
export default function useNow(delayMs = 15_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => startVisiblePolling(() => setNow(Date.now()), delayMs), [delayMs]);
  return now;
}
