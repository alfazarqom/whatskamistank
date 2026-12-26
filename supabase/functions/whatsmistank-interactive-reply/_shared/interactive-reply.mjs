export const WELCOME_TEXT = "Assalamu'alaikum, Nak. 🙏\nSelamat datang. Untuk memulai proses doa, Ustadz akan membantu memberikan arahan mengenai persiapan yang diperlukan.\nSilakan pilih salah satu menu berikut agar Ustadz dapat membantu Nak lebih lanjut.\nSemoga segala urusan diberikan kemudahan dan keberkahan.";
export const WELCOME_BUTTONS = [
  { id: "mulai_persiapan", title: "Mulai Persiapan" },
  { id: "konsultasi_ustadz", title: "Konsultasi Ustadz" },
  { id: "informasi_persiapan", title: "Informasi Persiapan" },
];
const replies = Object.freeze({
  mulai_persiapan: 'Baik, Nak. 🙏\nUntuk memulai, Ustadz akan memberikan informasi mengenai persiapan yang diperlukan.\nSilakan baca terlebih dahulu panduan persiapan yang akan disampaikan.\nPastikan Nak memahami setiap langkah dan tidak mengirimkan data pribadi atau foto anak sebelum mengetahui tujuan serta penggunaannya.\nApabila sudah memahami, silakan lanjutkan konsultasi dengan Ustadz.',
  konsultasi_ustadz: 'Baik, Nak. 🙏\nTerima kasih telah menghubungi Ustadz.\nSilakan sampaikan pertanyaan atau ceritakan hal yang ingin dikonsultasikan.\nUstadz akan membantu memberikan penjelasan lebih lanjut.\nSemoga komunikasi kita berjalan dengan baik.',
  informasi_persiapan: 'Baik, Nak. 🙏\nBerikut informasi mengenai perlengkapan yang sebelumnya disampaikan:\n1. 1 gelas air putih.\n2. Beras secukupnya.\n3. 1 siung bawang putih.\n4. Uang sebesar Rp300.000.\nSebelum menyiapkan atau menyerahkan uang, pastikan Nak sudah memperoleh penjelasan mengenai tujuan, penggunaan uang, dan apakah ada biaya tambahan.\nSeluruh persiapan bersifat sukarela.\nApabila ada hal yang belum jelas, silakan tanyakan terlebih dahulu kepada Ustadz.',
});
export function getInteractiveReply(id) { return Object.hasOwn(replies, id) ? replies[id] : null; }
export function isButtonReply(message) {
  return message?.type === "interactive" && message?.interactive?.type === "button_reply" &&
    typeof message?.interactive?.button_reply?.id === "string";
}
export function isWithinCustomerServiceWindow(timestamp, now = Date.now()) {
  if (typeof timestamp !== "string" && typeof timestamp !== "number") return false;
  if (!/^\\d{1,12}$/.test(String(timestamp))) return false;
  const age = now - Number(timestamp) * 1000;
  return Number.isFinite(age) && age >= 0 && age <= 86400000;
}
export function buildWelcomePayload(to) {
  return { messaging_product: "whatsapp", recipient_type: "individual", to, type: "interactive",
    interactive: { type: "button", body: { text: WELCOME_TEXT },
      action: { buttons: WELCOME_BUTTONS.map(({id,title}) => ({ type: "reply", reply: { id, title } })) } } };
}
