export const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/** A date that exists, down to the day, the month or only the year. */
export function isPartialDate(value: string): boolean {
  if (!/^\d{4}(-\d{2}(-\d{2})?)?$/.test(value)) return false;
  const [year, month = '01', day = '01'] = value.split('-');
  const date = new Date(`${year}-${month}-${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.getUTCDate() === Number(day);
}

/** "1921-03-14" → "14 de marzo de 1921"; also accepts "1921-03" and "1921". */
export function formatDate(value: string): string {
  const [year, month, day] = value.split('-');
  if (!month) return year;
  const monthName = MONTHS[Number(month) - 1];
  return day ? `${Number(day)} de ${monthName} de ${year}` : `${monthName} de ${year}`;
}

/** "1921-03-14" → "14/03/1921", the way it is typed in the form. */
export const toInputDate = (value: string) => value.split('-').reverse().join('/');

/** "14/3/1921" or "14031921" → "1921-03-14". Anything unexpected is returned as typed, so validation can reject it. */
export function fromInputDate(text: string): string {
  const parts = text.trim().replace(/^(\d{2})(\d{2})(\d{4})$/, '$1/$2/$3').split(/[/.-]/);
  if (parts[0].length === 4) return text.trim();
  return parts.reverse().map((part) => part.padStart(2, '0')).join('-').replace(/^0+$/, '');
}

export function lifespan({ birthDate, deathDate }: { birthDate: string; deathDate: string }): string {
  const birth = birthDate.slice(0, 4);
  const death = deathDate.slice(0, 4);
  if (death) return `${birth || '¿?'} – ${death}`;
  return birth;
}
