# Email Notifications Setup Guide (Mailgun)

This guide will help you set up email notifications for inquiries and booking requests using Mailgun.

## Prerequisites

1. **Mailgun Account** - Sign up at [https://www.mailgun.com](https://www.mailgun.com)
2. Verify your sending domain

## Setup Steps

### 1. Create Mailgun Account

1. Go to [https://www.mailgun.com](https://www.mailgun.com)
2. Click **Start Free Trial** (or **Sign Up**)
3. Fill in your information (credit card required for verification)
4. Verify your email address

### 2. Add & Verify Your Domain

1. In Mailgun dashboard, go to **Sending** → **Domains**
2. Click **Add New Domain**
3. Enter your domain (e.g., `mg.restnest.ca` or your actual domain)
4. **Option A**: If you have access to DNS records
   - Add the DNS records provided by Mailgun to your domain registrar
   - Wait for DNS propagation (can take 24-48 hours)
5. **Option B**: Use Sandbox Domain (for testing only)
   - Mailgun provides a sandbox domain like `sandboxXXXXXXXXXXXX.mailgun.org`
   - Limited to authorized recipients only
   - **NOT recommended for production**

### 3. Get Your API Key

1. In Mailgun dashboard, go to **Settings** → **API Keys**
2. You'll see your private API key (starts with `key-xxxxxxxxxxxx`)
3. Click the eye icon to reveal the full key
4. Copy the API key

### 4. Configure Environment Variables

Add the following variables to your `.env` file:

```env
VITE_MAILGUN_API_KEY=your-private-api-key-here
VITE_MAILGUN_DOMAIN=mg.yourdomain.com
VITE_FROM_EMAIL=noreply@restnest.ca
VITE_TO_EMAIL=rami.ghassan@softylus.com
```

**Important:**
- Replace `your-private-api-key-here` with your actual Mailgun private API key
- Replace `mg.yourdomain.com` with your verified Mailgun domain
- For testing, use `rami.ghassan@softylus.com` as the TO_EMAIL
- Change TO_EMAIL to your actual email for production

### 5. Test Email Notifications

Once configured, emails will be sent automatically when:

1. **Property Booking Form**: When someone submits a booking inquiry on a property page
2. **Hostaway Booking**: When someone clicks "Proceed to Payment"
3. **Contact Form**: When someone submits the contact form

## What You'll Receive

Each email notification includes:

### Property Booking Inquiry
- Guest name, email, phone
- Check-in and check-out dates
- Number of guests
- Property title
- Direct link to view in admin panel

### Hostaway Booking
- Guest name, email, phone
- Check-in and check-out dates
- Number of guests
- Property ID
- Base price information
- Direct link to view in admin panel

### Contact Form
- Sender name, email, phone
- Subject line
- Message content
- Direct link to view in admin panel

## Email Template

All emails use a professional HTML template with:
- RestNest branding
- Clear section headers
- Guest information summary
- Booking details (when applicable)
- Call-to-action button to admin panel
- Responsive design for mobile devices

## Troubleshooting

### Emails not being received?

1. **Check API Key**: Ensure `VITE_MAILGUN_API_KEY` is set correctly in `.env`
2. **Check Domain**: Ensure `VITE_MAILGUN_DOMAIN` matches your verified Mailgun domain
3. **Check DNS Records**: Make sure DNS records are properly configured
4. **Check Spam Folder**: First emails might go to spam
5. **Mailgun Logs**: Check logs at https://app.mailgun.com/logs
6. **Browser Console**: Check for error messages in browser console

### Error: "Email service not configured"

This means the `VITE_MAILGUN_API_KEY` or `VITE_MAILGUN_DOMAIN` is missing or empty in your `.env` file.

### Sandbox Domain Limitations

If using Mailgun's sandbox domain:
- You can ONLY send emails to **authorized recipients**
- Add authorized recipients in Mailgun dashboard:
  - Go to **Sending** → **Domains** → **Sandbox**
  - Click **Authorized Recipients**
  - Add email addresses (e.g., `rami.ghassan@softylus.com`)
- **Sandbox domains cannot be used in production**

### View Email Logs

1. Log in to [https://app.mailgun.com](https://app.mailgun.com)
2. Go to **Logs** in the left menu
3. See all sent emails, delivery status, bounces, and any errors
4. Filter by recipient, date, or status

## DNS Records (For Custom Domain)

Mailgun will provide these DNS records to add to your domain registrar:

```
Type: TXT
Name: @
Value: v=spf1 include:mailgun.org ~all

Type: TXT
Name: mta-sts._domainkey
Value: v=DKIM1; k=rsa; p=PUBLIC_KEY_HERE

Type: CNAME
Name: email
Value: mailgun.org
```

## Production Checklist

Before going live:

- [ ] Change `VITE_TO_EMAIL` from test email to production email
- [ ] Add and verify your custom domain (NOT sandbox domain)
- [ ] Configure DNS records properly
- [ ] Test all form submissions (booking, contact, Hostaway)
- [ ] Check spam folder
- [ ] Monitor Mailgun logs for bounces or spam complaints
- [ ] Set up email forwarding if needed

## Pricing

Mailgun offers:
- **Foundation**: $0/month for 5,000 emails/month (pay as you go beyond)
- **Trial**: Free trial credit to test the service
- **Flexible**: No monthly commitment, pay only for what you use
- **Volume Discounts**: Higher volumes get better rates

For most small to medium websites, the Foundation plan is sufficient.

## Mailgun vs Resend

### Why Mailgun?

✅ **Established**: Industry-standard, trusted by major companies
✅ **Reliable**: Excellent deliverability rates
✅ **Flexible**: Pay-as-you-go pricing
✅ **Features**: Analytics, tracking, bounce handling
✅ **Support**: 24/7 support (paid plans)

### When to Choose Mailgun

- You want established infrastructure
- You need advanced analytics
- You require high deliverability
- You want pay-as-you-go pricing
- You need webhook integrations

## Alternative Services

If you prefer not to use Mailgun, you can easily modify `src/services/emailService.ts` to use:
- **Resend**: Simpler API, modern interface, free tier available
- **SendGrid**: Similar features, well-established
- **AWS SES**: Lower cost at scale, more complex setup
- **Postmark**: Good deliverability, simple pricing
- **SendinBlue**: All-in-one marketing platform

## API Documentation

- Mailgun Docs: https://documentation.mailgun.com/docs/
- Mailgun API Reference: https://documentation.mailgun.com/api-reference/

## Security Best Practices

1. **Never commit API keys**: Keep `.env` in `.gitignore`
2. **Use environment variables**: Always use `import.meta.env` for keys
3. **Rotate keys periodically**: Change API keys every 90 days
4. **Monitor usage**: Check Mailgun logs for unusual activity
5. **Rate limiting**: Implement rate limiting on your forms to prevent abuse

## Support

- Mailgun Support: https://help.mailgun.com/hc/en-us
- Mailgun Status: https://status.mailgun.com/
- Email Support: support@mailgun.com
