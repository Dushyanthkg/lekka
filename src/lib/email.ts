import "server-only";

/**
 * Sends an email through Resend (https://resend.com) when RESEND_API_KEY is set.
 * Without a key (local development) the email is printed to the server console.
 */
export async function sendEmail({ to, subject, text }: { to: string; subject: string; text: string }) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM ?? "Lekka <onboarding@resend.dev>";
  if (!key) {
    console.log(`\n── Email (not sent: RESEND_API_KEY not set) ──\nTo: ${to}\nSubject: ${subject}\n\n${text}\n──\n`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject, text }),
  });
  if (!res.ok) console.error("Email failed", res.status, await res.text());
}
