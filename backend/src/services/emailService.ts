import nodemailer from 'nodemailer';
import { logger } from '../utils/logger';

export interface ResetCodeDeliveryResult {
  deliveryMode: 'smtp' | 'sandbox';
  devCode?: string;
}

export class EmailService {
  async sendPasswordResetCode(
    toEmail: string,
    recipientName: string,
    code: string
  ): Promise<ResetCodeDeliveryResult> {
    const smtpUser = process.env.SMTP_USER?.trim();
    const smtpPass = process.env.SMTP_PASS?.trim();
    const smtpHost = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
    const smtpPort = Number(process.env.SMTP_PORT || 465);
    const smtpFrom = process.env.SMTP_FROM?.trim() || smtpUser || 'no-reply@eventpulse.local';

    if (smtpUser && smtpPass) {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass
        }
      });

      await transporter.sendMail({
        from: `"EventPulse" <${smtpFrom}>`,
        to: toEmail,
        subject: 'Your EventPulse Password Reset Code',
        text: `Hi ${recipientName},\n\nYour EventPulse password reset verification code is: ${code}\n\nThis code expires in 10 minutes. If you did not request a password reset, you can ignore this email.`,
        html: `
          <div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #d4af37;border-radius:14px;background:#ffffff;color:#1c1917;">
            <h2 style="margin:0 0 8px;color:#4a0e17;">EventPulse Password Reset</h2>
            <p style="margin:0 0 16px;font-size:14px;color:#57534e;">Hi ${recipientName}, use this 6-digit verification code to reset your password:</p>
            <div style="padding:14px 20px;text-align:center;border-radius:10px;background:#faf7f2;border:1px dashed #b8860b;font-size:28px;font-weight:800;letter-spacing:6px;color:#7b1e2b;">${code}</div>
            <p style="margin:16px 0 0;font-size:12px;color:#78716c;">This code expires in 10 minutes. Never share it with anyone.</p>
          </div>
        `
      });

      logger.info('Password reset verification code sent via SMTP', {
        email: toEmail,
        smtpHost
      });
      return { deliveryMode: 'smtp' };
    }

    // Localhost sandbox fallback (no external email provider or Google Cloud Console required)
    logger.info('Password reset code generated in localhost sandbox mode', {
      email: toEmail,
      resetCode: code
    });

    return process.env.NODE_ENV === 'production'
      ? { deliveryMode: 'sandbox' }
      : { deliveryMode: 'sandbox', devCode: code };
  }
}

