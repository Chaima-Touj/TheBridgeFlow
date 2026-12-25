import { useSyncExternalStore } from "react";

/* Nombre de conversations WhatsApp non lues, partagé entre le menu
   (DashboardLayout → Sidebar), l'onglet « Conversations » et la boîte de
   réception : chaque réponse du serveur qui le contient le met à jour, et
   tous les affichages suivent sans attendre leur propre rafraîchissement. */

let unreadConversations = 0;
const listeners = new Set();

export function setWhatsAppUnread(value) {
  const next = Math.max(0, Math.floor(Number(value) || 0));
  if (next === unreadConversations) return;
  unreadConversations = next;
  for (const listener of listeners) listener();
}

export function getWhatsAppUnread() {
  return unreadConversations;
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export default function useWhatsAppUnread() {
  return useSyncExternalStore(subscribe, getWhatsAppUnread, () => 0);
}
