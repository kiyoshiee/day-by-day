// Czy zalogowany użytkownik to właściciel aplikacji (porównanie skrótu SHA-256 e-maila – sam e-mail nie jest w kodzie).
// Uwaga: to tylko pokazuje/ukrywa zakładkę Admin. Prawdziwą ochronę danych zapewnia baza (funkcja is_owner() w SQL).
import * as db from './db.js';
import { OWNER_EMAIL_SHA256 } from './config.js';

let checkedFor = null, owner = false;
export const isOwner = () => owner;

// Zwraca true, gdy wynik się zmienił (wtedy trzeba przerysować menu).
export async function refreshOwner() {
  const email = (db.sync.user?.email || '').trim().toLowerCase();
  if (email === checkedFor) return false;
  checkedFor = email;
  let ok = false;
  if (email && crypto.subtle) {
    try {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email));
      ok = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('') === OWNER_EMAIL_SHA256;
    } catch { ok = false; }
  }
  const changed = ok !== owner;
  owner = ok;
  return changed;
}
