import { type EmailParams } from './types';

// Email configuration
const FROM_EMAIL ='restnest@mg.hostylus.com';
const TO_EMAIL ='info@restnest.ca';
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

/**
 * Send email notification for new inquiry via Supabase Edge Function
 */
export async function sendInquiryEmail(params: EmailParams): Promise<{ success: boolean; error?: string }> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    console.error('Supabase credentials not configured');
    return { success: false, error: 'Supabase credentials not configured' };
  }

  try {
    // Generate email content
    const html = generateInquiryEmailHTML(params);
    const subject = params.subject || `New Inquiry from ${params.name}${params.propertyTitle ? ` - ${params.propertyTitle}` : ''}`;

    // Call Supabase Edge Function
    const { data, error } = await fetch(`${SUPABASE_URL}/functions/v1/send-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify({
        to: TO_EMAIL,
        from: FROM_EMAIL,
        subject: subject,
        html: html,
      }),
    }).then(async (response) => {
      const data = await response.json();
      return {
        data: response.ok ? data : null,
        error: response.ok ? null : data,
      };
    });

    if (error) {
      console.error('Edge function error:', error);
      return { success: false, error: error.error || 'Failed to send email' };
    }

    console.log('Email sent successfully:', data);
    return { success: true };
  } catch (error: any) {
    console.error('Error sending email:', error);
    return { success: false, error: error.message || 'Failed to send email' };
  }
}

/**
 * Generate HTML email content for inquiry
 */
function generateInquiryEmailHTML(params: EmailParams): string {
  const {
    name,
    email,
    phone,
    checkInDate,
    checkOutDate,
    guests,
    propertyTitle,
    message,
    subject,
    type
  } = params;

  const formatDate = (dateStr: string) => {
    if (!dateStr) return 'Not specified';
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString('en-US', {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      });
    } catch {
      return dateStr;
    }
  };

  // Build dates section
  let datesSection = '';
  if (checkInDate || checkOutDate) {
    datesSection = '<div style="background-color: #f8f9fa; padding: 16px; border-radius: 8px; margin: 16px 0;"><h3 style="margin: 0 0 12px 0; color: #d4a373; font-size: 16px;">Booking Details</h3>';
    if (checkInDate) datesSection += `<p style="margin: 4px 0; color: #495057;"><strong>Check-in:</strong> ${formatDate(checkInDate)}</p>`;
    if (checkOutDate) datesSection += `<p style="margin: 4px 0; color: #495057;"><strong>Check-out:</strong> ${formatDate(checkOutDate)}</p>`;
    if (guests) datesSection += `<p style="margin: 4px 0; color: #495057;"><strong>Guests:</strong> ${guests}</p>`;
    datesSection += '</div>';
  }

  // Build HTML with minimal whitespace to prevent encoding issues
  let html = '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>New Inquiry</title></head><body style="font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Oxygen,Ubuntu,Cantarell,sans-serif;line-height:1.6;color:#333;margin:0;padding:20px;background-color:#f8f9fa"><div style="max-width:600px;margin:0 auto;background-color:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 6px rgba(0,0,0,0.1)"><div style="background:linear-gradient(135deg,#d4a373 0%,#b8956e 100%);padding:32px;text-align:center"><h1 style="margin:0;color:#ffffff;font-size:28px;font-weight:600">New Inquiry Received</h1><p style="margin:8px 0 0 0;color:#ffffff;opacity:0.9;font-size:14px">RestNest Luxury Properties</p></div><div style="padding:32px"><p style="margin:0 0 8px 0;color:#495057;font-size:14px">You have received a new inquiry on your website:</p>';

  if (type) {
    html += `<div style="display:inline-block;background-color:#d4a373;color:#ffffff;padding:4px 12px;border-radius:12px;font-size:12px;font-weight:600;text-transform:uppercase;margin-bottom:16px">${type}</div>`;
  }

  if (propertyTitle) {
    html += `<h2 style="margin:0 0 16px 0;color:#212529;font-size:20px;font-weight:600">${propertyTitle}</h2>`;
  }

  if (subject) {
    html += `<h3 style="margin:0 0 16px 0;color:#495057;font-size:16px;font-weight:600">Subject: ${subject}</h3>`;
  }

  html += datesSection;

  html += `<div style="background-color:#f8f9fa;padding:16px;border-radius:8px;margin:16px 0"><h3 style="margin:0 0 12px 0;color:#d4a373;font-size:16px">Guest Information</h3><p style="margin:4px 0;color:#495057"><strong>Name:</strong> ${name}</p><p style="margin:4px 0;color:#495057"><strong>Email:</strong> ${email}</p>`;

  if (phone) {
    html += `<p style="margin:4px 0;color:#495057"><strong>Phone:</strong> ${phone}</p>`;
  }

  html += '</div>';

  if (message) {
    html += `<div style="margin:16px 0"><h3 style="margin:0 0 12px 0;color:#d4a373;font-size:16px">Message</h3><div style="background-color:#f8f9fa;padding:16px;border-radius:8px;color:#495057;white-space:pre-wrap">${message}</div></div>`;
  }

  html += `<div style="text-align:center;margin-top:32px"><a href="https://admin.restnest.ca" style="display:inline-block;background-color:#d4a373;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:6px;font-weight:600">View in Admin Panel</a></div></div><div style="background-color:#f8f9fa;padding:24px;text-align:center;border-top:1px solid #dee2e6"><p style="margin:0;color:#6c757d;font-size:12px">This email was sent from the RestNest contact form.<br><a href="https://restnest.ca" style="color:#d4a373;text-decoration:none">restnest.ca</a></p></div></div></body></html>`;

  return html;
}
