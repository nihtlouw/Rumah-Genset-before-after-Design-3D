export const REQUEST_PRINT_EVENT = 'rg:request-print';

/**
 * Memastikan lembar cetak vektor sudah terpasang di DOM sebelum dialog cetak
 * browser dibuka, tanpa membebani render aplikasi saat pengguna sedang mengedit.
 */
export function printTechnicalSheets() {
  window.dispatchEvent(new Event(REQUEST_PRINT_EVENT));
  window.setTimeout(() => window.print(), 60);
}
