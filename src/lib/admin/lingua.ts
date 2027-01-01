/** LA LINGUA DELLA PAGINA, nel browser: una volta, per tutti i moduli dell'admin. */
import { adminT, ADMIN_LOCALE, type AdminLang } from "../../i18n/adminClient";

export const LANG = ((typeof document === "undefined" ? "" : document.documentElement.lang) || "fr") as AdminLang;
export const tr = adminT(LANG);
export const LOC = ADMIN_LOCALE[LANG] ?? "fr-BE";
