/**
 * Shared "Policies" tab content shown on every property detail page.
 * The client confirmed the policies are identical for all properties, so the
 * text lives here (same pattern as the /booking-policy page) instead of a
 * per-property database field. Update this file to change the policies.
 *
 * Styling reuses the exact utility classes of src/app/booking-policy/page.tsx
 * so the generated CSS always contains them.
 */

const heading = 'text-2xl font-light mb-4 mt-8'
const list = 'list-disc ml-6 mb-6 text-dark/70'

export const PROPERTY_POLICIES_HTML = `
<h2 class="${heading}" style="margin-top:0">Cancellation Policy</h2>
<ul class="${list}">
  <li>The Guest may cancel or make changes to the Agreement within 24 hours of the Agreement, provided that the Rental Period is at least 14 days away.</li>
  <li>The Agency will treat the Agreement as cancelled without any further notice in the event that: a) the Guest gives written notification of cancellation or b) the Guest fails to pay the balance of Rent due by 45 days prior to the commencement of the Rental Period.</li>
  <li>In the event that the Agreement is so cancelled, the Agency may re-book the Property for the Rental Period or any part thereof to any other party, without further notice to the Guest.</li>
  <li>The Guest is not entitled to refund or cancellation for natural disaster or adverse weather, including unusually severe precipitation, wildfire, sleet, snow, hail, or extreme temperature or air conditions in excess of the norm for the location and time of year, nor road closures emerging from adverse weather conditions. Given the high risk of adverse weather conditions in recent years, Guests are encouraged to obtain travel insurance policies that will protect them in the event of trip cancellation due to natural disaster.</li>
  <li>If the Property is uninhabitable, including due to natural disaster or adverse weather leading to an evacuation order, the Guest will be entitled to reschedule within one year of the reservation date, convert to credit, or receive a full refund.</li>
</ul>

<h2 class="${heading}">Deposit Policy</h2>
<ul class="${list}">
  <li>The rental rate for the Rental Period is quoted in CAD (the &ldquo;Rent&rdquo;).</li>
  <li>For all bookings made 46 or more days prior to the Rental Period, a first payment equalling 50% of the total balance is due upon signing the Agreement. This payment is non-refundable.</li>
  <li>A second and final payment equalling 50% of the total balance is due 45 days prior to the first day of the Rental Period. This payment is non-refundable.</li>
  <li>For all bookings made 45 days or less to the Rental Period, 100% of the total balance is due in full. This payment is non-refundable.</li>
  <li>Advance deposits will be automatically charged to the Guest&rsquo;s credit card if unpaid 7 days after their respective due dates. Please note that there is a $250 penalty associated with late payments, which penalty will be automatically charged to the Guest&rsquo;s credit card at the same time as the advance deposits.</li>
</ul>

<h2 class="${heading}">Security Deposit Policy</h2>
<ul class="${list}">
  <li>The Security Deposit is calculated as 40% of the peak season weekly rental rate for rentals of up to 2 weeks and 25% of the total rental value if the reservation is longer than 2 weeks. If the rental period is not in the peak season, a minimum security deposit of $X will be applied.</li>
</ul>

<h2 class="${heading}">Payment Fees</h2>
<ul class="${list}">
  <li><strong>Credit Card:</strong> If you are paying with credit card, the processing fee is 4%.</li>
  <li><strong>Wire:</strong> If you are paying via wire transfer, the service fee is $17 per wire.</li>
  <li>RestNest is entitled to treat the booking of any Guest as cancelled in the event that: a) the Guest gives written notification of cancellation; b) the Guest fails to pay the full deposit due or the balance of rent by the time specified above. In the event that the booking is so cancelled, RestNest may re-book the property for the period concerned or for part of that period.</li>
</ul>

<h2 class="${heading}">Last Minute Bookings</h2>
<ul class="${list}">
  <li>Bookings made within 48 hours of arrival will be charged a $500 Booking Fee.</li>
  <li>Bookings made within 24 hours of arrival will be charged an additional $1,000 Booking Fee.</li>
</ul>
`
