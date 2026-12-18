const nodemailer = require('nodemailer');

const isSmtpConfigured = () => Boolean(
  process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS,
);

/**
 * Send an alert notification email via Nodemailer when SMTP is configured.
 * Returns { delivered: false } cleanly without fabricating delivery when SMTP is unconfigured.
 */
const sendAlertEmail = async ({ to, subject, text }) => {
  if (!to || !isSmtpConfigured()) {
    return { delivered: false, reason: 'SMTP credentials are not configured in server/.env' };
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  await transporter.sendMail({
    from: process.env.SMTP_FROM || 'alerts@devpulse.local',
    to,
    subject,
    text,
  });

  return { delivered: true };
};

module.exports = { sendAlertEmail, isSmtpConfigured };
