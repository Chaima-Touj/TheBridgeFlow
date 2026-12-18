export function isOpenDoorEvent(event) {
  const searchableText = `${event?.title || ""} ${event?.category || ""}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

  return searchableText.includes("opendoor") || searchableText.includes("portesouvertes");
}

export function getEventRegistrationPath(event) {
  return isOpenDoorEvent(event) ? "/opendoor" : `/formulaire-event/${event._id}`;
}
