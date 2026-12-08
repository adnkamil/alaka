/** Cek stok otomatis di tab "Menunggu dicek" halaman event partner. */

const en = {
  stoppedByError: 'The check stopped because of a problem.',
  stopFailed: 'Could not stop',
  startAuto: 'Automatic stock check',
  stop: 'Stop',
  stopping: 'Stopping the check…',
  checkingShort: (processed: number, total: number) =>
    `Checking ${processed}/${total}`,
  interruptedShort: (processed: number, total: number) =>
    `Stopped at ${processed}/${total}`,
  runningLabel: 'Automatic stock check is running',
  doneHint: (count: number) =>
    `${count} submissions were checked automatically.`,
  retry: 'Try again',
  resume: 'Resume',
}

const id: typeof en = {
  stoppedByError: 'Pengecekan berhenti karena gangguan.',
  stopFailed: 'Gagal menghentikan',
  startAuto: 'Cek stok otomatis',
  stop: 'Hentikan',
  stopping: 'Menghentikan pengecekan…',
  checkingShort: (processed, total) => `Mengecek ${processed}/${total}`,
  interruptedShort: (processed, total) => `Terhenti di ${processed}/${total}`,
  runningLabel: 'Cek stok otomatis sedang berjalan',
  doneHint: (count) => `${count} pengajuan selesai dicek otomatis.`,
  retry: 'Coba lagi',
  resume: 'Lanjutkan',
}

export default { en, id }
