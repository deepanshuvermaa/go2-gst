export type SupportContact = {
  email: string | null;
  whatsapp: string | null;
};

const digits = (value: string) => value.replace(/\D/g, "");

export function getSupportContact(): SupportContact {
  const email = process.env.GO2GST_SUPPORT_EMAIL?.trim() || process.env.GO2GST_LEGAL_EMAIL?.trim() || null;
  const whatsapp = process.env.GO2GST_SUPPORT_WHATSAPP?.trim() || null;
  try {
    const legal = JSON.parse(process.env.GO2GST_LEGAL ?? "null") as { email?: string } | null;
    return {
      email: email || (typeof legal?.email === "string" && legal.email.trim() ? legal.email.trim() : null),
      whatsapp: whatsapp && digits(whatsapp).length >= 10 ? whatsapp : null,
    };
  } catch {
    return { email, whatsapp: whatsapp && digits(whatsapp).length >= 10 ? whatsapp : null };
  }
}

export function whatsappLink(number: string, text?: string) {
  const phone = digits(number);
  const withCountry = phone.length === 10 ? `91${phone}` : phone;
  return `https://wa.me/${withCountry}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}
