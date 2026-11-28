/*
  # Seed Data for RestNest Admin Dashboard

  1. Sample Properties
    - Adds luxury rental properties with all details
  2. Sample Blog Posts  
    - Adds blog content with categories and tags
  3. Sample Experiences
    - Adds curated experiences for guests
  4. Sample Inquiries
    - Adds booking and contact inquiries
  5. Sample Property Images
    - Links images to properties
*/

-- Insert sample properties
INSERT INTO properties (title, slug, location, price_per_night, max_guests, bedrooms, bathrooms, square_footage, amenities, overview_content, bedrooms_content, pricing_content, featured_image_url, is_featured, status) VALUES
(
  'Belmont Estate', 
  'belmont-estate', 
  'Whistler', 
  1200, 
  14, 
  5, 
  6, 
  9000,
  ARRAY['Hot Tub', 'Infinity Pool', 'Mountain View', 'Ski-in/Ski-out', 'Chef''s Kitchen', 'Wine Cellar', 'Home Theater', 'Concierge'],
  '<h2>Welcome to Belmont Estate</h2><p>Nestled in the heart of Whistler, Belmont Estate represents the pinnacle of luxury mountain living. This magnificent 9,000 square foot property seamlessly blends rustic charm with modern sophistication, creating an unforgettable retreat for up to 14 guests.</p><h3>Architectural Marvel</h3><p>The estate features soaring ceilings, floor-to-ceiling windows, and a perfect harmony of stone, timber, and glass that captures the essence of mountain luxury. Every detail has been meticulously crafted to provide an exceptional experience.</p>',
  '<h2>Main House Bedrooms</h2><h3>Master Suite</h3><p>The expansive master suite features a king bed, private balcony with mountain views, walk-in closet, and luxurious ensuite with soaking tub and separate shower.</p><h3>Guest Bedrooms</h3><p>Four additional bedrooms in the main house, each with premium linens and thoughtful amenities. Two feature queen beds, one has twin beds, and one offers flexible sleeping arrangements.</p><h2>Guest House</h2><p>The separate guest house provides privacy with its own living area and two additional bedrooms, perfect for larger groups or extended families.</p>',
  '<h2>Rates & Policies</h2><h3>Nightly Rate</h3><p>$1,200 CAD per night (plus applicable taxes)</p><h3>Minimum Stay</h3><p>3 nights minimum stay required<br>7 nights minimum during peak winter and summer seasons</p><h3>Additional Fees</h3><p>• Cleaning fee: $500<br>• Security deposit: $2,000 (refundable)<br>• Pet fee: $150 per stay (where applicable)</p><h3>Cancellation Policy</h3><p>Moderate cancellation policy applies. Full refund if cancelled 30+ days before arrival.</p>',
  'https://images.pexels.com/photos/1396122/pexels-photo-1396122.jpeg',
  true,
  'Published'
),
(
  'Waterfront Grandeur', 
  'waterfront-grandeur', 
  'Kelowna', 
  800, 
  10, 
  4, 
  7, 
  7500,
  ARRAY['Private Dock', 'Infinity Pool', 'Lake View', 'Direct Lake Access', 'Gourmet Kitchen', 'Wine Cellar', 'Hot Tub', 'Private Beach Access'],
  '<h2>Lakefront Luxury Awaits</h2><p>Discover the ultimate lakefront retreat at Waterfront Grandeur, a stunning 7,500 square foot estate perfectly positioned on the pristine shores of Okanagan Lake. This architectural masterpiece offers unparalleled luxury and breathtaking panoramic lake views.</p><h3>Unique Features</h3><p>The property boasts 200 feet of private waterfront, a private dock, and direct lake access. The open-concept design maximizes the spectacular views while providing seamless indoor-outdoor living.</p>',
  '<h2>Luxurious Accommodations</h2><h3>Master Suite</h3><p>Wake up to stunning lake views in the master suite with king bed, private deck, walk-in closet, and spa-like ensuite with soaking tub overlooking the lake.</p><h3>Guest Bedrooms</h3><p>Three additional beautifully appointed bedrooms, each with lake or garden views, premium bedding, and ensuite bathrooms. Flexible sleeping arrangements accommodate up to 10 guests comfortably.</p>',
  '<h2>Pricing Information</h2><h3>Nightly Rate</h3><p>$800 CAD per night (plus applicable taxes)</p><h3>Minimum Stay</h3><p>3 nights minimum stay<br>5 nights minimum during summer season (June-August)</p><h3>Additional Fees</h3><p>• Cleaning fee: $400<br>• Security deposit: $1,500 (refundable)<br>• Boat mooring fee: $100 per night (optional)</p>',
  'https://images.pexels.com/photos/1643383/pexels-photo-1643383.jpeg',
  false,
  'Published'
),
(
  'Alpine Majesty', 
  'alpine-majesty', 
  'Whistler', 
  600, 
  8, 
  4, 
  4, 
  5500,
  ARRAY['Mountain View', 'Hot Tub', 'Fireplace', 'Ski-in/Ski-out', 'Heated Floors', 'Private Deck'],
  '<h2>Mountain Retreat Excellence</h2><p>Alpine Majesty offers an intimate mountain experience with stunning alpine views and convenient ski access. This beautifully designed 5,500 square foot chalet perfectly captures the essence of mountain living with modern luxury amenities.</p>',
  '<h2>Cozy Mountain Bedrooms</h2><h3>Master Bedroom</h3><p>King bed with mountain views and ensuite bathroom.</p><h3>Additional Bedrooms</h3><p>Three more bedrooms with comfortable accommodations for up to 8 guests total.</p>',
  '<h2>Rates</h2><p>$600 CAD per night<br>2 nights minimum stay</p>',
  'https://images.pexels.com/photos/1029599/pexels-photo-1029599.jpeg',
  false,
  'Draft'
);

-- Insert sample blog posts
INSERT INTO blog_posts (title, slug, excerpt, content, author, category, tags, featured_image_url, publish_date, is_featured, status) VALUES
(
  'Summer Showdown: Whistler vs. Kelowna – Your Perfect BC Getaway',
  'whistler-vs-kelowna-summer-getaway',
  'British Columbia offers some of the most breathtaking summer destinations in Canada, with Whistler and Kelowna standing out as crown jewels.',
  '<h2>The Great BC Summer Debate</h2><p>British Columbia offers some of the most breathtaking summer destinations in Canada, with Whistler and Kelowna standing out as crown jewels. Both destinations offer unique experiences, but which one is perfect for your summer getaway?</p><h3>Whistler: Mountain Adventure Awaits</h3><p>Whistler transforms from a world-class ski destination into an adventure playground during summer months. With hiking trails, mountain biking, and stunning alpine scenery, it''s perfect for active travelers.</p><h3>Kelowna: Wine Country Paradise</h3><p>Kelowna offers a more relaxed summer experience with world-class wineries, beautiful lake activities, and a thriving culinary scene. It''s ideal for those seeking luxury and relaxation.</p><p>Both destinations offer exceptional luxury accommodations through RestNest, ensuring your stay is nothing short of extraordinary.</p>',
  'RestNest Team',
  'Travel Guide',
  ARRAY['Whistler', 'Kelowna', 'Summer', 'Travel Guide', 'BC Tourism'],
  'https://images.pexels.com/photos/417074/pexels-photo-417074.jpeg',
  '2025-01-20',
  true,
  'Published'
),
(
  'Luxury Amenities That Define Premium Rentals',
  'luxury-amenities-premium-rentals',
  'Explore what makes a luxury rental truly exceptional and worth the investment.',
  '<h2>The Art of Luxury Living</h2><p>What separates a standard vacation rental from a truly luxury experience? It''s all in the details and amenities that transform a simple stay into an unforgettable experience.</p><h3>Essential Luxury Features</h3><ul><li>Private pools and hot tubs</li><li>High-end kitchen appliances</li><li>Premium bedding and linens</li><li>Concierge services</li><li>Smart home technology</li></ul><h3>Unique Experiences</h3><p>The best luxury rentals go beyond standard amenities to offer unique experiences like wine cellars, home theaters, and private chefs.</p>',
  'Mark Thompson',
  'Luxury Living',
  ARRAY['Luxury', 'Amenities', 'Properties', 'Premium'],
  'https://images.pexels.com/photos/1571460/pexels-photo-1571460.jpeg',
  '2025-01-15',
  false,
  'Published'
),
(
  'Kelowna Wine Country: A Perfect Getaway',
  'kelowna-wine-country-getaway',
  'Planning the perfect wine country retreat in beautiful Kelowna.',
  '<h2>Wine Country Bliss</h2><p>Kelowna''s Okanagan Valley is home to over 200 wineries, making it one of Canada''s premier wine destinations. Plan the perfect wine country retreat with our insider guide.</p><h3>Top Wineries to Visit</h3><p>From boutique family operations to large commercial wineries, Kelowna offers something for every wine enthusiast.</p>',
  'Sarah Johnson',
  'Travel Guide',
  ARRAY['Kelowna', 'Wine', 'Culinary', 'Okanagan'],
  'https://images.pexels.com/photos/816733/pexels-photo-816733.jpeg',
  '2025-01-10',
  false,
  'Draft'
);

-- Insert sample experiences
INSERT INTO experiences (title, slug, category, season, type, short_description, description, duration, group_size, location, difficulty, price, inclusions, featured_image_url, is_featured, status) VALUES
(
  'Helicopter Wine Tour',
  'helicopter-wine-tour',
  'wine & dining',
  'SUMMER',
  'Signature Experience',
  'Luxury helicopter tour with wine tastings at premium vineyards',
  '<h2>Soar Above Wine Country</h2><p>Experience the Okanagan Valley like never before with our exclusive helicopter wine tour. This premium experience combines breathtaking aerial views with tastings at some of the region''s most prestigious wineries.</p><h3>The Journey</h3><p>Your adventure begins with a scenic helicopter flight over the stunning Okanagan Lake and surrounding vineyards. Touch down at three carefully selected wineries, each offering unique varietals and exceptional hospitality.</p><h3>What Makes This Special</h3><p>Skip the crowded roads and enjoy VIP treatment at each location. Our partnerships with top-tier wineries ensure you experience the very best of BC wine country.</p>',
  '4 hours',
  '6-8 people per group',
  'Kelowna Valley',
  'easy',
  2500,
  ARRAY['Helicopter transportation', 'Professional pilot and guide', 'Tastings at 3 premium wineries', 'Gourmet lunch', 'Souvenir wine bottle', 'Transportation to/from accommodation'],
  'https://images.pexels.com/photos/39359/helicopter-flying-aircraft-aviation-39359.jpeg',
  true,
  'Published'
),
(
  'Private Chef Experience',
  'private-chef-experience',
  'culinary',
  'YEAR-ROUND',
  'Premium Experience',
  'Professional chef creates gourmet dining experience in your rental',
  '<h2>Culinary Excellence at Your Doorstep</h2><p>Transform your luxury rental into a world-class restaurant with our private chef experience. Our carefully selected chefs bring restaurant-quality cuisine directly to you.</p><h3>Customized Menus</h3><p>Work with your chef to create a personalized menu featuring local ingredients and your favorite cuisines. From intimate dinners to large group celebrations, we cater to all occasions.</p>',
  '3 hours',
  '8-14 people per group',
  'In-Property',
  'easy',
  1200,
  ARRAY['Professional chef services', 'Premium ingredients', 'Menu consultation', 'Food preparation and presentation', 'Kitchen cleanup', 'Wine pairing recommendations'],
  'https://images.pexels.com/photos/887827/pexels-photo-887827.jpeg',
  false,
  'Published'
),
(
  'Heli Skiing Adventure',
  'heli-skiing',
  'adventure',
  'WINTER',
  'Exclusive Experience',
  'Experience the ultimate powder skiing adventure with exclusive helicopter access to pristine backcountry terrain',
  '<h2>Ultimate Backcountry Skiing</h2><p>For the most adventurous skiers, our heli-skiing experience offers access to untouched powder and terrain that can only be reached by helicopter. This is skiing at its most pure and exhilarating.</p><h3>Unmatched Terrain</h3><p>Access thousands of acres of pristine backcountry terrain with snow conditions that are simply impossible to find at traditional ski resorts.</p><h3>Safety First</h3><p>All participants receive comprehensive safety briefings and are equipped with avalanche safety gear. Our experienced guides prioritize safety while maximizing the adventure.</p>',
  'Full day (8 hours)',
  '4-5 people per group',
  'Whistler Backcountry',
  'challenging',
  3500,
  ARRAY['Multiple helicopter lifts (6-8 runs)', 'Professional mountain guide', 'Avalanche safety equipment', 'Gourmet mountain lunch', 'Professional photography', 'Transportation to/from heliport'],
  'https://images.pexels.com/photos/848618/pexels-photo-848618.jpeg',
  true,
  'Published'
);

-- Insert sample inquiries
INSERT INTO inquiries (type, name, email, phone, check_in_date, check_out_date, guests, property_id, subject, message, status) VALUES
(
  'booking',
  'Sarah Johnson',
  'sarah.johnson@email.com',
  '+1 (555) 123-4567',
  '2025-03-15',
  '2025-03-22',
  8,
  (SELECT id FROM properties WHERE slug = 'belmont-estate'),
  NULL,
  'Looking forward to celebrating our anniversary at your beautiful property! Do you have any special amenities for couples?',
  'new'
),
(
  'contact',
  'Michael Chen',
  'michael.chen@company.com',
  NULL,
  NULL,
  NULL,
  NULL,
  NULL,
  'Corporate Retreat Inquiry',
  'Hi, we are looking to book a corporate retreat for our team of 12. Do you have availability in April? We would need meeting spaces and catering options.',
  'responded'
),
(
  'booking',
  'Emma Williams',
  'emma.w@gmail.com',
  '+1 (555) 987-6543',
  '2025-07-10',
  '2025-07-17',
  12,
  (SELECT id FROM properties WHERE slug = 'waterfront-grandeur'),
  NULL,
  'Planning a family reunion and your waterfront property looks perfect!',
  'confirmed'
),
(
  'contact',
  'David Rodriguez',
  'david.r@email.com',
  NULL,
  NULL,
  NULL,
  NULL,
  NULL,
  'Wedding Venue Question',
  'We are interested in hosting our wedding reception at one of your properties. Could you provide more information about wedding packages?',
  'new'
),
(
  'booking',
  'Lisa Thompson',
  'lisa.thompson@email.com',
  '+1 (555) 456-7890',
  '2025-02-28',
  '2025-03-07',
  6,
  (SELECT id FROM properties WHERE slug = 'belmont-estate'),
  NULL,
  'Ski trip with friends - excited to experience Whistler!',
  'responded'
);

-- Insert sample property images
INSERT INTO property_images (property_id, image_url, caption, category, is_featured, order_index) VALUES
-- Belmont Estate images
(
  (SELECT id FROM properties WHERE slug = 'belmont-estate'),
  'https://images.pexels.com/photos/1396122/pexels-photo-1396122.jpeg',
  'Stunning exterior view of Belmont Estate',
  'exterior',
  true,
  1
),
(
  (SELECT id FROM properties WHERE slug = 'belmont-estate'),
  'https://images.pexels.com/photos/1457847/pexels-photo-1457847.jpeg',
  'Spacious living room with mountain views',
  'interior',
  false,
  2
),
(
  (SELECT id FROM properties WHERE slug = 'belmont-estate'),
  'https://images.pexels.com/photos/1080721/pexels-photo-1080721.jpeg',
  'Master bedroom with luxury furnishings',
  'bedroom',
  false,
  3
),
-- Waterfront Grandeur images
(
  (SELECT id FROM properties WHERE slug = 'waterfront-grandeur'),
  'https://images.pexels.com/photos/1643383/pexels-photo-1643383.jpeg',
  'Lakefront view of Waterfront Grandeur',
  'exterior',
  true,
  1
),
(
  (SELECT id FROM properties WHERE slug = 'waterfront-grandeur'),
  'https://images.pexels.com/photos/1571460/pexels-photo-1571460.jpeg',
  'Elegant interior with lake views',
  'interior',
  false,
  2
),
-- Alpine Majesty images
(
  (SELECT id FROM properties WHERE slug = 'alpine-majesty'),
  'https://images.pexels.com/photos/1029599/pexels-photo-1029599.jpeg',
  'Alpine Majesty nestled in the mountains',
  'exterior',
  true,
  1
);