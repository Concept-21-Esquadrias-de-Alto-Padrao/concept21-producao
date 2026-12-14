const localDateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;
const editorDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function plannedDepartureForStorage(value?: string | null) {
  // PostgreSQL interprets a datetime-local value in the named zone, including its historical offsets.
  return value && localDateTime.test(value) ? value.replace("T", " ") + " America/Sao_Paulo" : value;
}

export function plannedDepartureForInput(value?: string | null) {
  if (!value) return "";
  if (localDateTime.test(value)) return value.slice(0, 16);
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? editorDate.format(date).replace(" ", "T") : "";
}
