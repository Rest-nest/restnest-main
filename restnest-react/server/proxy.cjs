const express = require('express');
const { createProxyMiddleware } = require('http-proxy-middleware');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Twilio configuration - set these in your environment variables
const TWILIO_ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID;
const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN;
const TWILIO_PHONE_NUMBER = process.env.TWILIO_PHONE_NUMBER; // Your Twilio number

// Parse JSON bodies
app.use(express.json());

// Twilio SMS endpoint
app.post('/api/sms/send', async (req, res) => {
  try {
    const { to, firstName } = req.body;

    if (!to || !firstName) {
      return res.status(400).json({ error: 'Missing required fields: to, firstName' });
    }

    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_PHONE_NUMBER) {
      console.error('Twilio credentials not configured');
      return res.status(500).json({ error: 'SMS service not configured' });
    }

    // Format phone number (ensure it has country code)
    let formattedPhone = to.replace(/\D/g, '');
    if (formattedPhone.length === 10) {
      formattedPhone = '1' + formattedPhone; // Add US/Canada country code
    }
    if (!formattedPhone.startsWith('+')) {
      formattedPhone = '+' + formattedPhone;
    }

    const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`;
    const auth = Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64');

    // Message 1: Opt-out compliance message
    const message1 = 'This is a conversation sent by RestNest. Reply STOP at any time to unsubscribe.';

    // Message 2: Personalized response
    const message2 = `Hi ${firstName}, this is Shervin from RestNest. Thanks for reaching out to RestNest Hospitality! We've received your inquiry and someone from our team will be in touch soon. If it's urgent, feel free to call reception at 778-858-4942`;

    // Send first message
    const response1 = await fetch(twilioUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        To: formattedPhone,
        From: TWILIO_PHONE_NUMBER,
        Body: message1,
      }),
    });

    if (!response1.ok) {
      const error = await response1.json();
      console.error('Twilio error (message 1):', error);
      return res.status(response1.status).json({ error: 'Failed to send SMS', details: error });
    }

    // Small delay between messages (500ms)
    await new Promise(resolve => setTimeout(resolve, 500));

    // Send second message
    const response2 = await fetch(twilioUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        To: formattedPhone,
        From: TWILIO_PHONE_NUMBER,
        Body: message2,
      }),
    });

    if (!response2.ok) {
      const error = await response2.json();
      console.error('Twilio error (message 2):', error);
      return res.status(response2.status).json({ error: 'Failed to send second SMS', details: error });
    }

    const result = await response2.json();
    console.log(`SMS sent successfully to ${formattedPhone}`);
    res.json({ success: true, sid: result.sid });

  } catch (error) {
    console.error('SMS send error:', error);
    res.status(500).json({ error: 'Internal server error', message: error.message });
  }
});

// Hostaway API Proxy
app.use('/api/hostaway', createProxyMiddleware({
  target: 'https://api.hostaway.com',
  changeOrigin: true,
  pathRewrite: {
    '^/api/hostaway': ''
  },
  secure: true,
  onProxyReq: (proxyReq, req) => {
    // Log proxy requests for debugging
    console.log(`Proxying: ${req.method} ${req.path} -> https://api.hostaway.com${req.path.replace('/api/hostaway', '')}`);
  },
  onError: (err, req, res) => {
    console.error('Proxy error:', err);
    res.status(500).json({ error: 'Proxy error', message: err.message });
  }
}));

// Serve static files from the dist folder
app.use(express.static(path.join(__dirname, '../dist')));

// Handle SPA routing - serve index.html for all other routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../dist/index.html'));
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Hostaway API proxy available at /api/hostaway/*`);
});
