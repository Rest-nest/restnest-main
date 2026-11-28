/**
 * SMS Service - Sends automated SMS notifications via Twilio
 * Sends two messages back-to-back:
 * 1. Opt-out compliance message
 * 2. Personalized welcome message from Shervin
 */

interface SendSMSParams {
  phone: string;
  firstName: string;
}

interface SMSResponse {
  success: boolean;
  sid?: string;
  error?: string;
}

/**
 * Send welcome SMS to inquiry submitter
 * @param phone - Phone number of the person
 * @param firstName - First name for personalization
 * @returns Promise with success status
 */
export const sendInquirySMS = async ({ phone, firstName }: SendSMSParams): Promise<SMSResponse> => {
  // Don't send SMS if phone is empty
  if (!phone || !firstName) {
    console.log('SMS skipped: missing phone or firstName');
    return { success: false, error: 'Missing phone or firstName' };
  }

  try {
    const response = await fetch('/api/sms/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: phone,
        firstName: firstName,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('SMS send failed:', data);
      return { success: false, error: data.error || 'Failed to send SMS' };
    }

    console.log('SMS sent successfully:', data.sid);
    return { success: true, sid: data.sid };

  } catch (error) {
    console.error('SMS service error:', error);
    return { success: false, error: 'Network error' };
  }
};

/**
 * Extract first name from full name
 * @param fullName - Full name string
 * @returns First name only
 */
export const extractFirstName = (fullName: string): string => {
  if (!fullName) return '';
  return fullName.trim().split(' ')[0];
};
