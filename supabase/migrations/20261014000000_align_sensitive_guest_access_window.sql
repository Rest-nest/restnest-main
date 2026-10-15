-- Align address and Wi-Fi visibility with the confirmed door-code window.
-- General account, booking history and payment documents remain available after checkout.
update public.guest_portal_settings
set address_hours = 24
where id = 1 and address_hours is distinct from 24;
