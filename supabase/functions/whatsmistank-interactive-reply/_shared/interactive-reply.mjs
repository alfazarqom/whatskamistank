const replies = Object.freeze({
  mulai_persiapan: 'Baik, Nak. 🙏\n' +
    'Untuk memulai, Ustadz akan memberikan informasi mengenai persiapan yang diperlukan.\n' +
    'Silakan baca terlebih dahulu panduan persiapan yang akan disampaikan.\n' +
    'Pastikan Nak memahami setiap langkah dan tidak mengirimkan data pribadi atau foto anak sebelum mengetahui tujuan serta penggunaannya.\n' +
    'Apabila sudah memahami, silakan lanjutkan konsultasi dengan Ustadz.',
  konsultasi_ustadz: 'Baik, Nak. 🙏\n' +
    'Terima kasih telah menghubungi Ustadz.\n' +
    'Silakan sampaikan pertanyaan atau ceritakan hal yang ingin dikonsultasikan.\n' +
    'Ustadz akan membantu memberikan penjelasan lebih lanjut.\n' +
    'Semoga komunikasi kita berjalan dengan baik.',
  informasi_persiapan: 'Baik, Nak. 🙏\n' +
    'Berikut informasi mengenai perlengkapan yang sebelumnya disampaikan:\n' +
    '1. 1 gelas air putih.\n' +
    '2. Beras secukupnya.\n' +
    '3. 1 siung bawang putih.\n' +
    '4. Uang sebesar Rp300.000.\n' +
    'Sebelum menyiapkan atau menyerahkan uang, pastikan Nak sudah memperoleh penjelasan mengenai tujuan, penggunaan uang, dan apakah ada biaya tambahan.\n' +
    'Seluruh persiapan bersifat sukarela.\n' +
    'Apabila ada hal yang belum jelas, silakan tanyakan terlebih dahulu kepada Ustadz.',
});

export function isButtonReply(message) {
  return message?.type === 'interactive' &&
    message?.interactive?.type === 'button_reply' &&
    typeof message?.interactive?.button_reply?.id === 'string';
}

export function getInteractiveReply(buttonId) {
  return Object.hasOwn(replies, buttonId) ? replies[buttonId] : null;
}

export function isWithinCustomerServiceWindow(timestamp, now = Date.now()) {
  if (typeof timestamp !== 'string' && typeof timestamp !== 'number') return false;
  if (!/^\d{1,12}$/.test(String(timestamp))) return false;
  const sentAt = Number(timestamp) * 1000;
  const age = now - sentAt;
  return Number.isFinite(sentAt) && age >= 0 && age <= 86400000;
}
